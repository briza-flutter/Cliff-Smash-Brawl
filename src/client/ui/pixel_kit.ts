/**
 * 冒险岛风 2D RPG - 像素风界面组件库
 *
 * 画法约定（与 docs/ui_mockup/ui_target_v2.html 一一对应）：
 * - 所有形状都用「图片纯色块」画（直角）；文本框只放文字，底色永远透明
 * - 切角 = 两块交叉的矩形；边框 = 色块叠放；坐标按 2px 栅格
 * - 每个组件挂在一个透明容器下，整组显隐 / 悬停缩放只需操作容器
 * - 所有句柄只在值变化时调用引擎（渲染性能规则：Write Only On Change）
 */

import type {
  ClientGlobals,
  ClientUIBaseControl,
  ClientUITextBoxControl,
  ControlPrefabIndex,
  CursorEventType
} from 'genshin-ts/runtime/lua'

import { CONFIG, UI_REF_CONSTANTS } from '../config'
import type { Rgba } from '../maps/types'
import type { RectHandle } from '../scene_rects'
import { measureTextDisplayUnits } from '../world/utils'
import { PX_ICON_OUTLINE, type PxIconDef } from './pixel_icons'
import {
  MODAL_BACKDROP_OVERSCAN_X,
  MODAL_BACKDROP_OVERSCAN_Y,
  toTopLeft,
  type ClickableControl,
  type HoverController,
  type UiKit
} from './ui_kit'
import {
  PX_FONT,
  PX_TEXT_SHADOW,
  PX_WHITE,
  RARITY_COLOR,
  themeTextOutline,
  type PxButtonTone,
  type RarityKey,
  type UiTheme
} from './ui_theme'

/** 像素栅格单位 */
export const PX_U = 2

type LuaColor = ReturnType<ClientGlobals['Color']>
export type PxAlignH = 'left' | 'center' | 'right'
export type PxAlignV = 'top' | 'middle' | 'bottom'
export type PxBtnState = 'idle' | 'hover' | 'selected' | 'disabled'
export type PxCursorBinder = (
  this: void,
  control: ClickableControl,
  event: CursorEventType,
  callback: (this: void) => void
) => void

const SELECTED_TEXT: Rgba = [255, 240, 170, 255]
const TOGGLE_GLOSS: Rgba = [255, 255, 255, 70]
const TAG_SHADOW: Rgba = [0, 0, 0, 90]
const FOCUS_ACCENT: readonly [number, number, number] = [255, 224, 96]

/* ============================ 基础句柄 ============================ */

export interface PxRect {
  setActive(on: boolean): void
  set(x: number, y: number, w: number, h: number, c: Rgba): void
}

export interface PxText {
  readonly ctrl?: ClientUITextBoxControl
  setActive(on: boolean): void
  setRect(x: number, y: number, w: number, h: number): void
  setText(text: string): void
  setColor(c: Rgba): void
  setFontSize(size: number): void
  /** 传 undefined 关闭描边 */
  setOutline(c: Rgba | undefined): void
  setAlign(h: PxAlignH, v: PxAlignV): void
}

export interface PxGroup {
  readonly ctrl?: ClientUIBaseControl
  setActive(on: boolean): void
  setRect(x: number, y: number, w: number, h: number): void
}

export interface PxRotGroup {
  readonly ctrl?: ClientUIBaseControl
  setActive(on: boolean): void
  /** 以中心定位，rotDeg 为顺时针角度 */
  setCenter(cx: number, cy: number, w: number, h: number, rotDeg: number): void
}

/* ============================ 复合组件 ============================ */

export interface PxFrame {
  setActive(on: boolean): void
  /** fill / shade 缺省为主题面板色 */
  set(x: number, y: number, w: number, h: number, t: UiTheme, fill?: Rgba, shade?: Rgba): void
}

export interface PxButton {
  readonly click?: ClickableControl
  readonly group?: ClientUIBaseControl
  setActive(on: boolean): void
  layout(x: number, y: number, w: number, h: number): void
  style(t: UiTheme, tone: PxButtonTone, state: PxBtnState, label: string, fontSize: number): void
}

export interface PxToggle {
  readonly click?: ClickableControl
  setActive(on: boolean): void
  layout(x: number, y: number): void
  style(t: UiTheme, on: boolean, enabled: boolean): void
}

export interface PxTab {
  readonly click?: ClickableControl
  setActive(on: boolean): void
  layout(x: number, y: number, w: number, h: number): void
  style(t: UiTheme, on: boolean, label: string, fontSize: number): void
}

export interface PxTag {
  setActive(on: boolean): void
  /** border 为 undefined 时画单层底色；否则外圈 border + 内圈 fill */
  set(
    x: number,
    y: number,
    w: number,
    h: number,
    text: string,
    fill: Rgba,
    textColor: Rgba,
    border: Rgba | undefined,
    fontSize: number
  ): void
}

export interface PxRowCard {
  readonly title: PxText
  readonly desc: PxText
  setActive(on: boolean): void
  set(
    x: number,
    y: number,
    w: number,
    h: number,
    t: UiTheme,
    selected: boolean,
    bullet: boolean
  ): void
}

export interface PxPanel {
  readonly close?: PxButton
  setActive(on: boolean): void
  /** closeLabel 为 undefined 时隐藏关闭按钮 */
  set(
    x: number,
    y: number,
    w: number,
    h: number,
    t: UiTheme,
    title: string,
    sub: string,
    closeLabel: string | undefined
  ): void
  /** 标题栏下沿以下的内容区起点 Y */
  contentTop(this: void, y: number): number
}

export interface PxFooter {
  setActive(on: boolean): void
  set(x: number, y: number, w: number, h: number, t: UiTheme, text: string, fontSize: number): void
}

export interface PxBackdrop {
  setActive(on: boolean): void
  set(viewW: number, viewH: number, c: Rgba): void
}

export interface PxBar {
  setActive(on: boolean): void
  set(
    x: number,
    y: number,
    w: number,
    h: number,
    ratio: number,
    t: UiTheme,
    fill: Rgba,
    hi: Rgba
  ): void
}

export interface PxIcon {
  setActive(on: boolean): void
  /** def 为 undefined 时隐藏；cell 为每格像素数 */
  set(def: PxIconDef | undefined, x: number, y: number, cell: number): void
}

export interface PxItemSlot {
  readonly level: PxText
  readonly count: PxText
  readonly corner: PxText
  setActive(on: boolean): void
  set(
    x: number,
    y: number,
    size: number,
    t: UiTheme,
    def: PxIconDef | undefined,
    rarity: RarityKey,
    selected: boolean
  ): void
}

export interface PxImage {
  setActive(on: boolean): void
  /** 图片库图标；缺少图片模板时回退为 tint 底色 + glyph 文字 */
  set(iconId: number, glyph: string, x: number, y: number, size: number, tint: Rgba): void
}

