/**
 * 冒险岛风 2D RPG - 公共 Toast 提示条与跨端确认弹窗（Dialog）组件（像素风）
 * 统一适配 PC 键鼠/全键盘、移动端大按钮触控与手柄摇杆选框交互。
 * 主题随地图切换：城镇 A 木框羊皮纸，其余地图 B 夜蓝石板（见 ui_theme.ts）。
 */

import type { ClientUIBaseControl, CursorEventType } from 'genshin-ts/runtime/lua'

import type { Rgba } from '../maps/types'
import type { MapleWorld, ToastTone } from '../world/types'
import { fitWrappedText, measureTextDisplayUnits } from '../world/utils'
import { getWorldConfirmHint } from './keybindings'
import { PX_TOAST_ICONS, type PxIconDef } from './pixel_icons'
import {
  PX_U,
  type PixelKit,
  type PxBackdrop,
  type PxButton,
  type PxFooter,
  type PxFrame,
  type PxIcon,
  type PxPanel,
  type PxRect,
  type PxText
} from './pixel_kit'
import {
  createModalOutsideCloser,
  type ClickableControl,
  type HoverController,
  type ModalOutsideCloser
} from './ui_kit'
import { PX_FONT, resolveUiTheme, STATUS_COLOR, themeTextOutline, type UiTheme } from './ui_theme'

const MAX_DIALOG_BUTTONS = 4
const TOAST_CENTER_X = 640
const TOAST_TOP_Y = 82
const TOAST_MIN_W = 300
const TOAST_MAX_W = 680
const TOAST_ICON_PAD = 58

/** 公共弹窗点击交互回调 */
export interface ToastDialogCallbacks {
  onSelectOption?: (this: void, idx: number) => void
  onConfirmOption(this: void, idx: number): void
  onCloseDialog(this: void): void
}

type DialogCursorBinder = (
  this: void,
  control: ClickableControl,
  event: CursorEventType,
  callback: (this: void) => void
) => void

/** 公共 Toast + Dialog UI 控制器 */
export interface ToastDialogView {
  init(
    this: void,
    pk: PixelKit,
    modalLayer: ClientUIBaseControl,
    bindCursor: DialogCursorBinder,
    callbacks: ToastDialogCallbacks
  ): void
  render(this: void, world: MapleWorld): void
}

const TOAST_COLOR: Record<ToastTone, Rgba> = {
  info: STATUS_COLOR.info,
  success: STATUS_COLOR.success,
  warn: STATUS_COLOR.warn,
  error: STATUS_COLOR.danger
}
// 图标用色块画（PX_TOAST_ICONS），四种尺寸一致，也不受各端字体是否带该字形影响
const TOAST_ICON: Record<ToastTone, PxIconDef> = {
  info: PX_TOAST_ICONS.info,
  success: PX_TOAST_ICONS.success,
  warn: PX_TOAST_ICONS.warn,
  error: PX_TOAST_ICONS.error
}
const ICON_GLOSS: Rgba = [255, 255, 255, 90]