export interface PxChip {
  setActive(on: boolean): void
  /** 资源小标签：16px 像素图标 + 文字，返回实际宽度 */
  set(x: number, y: number, def: PxIconDef, s: string, t: UiTheme): number
}

export interface PixelKit {
  readonly lua: ClientGlobals
  readonly ui: UiKit
  readonly prefabs: PixelKitPrefabs
  /** 每帧调用：当前主题（明暗变化时全部文字自动重算配色） */
  setEnv(this: void, theme: UiTheme): void
  color(this: void, rgba: Rgba): LuaColor
  group(this: void, parent: ClientUIBaseControl, name: string): PxGroup
  rotGroup(this: void, parent: ClientUIBaseControl, name: string): PxRotGroup
  rect(this: void, parent: ClientUIBaseControl, name: string): PxRect
  text(
    this: void,
    parent: ClientUIBaseControl,
    name: string,
    fontSize: number,
    h: PxAlignH,
    v: PxAlignV
  ): PxText
  frame(this: void, parent: ClientUIBaseControl, name: string): PxFrame
  button(
    this: void,
    parent: ClientUIBaseControl,
    name: string,
    bind: PxCursorBinder,
    hover: HoverController | undefined,
    onClick: (this: void) => void
  ): PxButton
  toggle(
    this: void,
    parent: ClientUIBaseControl,
    name: string,
    bind: PxCursorBinder,
    hover: HoverController | undefined,
    onClick: (this: void) => void
  ): PxToggle
  tab(
    this: void,
    parent: ClientUIBaseControl,
    name: string,
    bind: PxCursorBinder,
    hover: HoverController | undefined,
    onClick: (this: void) => void
  ): PxTab
  tag(this: void, parent: ClientUIBaseControl, name: string): PxTag
  rowCard(this: void, parent: ClientUIBaseControl, name: string): PxRowCard
  panel(
    this: void,
    parent: ClientUIBaseControl,
    name: string,
    bind: PxCursorBinder,
    hover: HoverController | undefined,
    onClose: ((this: void) => void) | undefined
  ): PxPanel
  footer(this: void, parent: ClientUIBaseControl, name: string): PxFooter
  backdrop(this: void, parent: ClientUIBaseControl, name: string): PxBackdrop
  bar(this: void, parent: ClientUIBaseControl, name: string): PxBar
  icon(this: void, parent: ClientUIBaseControl, name: string): PxIcon
  slot(this: void, parent: ClientUIBaseControl, name: string): PxItemSlot
  chip(this: void, parent: ClientUIBaseControl, name: string): PxChip
  image(this: void, parent: ClientUIBaseControl, name: string): PxImage
}

/** 文本框 / 图片模板 / 点击模板索引 */
export interface PixelKitPrefabs {
  readonly box?: ControlPrefabIndex
  readonly image?: ControlPrefabIndex
  readonly btn?: ControlPrefabIndex
}

/** 物品格尺寸对应的图标格子像素（56 → 3，即 48px 图标） */
export function pxIconCellForSlot(size: number): number {
  return Math.max(1, Math.floor((size - 4) / 16))
}

export function createPixelKit(lua: ClientGlobals, ui: UiKit, prefabs: PixelKitPrefabs): PixelKit {
  const rectPrefab = prefabs.image ?? prefabs.box
  const colorCache = new Map<Rgba, LuaColor>()
  const clearColor = lua.Color(0, 0, 0, 0)
  const alignH = {
    left: lua.Enum.TextHorizontalAlignment.Left,
    center: lua.Enum.TextHorizontalAlignment.Middle,
    right: lua.Enum.TextHorizontalAlignment.Right
  }
  const alignV = {
    top: lua.Enum.TextVerticalAlignment.Top,
    middle: lua.Enum.TextVerticalAlignment.Middle,
    bottom: lua.Enum.TextVerticalAlignment.Bottom
  }

  // 全局文字环境：主题明暗 + 是否移动端；变化时让所有文字句柄重排一次
  let envLight = false
  let envReady = false
  const textRestylers: Array<(this: void) => void> = []

  function setEnv(theme: UiTheme): void {
    const light = !theme.textOutline
    if (envReady && light === envLight) return
    envReady = true
    envLight = light
    for (let i = 0; i < textRestylers.length; i++) textRestylers[i]()
  }

  function color(rgba: Rgba): LuaColor {
    const cached = colorCache.get(rgba)
    if (cached !== undefined) return cached
    const c = lua.Color(rgba[0], rgba[1], rgba[2], rgba[3])
    colorCache.set(rgba, c)
    return c
  }

  /* ---------------- 容器 ---------------- */
  function spawnContainer(
    parent: ClientUIBaseControl,
    name: string
  ): ClientUIBaseControl | undefined {
    const existing = parent.GetChild(name)
    const prefab = prefabs.image ?? prefabs.box
    const raw =
      existing ??
      (prefab !== undefined ? lua.game.InstantiateClientUIControl(prefab, parent) : undefined)
    if (!raw) return undefined
    raw.name = name
    toTopLeft(raw)
    raw.SetAnchoredPosition(0, 0)
    raw.SetSizeDelta(CONFIG.SCREEN.WIDTH, CONFIG.SCREEN.HEIGHT)
    raw.SetLocalRotation(0, 0, 0)
    raw.SetLocalScale(1, 1, 1)
    if (lua.helper.isControl(raw, 'ClientUIImageControl')) {
      raw.imageColor = clearColor
    } else if (lua.helper.isControl(raw, 'ClientUITextBoxControl')) {
      raw.enableOutline = false
      raw.bgColor = clearColor
      raw.text = ''
    }
    raw.SetActive(true)
    return raw
  }

  function group(parent: ClientUIBaseControl, name: string): PxGroup {
    const ctrl = spawnContainer(parent, name)
    let active = true
    let cx = 0
    let cy = 0
    let cw: number = CONFIG.SCREEN.WIDTH
    let ch: number = CONFIG.SCREEN.HEIGHT
    const handle: {
      ctrl?: ClientUIBaseControl
      setActive(on: boolean): void
      setRect(x: number, y: number, w: number, h: number): void
    } = {
      setActive(on: boolean) {
        if (!ctrl || on === active) return
        active = on
        ctrl.SetActive(on)
      },
      setRect(x: number, y: number, w: number, h: number) {
        if (!ctrl) return
        if (x !== cx || y !== cy) {
          cx = x
          cy = y
          ctrl.SetAnchoredPosition(x, -y)
        }
        if (w !== cw || h !== ch) {
          cw = w
          ch = h
          ctrl.SetSizeDelta(w, h)
        }
      }
    }
    if (ctrl !== undefined) handle.ctrl = ctrl
    return handle
  }

  function rotGroup(parent: ClientUIBaseControl, name: string): PxRotGroup {
    const ctrl = spawnContainer(parent, name)
    if (ctrl) ctrl.SetPivot(0.5, 0.5)
    let active = true
    let cx = Number.NaN
    let cy = Number.NaN
    let cw = -1
    let ch = -1
    let cr = 0
    const handle: {
      ctrl?: ClientUIBaseControl
      setActive(on: boolean): void
      setCenter(x: number, y: number, w: number, h: number, rotDeg: number): void
    } = {
      setActive(on: boolean) {
        if (!ctrl || on === active) return
        active = on
        ctrl.SetActive(on)
      },
      setCenter(x: number, y: number, w: number, h: number, rotDeg: number) {
        if (!ctrl) return
        if (x !== cx || y !== cy) {
          cx = x
          cy = y
          ctrl.SetAnchoredPosition(x, -y)
        }
        if (w !== cw || h !== ch) {
          cw = w
          ch = h
          ctrl.SetSizeDelta(w, h)
        }
        if (rotDeg !== cr) {
          cr = rotDeg
          ctrl.SetLocalRotation(0, 0, -rotDeg)
        }
      }
    }
    if (ctrl !== undefined) handle.ctrl = ctrl
    return handle
  }

  /* ---------------- 纯色块 ---------------- */
  function rect(parent: ClientUIBaseControl, name: string): PxRect {
    const handle: RectHandle | undefined = ui.createWorldRect(parent, rectPrefab, name)
    if (handle) handle.SetActive(false)
    return {
      setActive(on: boolean) {
        if (handle) handle.SetActive(on)
      },
      set(x: number, y: number, w: number, h: number, c: Rgba) {
        if (!handle) return
        handle.SetAnchoredPosition(x, -y)
        handle.SetSizeDelta(w > 0 ? w : 0, h > 0 ? h : 0)
        handle.setFillColor(c)
      }
    }
  }

  /* ---------------- 文字 ----------------
   * 引擎规则：文字超出文本框（宽或高）会整段不显示。
   * 因此每个文字句柄记住「逻辑矩形」，按字号与内容测量所需尺寸：
   * 1) 单行宽度超出逻辑宽度时先逐级缩小字号（最多缩 TEXT_MAX_SHRINK 号）
   * 2) 仍放不下就把实际文本框按对齐方式向外扩（底色透明，看不出来）
   * 高度同理：按行数 × 行高 + 内边距保证不被裁掉。
   */
  function text(
    parent: ClientUIBaseControl,
    name: string,
    fontSize: number,
    h: PxAlignH,
    v: PxAlignV
  ): PxText {
    const ctrl = ui.findOrSpawnBox(parent, prefabs.box, {
      name,
      x: 0,
      y: 0,
      w: 10,
      h: 10,
      bg: clearColor,
      fontSize,
      fontColor: color(PX_WHITE),
      hAlign: h === 'center' ? 'center' : 'left',
      vAlign: v === 'top' ? 'top' : 'middle'
    })
    if (ctrl) {
      ctrl.bgColor = clearColor
      ctrl.adaptiveFontSize = false
      if (h === 'right') ctrl.horizontalAlignment = alignH.right
      if (v === 'bottom') ctrl.verticalAlignment = alignV.bottom
      ctrl.SetActive(false)
    }
    let active = false
    // 逻辑矩形与期望字号
    let lx = 0
    let ly = 0
    let lw = 10
    let lh = 10
    let baseSize = clampFont(fontSize)
    let curText = ''
    // 已写入引擎的实际值
    let ax = Number.NaN
    let ay = Number.NaN
    let aw = -1
    let ah = -1
    let curSize = -1
    // 调用方期望的颜色 / 描边；实际写入值由 restyle 按当前环境（主题明暗、是否移动端）换算
    let wantColor: Rgba | undefined
    let wantOutline: Rgba | undefined
    let curColor: Rgba | undefined
    let curOutlineOn: boolean | undefined
    let curOutline: Rgba | undefined
    let curH: PxAlignH = h
    let curV: PxAlignV = v

    const apply = (): void => {
      if (!ctrl) return
      const units = curText === '' ? 0 : measureTextDisplayUnits(curText)
      let lines = 1
      for (let i = 0; i < curText.length; i++) {
        if (curText.charCodeAt(i) === 10) lines += 1
      }
      let fs = baseSize
      const minFs = Math.max(UI_REF_CONSTANTS.MIN_FONT_SIZE, fs - TEXT_MAX_SHRINK)
      while (fs > minFs && textNeedW(units, fs) > lw) fs -= 1
      const needW = textNeedW(units, fs)
      const needH = lines * Math.ceil(fs * TEXT_LINE_H) + TEXT_PAD_H
      const w = Math.max(lw, needW)
      const hh = Math.max(lh, needH)
      const x =
        curH === 'left' ? lx : curH === 'right' ? lx - (w - lw) : lx - Math.floor((w - lw) / 2)
      const y =
        curV === 'top' ? ly : curV === 'bottom' ? ly - (hh - lh) : ly - Math.floor((hh - lh) / 2)
      if (fs !== curSize) {
        curSize = fs
        ctrl.fontSize = fs
      }
      if (x !== ax || y !== ay) {
        ax = x
        ay = y
        ctrl.SetAnchoredPosition(x, -y)
      }
      if (w !== aw || hh !== ah) {
        aw = w
        ah = hh
        ctrl.SetSizeDelta(w > 1 ? w : 1, hh > 1 ? hh : 1)
      }
    }

    /**
     * 浅色主题（羊皮纸）上：深色 / 彩色文字不描边，彩色文字自动压暗到可读亮度；
     * 浅色文字（白字、米色标题）说明它压在深色底或色块上，保留调用方给的描边。
     */
    const restyle = (): void => {
      if (!ctrl || wantColor === undefined) return
      let col = wantColor
      let outline = wantOutline
      if (envLight && rgbaLuma(wantColor) < TEXT_LIGHT_LUMA) {
        outline = undefined
        col = readableOnLight(wantColor)
      }
      if (col !== curColor) {
        curColor = col
        ctrl.fontColor = color(col)
      }
      const on = outline !== undefined
      if (on !== curOutlineOn) {
        curOutlineOn = on
        ctrl.enableOutline = on
      }
      if (outline !== undefined && outline !== curOutline) {
        curOutline = outline
        ctrl.outlineColor = color(outline)
      }
    }
    textRestylers.push(() => {
      restyle()
      apply()
    })

    const handle: {
      ctrl?: ClientUITextBoxControl
      setActive(on: boolean): void
      setRect(x: number, y: number, w: number, hh: number): void
      setText(s: string): void
      setColor(c: Rgba): void
      setFontSize(size: number): void
      setOutline(c: Rgba | undefined): void
      setAlign(nh: PxAlignH, nv: PxAlignV): void
    } = {
      setActive(on: boolean) {
        if (!ctrl || on === active) return
        active = on
        ctrl.SetActive(on)
      },
      setRect(x: number, y: number, w: number, hh: number) {
        if (x === lx && y === ly && w === lw && hh === lh) return
        lx = x
        ly = y
        lw = w
        lh = hh
        apply()
      },
      setText(s: string) {
        if (!ctrl || s === curText) return
        curText = s
        ctrl.text = s
        apply()
      },
      setColor(c: Rgba) {
        if (c === wantColor) return
        wantColor = c
        restyle()
      },
      setFontSize(size: number) {
        const s = clampFont(size)
        if (s === baseSize) return
        baseSize = s
        apply()
      },
      setOutline(c: Rgba | undefined) {
        if (!ctrl) return
        wantOutline = c
        if (wantColor === undefined) {
          // 还没设置颜色时先按原样写入描边开关
          const on = c !== undefined
          if (on !== curOutlineOn) {
            curOutlineOn = on
            ctrl.enableOutline = on
          }
          if (c !== undefined && c !== curOutline) {
            curOutline = c
            ctrl.outlineColor = color(c)
          }
          return
        }
        restyle()
      },
      setAlign(nh: PxAlignH, nv: PxAlignV) {
        if (!ctrl) return
        if (nh === curH && nv === curV) return
        if (nh !== curH) ctrl.horizontalAlignment = alignH[nh]
        if (nv !== curV) ctrl.verticalAlignment = alignV[nv]
        curH = nh
        curV = nv
        apply()
      }
    }
    if (ctrl !== undefined) handle.ctrl = ctrl
    return handle
  }
  /** 切角矩形（两块交叉矩形） */
  interface Notch {
    setActive(on: boolean): void
    set(x: number, y: number, w: number, h: number, c: Rgba, n: number): void
  }
  function notch(parent: ClientUIBaseControl, name: string): Notch {
    const a = rect(parent, `${name}_a`)
    const b = rect(parent, `${name}_b`)
    return {
      setActive(on: boolean) {
        a.setActive(on)
        b.setActive(on)
      },
      set(x: number, y: number, w: number, h: number, c: Rgba, n: number) {
        a.set(x + n, y, w - 2 * n, h, c)
        b.set(x, y + n, w, h - 2 * n, c)
      }
    }
  }

  /* ---------------- 面板框（7 块） ---------------- */
  function frame(parent: ClientUIBaseControl, name: string): PxFrame {
    const outer = notch(parent, `${name}_O`)
    const border = notch(parent, `${name}_B`)
    const hi = rect(parent, `${name}_H`)
    const fill = rect(parent, `${name}_F`)
    const shade = rect(parent, `${name}_S`)
    return {
      setActive(on: boolean) {
        outer.setActive(on)
        border.setActive(on)
        hi.setActive(on)
        fill.setActive(on)
        shade.setActive(on)
      },
      set(x: number, y: number, w: number, h: number, t: UiTheme, f?: Rgba, s?: Rgba) {
        const U = PX_U
        outer.set(x, y, w, h, t.outline, U)
        border.set(x + U, y + U, w - 2 * U, h - 2 * U, t.border, U)
        hi.set(x + 2 * U, y + U, w - 4 * U, U, t.borderHi)
        fill.set(x + 3 * U, y + 3 * U, w - 6 * U, h - 6 * U, f ?? t.fill)
        shade.set(x + 3 * U, y + h - 5 * U, w - 6 * U, 2 * U, s ?? t.fillShade)
      }
    }
  }

  /* ---------------- 按钮 ---------------- */
  function button(
    parent: ClientUIBaseControl,
    name: string,
    bind: PxCursorBinder,
    hover: HoverController | undefined,
    onClick: (this: void) => void
  ): PxButton {
    const g = group(parent, `${name}_G`)
    const gp = g.ctrl ?? parent
    const focus = notch(gp, `${name}_Fx`)
    const outer = notch(gp, `${name}_O`)
    const fill = notch(gp, `${name}_F`)
    const hi = rect(gp, `${name}_H`)
    const shade = rect(gp, `${name}_S`)
    const label = text(gp, `${name}_T`, PX_FONT.BODY, 'center', 'middle')
    const click = ui.findOrSpawnClickable(parent, prefabs.btn, `${name}_Click`, 0, 0, 10, 10)
    if (click) {
      bind(click, lua.Enum.CursorEventType.CursorClick, onClick)
      if (g.ctrl) hover?.attach(click, g.ctrl, FOCUS_ACCENT)
      click.SetActive(false)
    }
    g.setActive(false)
    outer.setActive(true)
    fill.setActive(true)
    hi.setActive(true)
    shade.setActive(true)
    label.setActive(true)
    let visible = false
    let enabled = true
    let bx = Number.NaN
    let by = Number.NaN
    let bw = 0
    let bh = 0
    let clickOn = false
    const syncClick = (): void => {
      const want = visible && enabled
      if (!click || want === clickOn) return
      clickOn = want
      click.SetActive(want)
    }
    const handle: {
      click?: ClickableControl
      group?: ClientUIBaseControl
      setActive(on: boolean): void
      layout(x: number, y: number, w: number, h: number): void
      style(t: UiTheme, tone: PxButtonTone, state: PxBtnState, s: string, fontSize: number): void
    } = {
      setActive(on: boolean) {
        visible = on
        g.setActive(on)
        syncClick()
      },
      layout(x: number, y: number, w: number, h: number) {
        if (x === bx && y === by && w === bw && h === bh) return
        const resized = w !== bw || h !== bh
        bx = x
        by = y
        bw = w
        bh = h
        g.setRect(x, y, w, h)
        if (click) {
          click.SetAnchoredPosition(x, -y)
          click.SetSizeDelta(w, h)
        }
        hover?.setRect(click, x, y, w, h)
        if (resized) label.setRect(0, 0, w, h - 2 * PX_U)
      },
      style(t: UiTheme, tone: PxButtonTone, state: PxBtnState, s: string, fontSize: number) {
        const U = PX_U
        const disabled = state === 'disabled'
        const c = disabled ? t.btnDisabled : t.btn[tone]
        const selected = state === 'selected'
        focus.setActive(selected)
        if (selected) focus.set(-2 * U, -2 * U, bw + 4 * U, bh + 4 * U, t.focus, 2 * U)
        outer.set(0, 0, bw, bh, t.outline, U)
        fill.set(U, U, bw - 2 * U, bh - 2 * U, state === 'hover' ? c.hover : c.fill, U)
        hi.set(2 * U, U, bw - 4 * U, U, c.hi)
        shade.set(U, bh - 3 * U, bw - 2 * U, 2 * U, c.shade)
        label.setText(selected ? `▶ ${s}` : s)
        label.setFontSize(fontSize)
        label.setColor(disabled ? t.btnDisabledText : selected ? SELECTED_TEXT : PX_WHITE)
        label.setOutline(disabled ? undefined : c.shade)
        enabled = !disabled
        syncClick()
      }
    }
    if (click !== undefined) handle.click = click
    if (g.ctrl !== undefined) handle.group = g.ctrl
    return handle
  }

  /* ---------------- 开关 ---------------- */
  function toggle(
    parent: ClientUIBaseControl,
    name: string,
    bind: PxCursorBinder,
    hover: HoverController | undefined,
    onClick: (this: void) => void
  ): PxToggle {
    const W = 96
    const H = 32
    const g = group(parent, `${name}_G`)
    const gp = g.ctrl ?? parent
    const outer = notch(gp, `${name}_O`)
    const track = notch(gp, `${name}_Tr`)
    const gloss = rect(gp, `${name}_Gl`)
    const knobOut = notch(gp, `${name}_KO`)
    const knob = notch(gp, `${name}_K`)
    const label = text(gp, `${name}_T`, PX_FONT.CAPTION, 'center', 'middle')
    const click = ui.findOrSpawnClickable(parent, prefabs.btn, `${name}_Click`, 0, 0, W, H)
    if (click) {
      bind(click, lua.Enum.CursorEventType.CursorClick, onClick)
      if (g.ctrl) hover?.attach(click, g.ctrl, FOCUS_ACCENT)
      click.SetActive(false)
    }
    g.setActive(false)
    outer.setActive(true)
    track.setActive(true)
    gloss.setActive(true)
    knobOut.setActive(true)
    knob.setActive(true)
    label.setActive(true)
    let visible = false
    let enabled = true
    let clickOn = false
    let lx = Number.NaN
    let ly = Number.NaN
    const syncClick = (): void => {
      const want = visible && enabled
      if (!click || want === clickOn) return
      clickOn = want
      click.SetActive(want)
    }
    const handle: {
      click?: ClickableControl
      setActive(on: boolean): void
      layout(x: number, y: number): void
      style(t: UiTheme, on: boolean, en: boolean): void
    } = {
      setActive(on: boolean) {
        visible = on
        g.setActive(on)
        syncClick()
      },
      layout(x: number, y: number) {
        if (x === lx && y === ly) return
        lx = x
        ly = y
        g.setRect(x, y, W, H)
        if (click) {
          click.SetAnchoredPosition(x, -y)
          click.SetSizeDelta(W, H)
        }
        hover?.setRect(click, x, y, W, H)
      },
      style(t: UiTheme, on: boolean, en: boolean) {
        const U = PX_U
        outer.set(0, 0, W, H, t.outline, U)
        track.set(U, U, W - 2 * U, H - 2 * U, on ? t.toggleOn : t.toggleOff, U)
        gloss.set(2 * U, U, W - 4 * U, U, TOGGLE_GLOSS)
        const kx = on ? 50 : 6
        knobOut.set(kx, 6, 40, 20, t.outline, U)
        knob.set(kx + U, 6 + U, 36, 16, t.knob, U)
        label.setRect(on ? 6 : 48, 0, 42, H)
        label.setText(on ? '开' : '关')
        label.setColor(PX_WHITE)
        label.setOutline(t.outline)
        enabled = en
        syncClick()
      }
    }
    if (click !== undefined) handle.click = click
    return handle
  }

  /* ---------------- 页签 ---------------- */
  function tab(
    parent: ClientUIBaseControl,
    name: string,
    bind: PxCursorBinder,
    hover: HoverController | undefined,
    onClick: (this: void) => void
  ): PxTab {
    const g = group(parent, `${name}_G`)
    const gp = g.ctrl ?? parent
    const outer = notch(gp, `${name}_O`)
    const fill = notch(gp, `${name}_F`)
    const line = rect(gp, `${name}_L`)
    const label = text(gp, `${name}_T`, PX_FONT.BODY, 'center', 'middle')
    const click = ui.findOrSpawnClickable(parent, prefabs.btn, `${name}_Click`, 0, 0, 10, 10)
    if (click) {
      bind(click, lua.Enum.CursorEventType.CursorClick, onClick)
      if (g.ctrl) hover?.attach(click, g.ctrl, FOCUS_ACCENT)
      click.SetActive(false)
    }
    g.setActive(false)
    outer.setActive(true)
    fill.setActive(true)
    label.setActive(true)
    let tw = 0
    let th = 0
    let lx = Number.NaN
    let ly = Number.NaN
    let clickOn = false
    const handle: {
      click?: ClickableControl
      setActive(on: boolean): void
      layout(x: number, y: number, w: number, h: number): void
      style(t: UiTheme, on: boolean, s: string, fontSize: number): void
    } = {
      setActive(on: boolean) {
        g.setActive(on)
        if (click && on !== clickOn) {
          clickOn = on
          click.SetActive(on)
        }
      },
      layout(x: number, y: number, w: number, h: number) {
        if (x === lx && y === ly && w === tw && h === th) return
        lx = x
        ly = y
        tw = w
        th = h
        g.setRect(x, y, w, h)
        if (click) {
          click.SetAnchoredPosition(x, -y)
          click.SetSizeDelta(w, h)
        }
        hover?.setRect(click, x, y, w, h)
        label.setRect(0, 0, w, h - PX_U)
      },
      style(t: UiTheme, on: boolean, s: string, fontSize: number) {
        const U = PX_U
        outer.set(0, 0, tw, th, t.outline, U)
        fill.set(U, U, tw - 2 * U, th - 2 * U, on ? t.rowFill : t.tabOff, U)
        line.setActive(on)
        if (on) line.set(12, th - 3 * U, tw - 24, 2 * U, t.trim)
        label.setText(s)
        label.setFontSize(fontSize)
        label.setColor(on ? t.text : t.tabOffText)
        label.setOutline(on ? themeTextOutline(t) : undefined)
      }
    }
    if (click !== undefined) handle.click = click
    return handle
  }

  /* ---------------- 小标签 ---------------- */
  function tag(parent: ClientUIBaseControl, name: string): PxTag {
    const outer = notch(parent, `${name}_O`)
    const inner = notch(parent, `${name}_I`)
    const shadow = rect(parent, `${name}_Sh`)
    const label = text(parent, `${name}_T`, PX_FONT.BADGE, 'center', 'middle')
    let active = false
    let bordered = false
    return {
      setActive(on: boolean) {
        active = on
        outer.setActive(on)
        inner.setActive(on && bordered)
        shadow.setActive(on && !bordered)
        label.setActive(on)
      },
      set(
        x: number,
        y: number,
        w: number,
        h: number,
        s: string,
        fill: Rgba,
        textColor: Rgba,
        border: Rgba | undefined,
        fontSize: number
      ) {
        const U = PX_U
        bordered = border !== undefined
        if (border !== undefined) {
          outer.set(x, y, w, h, border, U)
          inner.set(x + U, y + U, w - 2 * U, h - 2 * U, fill, U)
        } else {
          outer.set(x, y, w, h, fill, U)
          shadow.set(x + U, y + h, w - 2 * U, U, TAG_SHADOW)
        }
        inner.setActive(active && bordered)
        shadow.setActive(active && !bordered)
        label.setRect(x, y, w, h)
        label.setText(s)
        label.setFontSize(fontSize)
        label.setColor(textColor)
        label.setOutline(PX_TEXT_SHADOW)
      }
    }
  }

  /* ---------------- 行卡片 ---------------- */
  function rowCard(parent: ClientUIBaseControl, name: string): PxRowCard {
    const focus = notch(parent, `${name}_Fx`)
    const outer = notch(parent, `${name}_O`)
    const fill = notch(parent, `${name}_F`)
    const bulletRect = rect(parent, `${name}_Bu`)
    const titleText = text(parent, `${name}_Ti`, PX_FONT.SUB, 'left', 'middle')
    const desc = text(parent, `${name}_De`, PX_FONT.CAPTION, 'left', 'middle')
    let active = false
    let sel = false
    let hasBullet = true
    let cardX = 0
    let cardY = 0
    let titleCy = Number.NaN
    let curTheme: UiTheme | undefined
    // 小方块始终与标题文字的垂直中心对齐（标题放在卡片哪一行都跟着走）
    const placeBullet = (): void => {
      if (!hasBullet || curTheme === undefined) return
      const cy = Number.isNaN(titleCy) ? cardY + 24 : titleCy
      bulletRect.set(cardX + 14, Math.round(cy - 4), 8, 8, curTheme.bullet)
    }
    const title: {
      ctrl?: ClientUITextBoxControl
      setActive(on: boolean): void
      setRect(x: number, y: number, w: number, h: number): void
      setText(s: string): void
      setColor(c: Rgba): void
      setFontSize(size: number): void
      setOutline(c: Rgba | undefined): void
      setAlign(h: PxAlignH, v: PxAlignV): void
    } = {
      setActive(on: boolean) {
        titleText.setActive(on)
      },
      setRect(x: number, y: number, w: number, h: number) {
        titleText.setRect(x, y, w, h)
        titleCy = y + h / 2
        placeBullet()
      },
      setText(s: string) {
        titleText.setText(s)
      },
      setColor(c: Rgba) {
        titleText.setColor(c)
      },
      setFontSize(size: number) {
        titleText.setFontSize(size)
      },
      setOutline(c: Rgba | undefined) {
        titleText.setOutline(c)
      },
      setAlign(h: PxAlignH, v: PxAlignV) {
        titleText.setAlign(h, v)
      }
    }
    if (titleText.ctrl !== undefined) title.ctrl = titleText.ctrl
    return {
      title,
      desc,
      setActive(on: boolean) {
        active = on
        focus.setActive(on && sel)
        outer.setActive(on)
        fill.setActive(on)
        bulletRect.setActive(on && hasBullet)
        title.setActive(on)
        desc.setActive(on)
      },
      set(
        x: number,
        y: number,
        w: number,
        h: number,
        t: UiTheme,
        selected: boolean,
        bullet: boolean
      ) {
        const U = PX_U
        sel = selected
        hasBullet = bullet
        focus.setActive(active && selected)
        if (selected) focus.set(x - 2 * U, y - 2 * U, w + 4 * U, h + 4 * U, t.focus, 2 * U)
        outer.set(x, y, w, h, t.rowLine, U)
        fill.set(x + U, y + U, w - 2 * U, h - 2 * U, t.rowFill, U)
        bulletRect.setActive(active && bullet)
        if (x !== cardX || y !== cardY) titleCy = Number.NaN
        cardX = x
        cardY = y
        curTheme = t
        placeBullet()
        const ol = themeTextOutline(t)
        title.setColor(t.text)
        title.setOutline(ol)
        desc.setColor(t.sub)
        desc.setOutline(ol)
      }
    }
  }

  /* ---------------- 面板（框 + 标题栏 + 关闭按钮） ---------------- */
  function panel(
    parent: ClientUIBaseControl,
    name: string,
    bind: PxCursorBinder,
    hover: HoverController | undefined,
    onClose: ((this: void) => void) | undefined
  ): PxPanel {
    const HEADER_H = 44
    const body = frame(parent, `${name}_Fr`)
    const header = rect(parent, `${name}_Hd`)
    const headerHi = rect(parent, `${name}_HdH`)
    const trim = rect(parent, `${name}_Tm`)
    const trimOut = rect(parent, `${name}_TmO`)
    const dia1 = rect(parent, `${name}_D1`)
    const dia2 = rect(parent, `${name}_D2`)
    const dia3 = rect(parent, `${name}_D3`)
    const title = text(parent, `${name}_Ti`, 20, 'left', 'middle')
    const sub = text(parent, `${name}_Sub`, PX_FONT.CAPTION, 'left', 'middle')
    const close =
      onClose !== undefined ? button(parent, `${name}_Close`, bind, hover, onClose) : undefined
    let active = false
    let hasClose = false
    const all = [header, headerHi, trim, trimOut, dia1, dia2, dia3]
    const handle: {
      close?: PxButton
      setActive(on: boolean): void
      set(
        x: number,
        y: number,
        w: number,
        h: number,
        t: UiTheme,
        s: string,
        subText: string,
        closeLabel: string | undefined
      ): void
      contentTop(this: void, y: number): number
    } = {
      setActive(on: boolean) {
        active = on
        body.setActive(on)
        for (let i = 0; i < all.length; i++) all[i].setActive(on)
        title.setActive(on)
        sub.setActive(on)
        if (close) close.setActive(on && hasClose)
      },
      set(
        x: number,
        y: number,
        w: number,
        h: number,
        t: UiTheme,
        s: string,
        subText: string,
        closeLabel: string | undefined
      ) {
        const U = PX_U
        body.set(x, y, w, h, t)
        header.set(x + 3 * U, y + 3 * U, w - 6 * U, HEADER_H, t.header)
        headerHi.set(x + 3 * U, y + 3 * U, w - 6 * U, U, t.headerHi)
        trim.set(x + 3 * U, y + 3 * U + HEADER_H, w - 6 * U, U, t.trim)
        trimOut.set(x + 3 * U, y + 3 * U + HEADER_H + U, w - 6 * U, U, t.outline)
        dia1.set(x + 22, y + 22, 8, 8, t.trim)
        dia2.set(x + 24, y + 20, 4, 12, t.trim)
        dia3.set(x + 20, y + 24, 12, 4, t.trim)
        const titleW = Math.min(w - 200, Math.max(40, estimateTextWidth(s, PX_FONT.TITLE) + 8))
        title.setRect(x + 40, y + 6, titleW, HEADER_H)
        title.setText(s)
        title.setFontSize(PX_FONT.TITLE)
        title.setColor(t.title)
        title.setOutline(t.titleOutline)
        sub.setRect(x + 40 + titleW + 8, y + 8, Math.max(10, w - titleW - 320), HEADER_H)
        sub.setText(subText)
        sub.setColor(t.title)
        sub.setOutline(t.titleOutline)
        hasClose = closeLabel !== undefined
        if (close) {
          close.setActive(active && hasClose)
          if (closeLabel !== undefined) {
            const cw = Math.max(96, estimateTextWidth(closeLabel, PX_FONT.CAPTION) + 32)
            close.layout(x + w - 20 - cw, y + 12, cw, 32)
            close.style(t, 'secondary', 'idle', closeLabel, PX_FONT.CAPTION)
          }
        }
      },
      contentTop(y: number): number {
        return y + 3 * PX_U + HEADER_H + 2 * PX_U + 16
      }
    }
    if (close !== undefined) handle.close = close
    return handle
  }

  /* ---------------- 底部提示条 ---------------- */
  function footer(parent: ClientUIBaseControl, name: string): PxFooter {
    const line = rect(parent, `${name}_L`)
    const fill = rect(parent, `${name}_F`)
    const label = text(parent, `${name}_T`, PX_FONT.CAPTION, 'center', 'middle')
    return {
      setActive(on: boolean) {
        line.setActive(on)
        fill.setActive(on)
        label.setActive(on)
      },
      set(x: number, y: number, w: number, h: number, t: UiTheme, s: string, fontSize: number) {
        line.set(x, y, w, PX_U, t.rowLine)
        fill.set(x, y + PX_U, w, h - PX_U, t.footer)
        label.setRect(x, y + PX_U, w, h - PX_U)
        label.setText(s)
        label.setFontSize(fontSize)
        label.setColor(t.sub)
        label.setOutline(themeTextOutline(t))
      }
    }
  }

  /* ---------------- 全屏遮罩 ---------------- */
  function backdrop(parent: ClientUIBaseControl, name: string): PxBackdrop {
    const r = rect(parent, name)
    return {
      setActive(on: boolean) {
        r.setActive(on)
      },
      set(viewW: number, viewH: number, c: Rgba) {
        const vw = viewW > 0 ? viewW : CONFIG.SCREEN.WIDTH
        const vh = viewH > 0 ? viewH : CONFIG.SCREEN.HEIGHT
        const bx = -(vw - CONFIG.SCREEN.WIDTH) * 0.5 - MODAL_BACKDROP_OVERSCAN_X
        const by = -(vh - CONFIG.SCREEN.HEIGHT) * 0.5 - MODAL_BACKDROP_OVERSCAN_Y
        r.set(bx, by, vw + MODAL_BACKDROP_OVERSCAN_X * 2, vh + MODAL_BACKDROP_OVERSCAN_Y * 2, c)
      }
    }
  }

  /* ---------------- 进度条 ---------------- */
  function bar(parent: ClientUIBaseControl, name: string): PxBar {
    const out = rect(parent, `${name}_O`)
    const track = rect(parent, `${name}_Tr`)
    const fill = rect(parent, `${name}_F`)
    const hi = rect(parent, `${name}_H`)
    return {
      setActive(on: boolean) {
        out.setActive(on)
        track.setActive(on)
        fill.setActive(on)
        hi.setActive(on)
      },
      set(
        x: number,
        y: number,
        w: number,
        h: number,
        ratio: number,
        t: UiTheme,
        f: Rgba,
        h2: Rgba
      ) {
        const U = PX_U
        const r = ratio < 0 ? 0 : ratio > 1 ? 1 : ratio
        const fw = Math.floor((w - 2 * U) * r)
        out.set(x, y, w, h, t.outline)
        track.set(x + U, y + U, w - 2 * U, h - 2 * U, t.fillShade)
        fill.set(x + U, y + U, fw, h - 2 * U, f)
        hi.set(x + U, y + U, fw, U, h2)
      }
    }
  }

  /* ---------------- 像素图标（懒创建色块池） ---------------- */
  function icon(parent: ClientUIBaseControl, name: string): PxIcon {
    const box = group(parent, `${name}_I`)
    const host = box.ctrl ?? parent
    const layers: PxRotGroup[] = []
    const pools: PxRect[][] = []
    const used: number[] = []
    let lastDef: PxIconDef | undefined
    let lastX = Number.NaN
    let lastY = Number.NaN
    let lastCell = -1
    box.setActive(false)
    const ensureLayer = (i: number): void => {
      while (layers.length <= i) {
        const li = layers.length
        layers.push(rotGroup(host, `${name}_L${li}`))
        pools.push([])
        used.push(0)
      }
    }
    return {
      setActive(on: boolean) {
        box.setActive(on && lastDef !== undefined)
      },
      set(def: PxIconDef | undefined, x: number, y: number, cell: number) {
        if (def === undefined) {
          lastDef = undefined
          box.setActive(false)
          return
        }
        box.setActive(true)
        if (def === lastDef && x === lastX && y === lastY && cell === lastCell) return
        const size = 16 * cell
        box.setRect(x, y, size, size)
        lastX = x
        lastY = y
        if (def === lastDef && cell === lastCell) return
        lastDef = def
        lastCell = cell
        for (let li = 0; li < def.layers.length; li++) {
          ensureLayer(li)
          const L = def.layers[li]
          const lg = layers[li]
          const pool = pools[li]
          lg.setActive(true)
          lg.setCenter(size / 2, size / 2, size, size, L.rot)
          const lp = lg.ctrl ?? host
          let idx = 0
          const take = (): PxRect => {
            if (idx >= pool.length) pool.push(rect(lp, `${name}_L${li}_${pool.length}`))
            const r = pool[idx]
            idx += 1
            return r
          }
          const parts = L.parts
          for (let pi = 0; pi < parts.length; pi++) {
            const p = parts[pi]
            if (!p.o) continue
            const r = take()
            r.setActive(true)
            r.set(
              (p.x - 1) * cell,
              (p.y + L.dy - 1) * cell,
              (p.w + 2) * cell,
              (p.h + 2) * cell,
              PX_ICON_OUTLINE
            )
          }
          for (let pi = 0; pi < parts.length; pi++) {
            const p = parts[pi]
            const r = take()
            r.setActive(true)
            r.set(p.x * cell, (p.y + L.dy) * cell, p.w * cell, p.h * cell, p.c)
          }
          for (let k = idx; k < used[li]; k++) pool[k].setActive(false)
          used[li] = idx
        }
        for (let li = def.layers.length; li < layers.length; li++) layers[li].setActive(false)
      }
    }
  }

  /* ---------------- 物品格 ---------------- */
  function slot(parent: ClientUIBaseControl, name: string): PxItemSlot {
    const g = group(parent, `${name}_G`)
    const gp = g.ctrl ?? parent
    const focus = notch(gp, `${name}_Fx`)
    const outer = notch(gp, `${name}_O`)
    const rim = notch(gp, `${name}_R`)
    const fill = rect(gp, `${name}_F`)
    const hi = rect(gp, `${name}_H`)
    const ic = icon(gp, `${name}_Ic`)
    const level = text(gp, `${name}_Lv`, PX_FONT.BADGE, 'left', 'top')
    const count = text(gp, `${name}_Ct`, PX_FONT.BADGE, 'right', 'bottom')
    const corner = text(gp, `${name}_Cn`, PX_FONT.BADGE, 'right', 'bottom')
    g.setActive(false)
    outer.setActive(true)
    rim.setActive(true)
    fill.setActive(true)
    hi.setActive(true)
    level.setOutline(PX_TEXT_SHADOW)
    count.setOutline(PX_TEXT_SHADOW)
    corner.setOutline(PX_TEXT_SHADOW)
    level.setColor(PX_WHITE)
    count.setColor(PX_WHITE)
    corner.setColor(PX_WHITE)
    let lastSize = -1
    return {
      level,
      count,
      corner,
      setActive(on: boolean) {
        g.setActive(on)
      },
      set(
        x: number,
        y: number,
        size: number,
        t: UiTheme,
        def: PxIconDef | undefined,
        rarity: RarityKey,
        selected: boolean
      ) {
        const U = PX_U
        g.setRect(x, y, size, size)
        focus.setActive(selected)
        if (selected) focus.set(-2 * U, -2 * U, size + 4 * U, size + 4 * U, t.focus, 2 * U)
        outer.set(0, 0, size, size, t.outline, U)
        rim.set(
          U,
          U,
          size - 2 * U,
          size - 2 * U,
          def !== undefined ? RARITY_COLOR[rarity] : t.rowLine,
          U
        )
        fill.set(2 * U, 2 * U, size - 4 * U, size - 4 * U, t.fillShade)
        hi.set(2 * U, 2 * U, size - 4 * U, U, t.rowFill)
        const cell = pxIconCellForSlot(size)
        const isz = 16 * cell
        ic.set(def, Math.floor((size - isz) / 2), Math.floor((size - isz) / 2), cell)
        if (size !== lastSize) {
          lastSize = size
          level.setRect(4, 2, size - 8, 16)
          count.setRect(4, size - 20, size - 8, 17)
          corner.setRect(4, size - 20, size - 8, 17)
        }
      }
    }
  }

  /* ---------------- 资源小标签 ---------------- */
  function chip(parent: ClientUIBaseControl, name: string): PxChip {
    const bg = notch(parent, `${name}_B`)
    const ic = icon(parent, `${name}_Ic`)
    const label = text(parent, `${name}_T`, PX_FONT.CAPTION, 'left', 'middle')
    let active = false
    return {
      setActive(on: boolean) {
        active = on
        bg.setActive(on)
        ic.setActive(on)
        label.setActive(on)
      },
      set(x: number, y: number, def: PxIconDef, s: string, t: UiTheme): number {
        const w = pxChipWidth(s)
        bg.set(x, y, w, 32, t.tagFill, PX_U)
        ic.set(def, x + 6, y + 8, 1)
        ic.setActive(active)
        // 文本框自带约 10px 内边距：框从 x+16 起，文字正好落在图标右侧
        label.setRect(x + 16, y, w - 16, 32)
        label.setText(s)
        label.setColor(t.tagText)
        label.setOutline(PX_TEXT_SHADOW)
        return w
      }
    }
  }

  /* ---------------- 平台图片（技能 / 觉醒等仍使用图片库图标的地方） ---------------- */
  function image(parent: ClientUIBaseControl, name: string): PxImage {
    const handle = ui.createSpriteIcon(parent, prefabs.image, prefabs.box, name, 0, clearColor, '')
    handle?.SetActive(false)
    let active = false
    let lastTint: Rgba | undefined
    return {
      setActive(on: boolean) {
        if (!handle || on === active) return
        active = on
        handle.SetActive(on)
      },
      set(iconId: number, glyph: string, x: number, y: number, size: number, tint: Rgba) {
        if (!handle) return
        handle.SetSprite(iconId, color(tint), glyph)
        handle.SetRect(x, y, size, size)
        if (tint !== lastTint) {
          lastTint = tint
          handle.SetTint(color(tint))
        }
      }
    }
  }

  return {
    lua,
    ui,
    prefabs,
    setEnv,
    color,
    group,
    rotGroup,
    rect,
    text,
    frame,
    button,
    toggle,
    tab,
    tag,
    rowCard,
    panel,
    footer,
    backdrop,
    bar,
    icon,
    slot,
    chip,
    image
  }
}