export function createToastDialogView(): ToastDialogView {
  let pkRef: PixelKit | undefined
  // Dialog
  let dialogRoot: ClientUIBaseControl | undefined
  let dialogGroupSetActive: ((this: void, on: boolean) => void) | undefined
  let backdrop: PxBackdrop | undefined
  let outsideCloser: ModalOutsideCloser | undefined
  let panel: PxPanel | undefined
  let body: PxText | undefined
  let footer: PxFooter | undefined
  const buttons: PxButton[] = []
  let dialogHover: HoverController | undefined
  let lastDialogOpen = false
  let lastDialogSig = ''

  // Toast
  let toastGroupSetActive: ((this: void, on: boolean) => void) | undefined
  let toastFrame: PxFrame | undefined
  let toastIconOuter: PxRect | undefined
  let toastIconFillA: PxRect | undefined
  let toastIconFillB: PxRect | undefined
  let toastIconGloss: PxRect | undefined
  let toastGlyph: PxIcon | undefined
  let toastText: PxText | undefined
  let toastBar: PxRect | undefined
  let lastToastOpen = false
  let lastToastSig = ''
  let toastX = 0
  let toastW = 0
  let toastH = 0

  function renderDialog(world: MapleWorld, t: UiTheme): void {
    const pk = pkRef
    const dlg = world.dialog
    const open = dlg.open
    const cfg = dlg.config
    const closable = open && cfg.closable !== false
    const btnCount = open ? Math.min(MAX_DIALOG_BUTTONS, cfg.buttons.length) : 0
    const grid = btnCount > 2
    const isMobile = world.inputDevice === 'mobile'
    const isController = world.inputDevice === 'controller'
    const w = grid ? 620 : 560
    const bodyH = 104
    const BH = 48
    const rows = grid ? 2 : 1
    const h = 70 + bodyH + 16 + rows * BH + (rows - 1) * 14 + 20 + 34 + 3 * PX_U
    const x = 640 - w / 2
    const y = Math.round((360 - h / 2) / 2) * 2

    dialogHover?.sync(world.worldTime, world.inputDevice === 'kbm' && open)
    outsideCloser?.sync(closable, world.viewW, world.viewH, x, y, w, h)

    if (open !== lastDialogOpen) {
      lastDialogOpen = open
      if (dialogGroupSetActive) dialogGroupSetActive(open)
      if (!open) {
        lastDialogSig = ''
        return
      }
    }
    if (!open || !pk) return

    // 按钮文案 / 禁用态 / 正文可能每帧变化（倒计时），拼签名只在变化时重写
    const msgText = cfg.getMessage !== undefined ? cfg.getMessage() : cfg.message
    let btnSig = ''
    let activeBtnCount = 0
    for (let i = 0; i < btnCount; i++) {
      const b = cfg.buttons[i]
      const disabled = b.isDisabled !== undefined ? b.isDisabled() : false
      if (!disabled) activeBtnCount += 1
      const label = b.getLabel !== undefined ? b.getLabel() : b.label
      btnSig += `${label}:${b.tone}:${disabled ? 1 : 0};`
    }
    const sig = `${t.id}|${cfg.id}|${cfg.title}|${msgText}|${btnSig}|${dlg.selectedIdx}|${closable ? 1 : 0}|${world.inputDevice}|${world.viewW}x${world.viewH}`
    if (sig === lastDialogSig) return
    lastDialogSig = sig

    backdrop?.set(world.viewW, world.viewH, t.backdrop)
    panel?.set(x, y, w, h, t, cfg.title, '', closable ? '✕ 关闭' : undefined)

    const cx = x + 24
    const cw = w - 48
    if (body) {
      const fitted = fitWrappedText(msgText, cw, bodyH, PX_FONT.SUB, PX_FONT.BODY, 24)
      body.setRect(cx, y + 70, cw, bodyH)
      body.setText(fitted.text)
      body.setFontSize(fitted.fontSize)
      body.setColor(t.text)
      body.setOutline(themeTextOutline(t))
    }

    const by = y + 70 + bodyH + 16
    const cols = grid ? 2 : Math.max(1, btnCount)
    let bw = (cw - (cols - 1) * 16) / cols
    if (btnCount === 1) bw = Math.min(cw, 300)
    for (let i = 0; i < MAX_DIALOG_BUTTONS; i++) {
      const btn = buttons[i]
      const visible = i < btnCount
      btn.setActive(visible)
      if (!visible) continue
      const def = cfg.buttons[i]
      const disabled = def.isDisabled !== undefined ? def.isDisabled() : false
      const label = def.getLabel !== undefined ? def.getLabel() : def.label
      const col = i % cols
      const row = Math.floor(i / cols)
      let bx = cx + col * (bw + 16)
      if (btnCount === 1) bx = cx + (cw - bw) / 2
      if (grid && btnCount === 3 && i === 2) bx = cx + (cw - bw) / 2
      btn.layout(Math.round(bx), by + row * (BH + 14), Math.round(bw), BH)
      const state = disabled ? 'disabled' : dlg.selectedIdx === i ? 'selected' : 'idle'
      btn.style(t, def.tone, state, label, grid ? PX_FONT.BODY : PX_FONT.SUB)
    }

    let hint: string
    if (isMobile) {
      hint = closable ? '点击下方按钮执行   |   右上角 [✕] 关闭' : '请直接点击下方按钮进行选择'
    } else if (isController) {
      const navHint = activeBtnCount > 1 ? '[左摇杆] 切换选项   |   ' : ''
      const backHint = closable ? '   |   [返回] 关闭' : ''
      hint = `${navHint}[确认 / 跳] 确定${backHint}`
    } else {
      const confirmKey = getWorldConfirmHint(world)
      const navHint = activeBtnCount > 1 ? '[A / D] 切换选项   |   ' : ''
      const closeHint = closable ? '   |   点击外部或 [✕] 关闭' : ''
      hint = `${navHint}[${confirmKey}] 确定${closeHint}`
    }
    footer?.set(x + 3 * PX_U, y + h - 3 * PX_U - 34, w - 6 * PX_U, 34, t, hint, PX_FONT.CAPTION)
  }

  function renderToast(world: MapleWorld, t: UiTheme): void {
    const toast = world.toast
    const open = toast.open && toast.remaining > 0
    if (open !== lastToastOpen) {
      lastToastOpen = open
      if (toastGroupSetActive) toastGroupSetActive(open)
      if (!open) {
        lastToastSig = ''
        return
      }
    }
    if (!open) return

    const col = TOAST_COLOR[toast.tone]
    const sig = `${t.id}|${toast.tone}|${toast.text}`
    if (sig !== lastToastSig) {
      lastToastSig = sig
      const raw = toast.text
      const estW =
        Math.ceil(measureTextDisplayUnits(raw) * PX_FONT.BODY * 0.56) + TOAST_ICON_PAD + 24
      const innerW = Math.max(TOAST_MIN_W, Math.min(TOAST_MAX_W, estW))
      const textW = innerW - TOAST_ICON_PAD - 12
      let fitted = fitWrappedText(raw, textW, 40, PX_FONT.BODY, PX_FONT.BODY, 8)
      if (fitted.text.indexOf('\n') !== -1)
        fitted = fitWrappedText(raw, textW, 96, PX_FONT.BODY, PX_FONT.CAPTION, 8)
      const lines = fitted.text.split('\n').length
      const textH = lines <= 1 ? 40 : lines * Math.ceil(fitted.fontSize * 1.38) + 10
      toastW = innerW
      toastH = Math.max(52, textH + 12)
      toastX = Math.round((TOAST_CENTER_X - innerW / 2) / 2) * 2
      const y = TOAST_TOP_Y
      toastFrame?.set(toastX, y, toastW, toastH, t)
      const iy = y + Math.floor((toastH - 26) / 2)
      // 切角色块图标：两块描边交叉 + 一块填充
      toastIconOuter?.set(toastX + 12, iy, 22, 26, t.outline)
      toastIconFillA?.set(toastX + 10, iy + 2, 26, 22, t.outline)
      toastIconFillB?.set(toastX + 12, iy + 2, 22, 22, col)
      toastIconGloss?.set(toastX + 14, iy + 3, 18, PX_U, ICON_GLOSS)
      // 徽章内区 22×22，16×16 图标（每格 1px）居中
      toastGlyph?.set(TOAST_ICON[toast.tone], toastX + 15, iy + 5, 1)
      if (toastText) {
        toastText.setRect(toastX + 46, y + 4, textW, toastH - 12)
        toastText.setText(fitted.text)
        toastText.setFontSize(fitted.fontSize)
        toastText.setColor(t.text)
        toastText.setOutline(themeTextOutline(t))
      }
    }
    if (toastBar) {
      const ratio = Math.max(0, Math.min(1, toast.remaining / Math.max(0.01, toast.duration)))
      const maxW = toastW - 6 * PX_U
      // 进度条按 2px 取整，避免每帧都改尺寸
      const bw = Math.max(PX_U, Math.floor((maxW * ratio) / PX_U) * PX_U)
      toastBar.set(toastX + 3 * PX_U, TOAST_TOP_Y + toastH - 5 * PX_U, bw, 2 * PX_U, col)
    }
  }

  return {
    init(
      pk: PixelKit,
      modalLayer: ClientUIBaseControl,
      bindCursor: DialogCursorBinder,
      callbacks: ToastDialogCallbacks
    ): void {
      pkRef = pk
      const lua = pk.lua
      const ui = pk.ui

      // 1. 公共 Dialog（层级高于普通弹窗）
      const dg = pk.group(modalLayer, 'PxDialogRoot')
      dialogRoot = dg.ctrl
      dialogGroupSetActive = (on: boolean) => dg.setActive(on)
      const dp = dialogRoot ?? modalLayer
      dialogHover = ui.createHoverController(dp, pk.prefabs.box, bindCursor, 'PxDialog')
      backdrop = pk.backdrop(dp, 'PxDialogBackdrop')
      backdrop.setActive(true)
      outsideCloser = createModalOutsideCloser(
        lua,
        ui,
        dp,
        pk.prefabs.btn,
        'PxDialog',
        bindCursor,
        () => {
          callbacks.onCloseDialog()
        }
      )
      panel = pk.panel(dp, 'PxDialogPanel', bindCursor, dialogHover, () => {
        callbacks.onCloseDialog()
      })
      panel.setActive(true)
      body = pk.text(dp, 'PxDialogBody', PX_FONT.BODY, 'center', 'middle')
      body.setActive(true)
      for (let i = 0; i < MAX_DIALOG_BUTTONS; i++) {
        const idx = i
        const btn = pk.button(dp, `PxDialogBtn${i}`, bindCursor, dialogHover, () => {
          callbacks.onConfirmOption(idx)
        })
        if (btn.click) {
          bindCursor(btn.click, lua.Enum.CursorEventType.CursorEnter, () => {
            callbacks.onSelectOption?.(idx)
          })
        }
        buttons.push(btn)
      }
      footer = pk.footer(dp, 'PxDialogFooter')
      footer.setActive(true)
      dg.setActive(false)

      // 2. 公共 Toast（最后创建，处于最顶层）
      const tg = pk.group(modalLayer, 'PxToastRoot')
      toastGroupSetActive = (on: boolean) => tg.setActive(on)
      const tp = tg.ctrl ?? modalLayer
      toastFrame = pk.frame(tp, 'PxToastFrame')
      toastFrame.setActive(true)
      toastIconOuter = pk.rect(tp, 'PxToastIconO')
      toastIconFillA = pk.rect(tp, 'PxToastIconA')
      toastIconFillB = pk.rect(tp, 'PxToastIconB')
      toastIconGloss = pk.rect(tp, 'PxToastIconG')
      toastIconOuter.setActive(true)
      toastIconFillA.setActive(true)
      toastIconFillB.setActive(true)
      toastIconGloss.setActive(true)
      toastGlyph = pk.icon(tp, 'PxToastIcon')
      toastText = pk.text(tp, 'PxToastText', PX_FONT.BODY, 'left', 'middle')
      toastText.setActive(true)
      toastBar = pk.rect(tp, 'PxToastBar')
      toastBar.setActive(true)
      tg.setActive(false)
    },

    render(world: MapleWorld): void {
      const t = resolveUiTheme(world)
      renderDialog(world, t)
      renderToast(world, t)
    }
  }
}