/** 文字测量参数（与 world/utils 的 calcTextBoxMaxUnits / fitWrappedText 同一套口径：中文 2 单位，半角 1 单位） */
const TEXT_UNIT_W = 0.56
const TEXT_LINE_H = 1.38
const TEXT_PAD_W = 20
const TEXT_PAD_H = 10
const TEXT_MAX_SHRINK = 3
/** 亮度高于此值的文字视为「浅色字压在深色底上」，浅色主题下保留描边 */
const TEXT_LIGHT_LUMA = 0.72
/** 浅色主题上彩色文字压暗后的目标亮度上限 */
const TEXT_ON_LIGHT_MAX_LUMA = 0.4

function rgbaLuma(c: Rgba): number {
  return (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255
}

const readableCache = new Map<Rgba, Rgba>()
/** 浅色底上的可读文字色：亮度超过上限时按比例压暗（色相不变） */
function readableOnLight(c: Rgba): Rgba {
  const luma = rgbaLuma(c)
  if (luma <= TEXT_ON_LIGHT_MAX_LUMA) return c
  const cached = readableCache.get(c)
  if (cached !== undefined) return cached
  const f = TEXT_ON_LIGHT_MAX_LUMA / luma
  const out: Rgba = [Math.round(c[0] * f), Math.round(c[1] * f), Math.round(c[2] * f), c[3]]
  readableCache.set(c, out)
  return out
}

function clampFont(size: number): number {
  return Math.max(
    UI_REF_CONSTANTS.MIN_FONT_SIZE,
    Math.min(UI_REF_CONSTANTS.MAX_FONT_SIZE, Math.round(size))
  )
}

/** 单行文字显示所需的文本框宽度（含引擎内边距） */
function textNeedW(units: number, fs: number): number {
  return units <= 0 ? 0 : Math.ceil(units * fs * TEXT_UNIT_W) + TEXT_PAD_W
}

/** 资源小标签宽度：图标区 26 + 文字 + 右边距 8 */
export function pxChipWidth(s: string): number {
  return 34 + estimateTextWidth(s, PX_FONT.CAPTION)
}

/** 估算单行文字的可见宽度（不含内边距），用于摆放文字后面的元素 */
export function estimateTextWidth(s: string, fontSize: number): number {
  return Math.ceil(measureTextDisplayUnits(s) * fontSize * TEXT_UNIT_W)
}
