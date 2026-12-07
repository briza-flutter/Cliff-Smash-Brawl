/**
 * 冒险岛风 2D RPG - 独立「游戏设置」弹窗视图（像素风）
 * 统一收纳操作模式（键鼠/全键盘）、显示消息通知、音乐与音效开关，保持主界面 HUD 整洁。
 */

import type { ClientUIBaseControl, CursorEventType } from 'genshin-ts/runtime/lua'

import type { MapleWorld } from '../world'
import { fitWrappedText } from '../world/utils'
import {
  BINDABLE_ACTIONS,
  formatCombatBindingSummary,
  getKeyLabel,
  type BindableActionId
} from './keybindings'
import {
  PX_U,
  type PixelKit,
  type PxBackdrop,
  type PxButton,
  type PxFooter,
  type PxGroup,
  type PxPanel,
  type PxRowCard,
  type PxTab,
  type PxToggle
} from './pixel_kit'
import {
  createModalOutsideCloser,
  type ClickableControl,
  type HoverController,
  type ModalOutsideCloser
} from './ui_kit'
import { PX_FONT, resolveUiTheme } from './ui_theme'

const PANEL_X = 270
const PANEL_Y = 54
const PANEL_W = 740
const PANEL_H = 612

const CARD_X = PANEL_X + 24
const CARD_W = PANEL_W - 48
const TAB_Y = PANEL_Y + 66
const TAB_W = 160
const TAB_H = 34
const CARD_Y0 = TAB_Y + TAB_H + 12
const CARD_H = 66
const CARD_GAP = 8

const KEY_HEADER_Y = CARD_Y0
const KEY_GRID_Y0 = KEY_HEADER_Y + 48
const KEY_ROW_H = 42
const KEY_ROW_GAP = 6
const KEY_COL_W = 338
const KEY_COL_GAP = 16
const KEY_ROWS_COL0 = 6

const FOOTER_H = 34
const FOOTER_Y = PANEL_Y + PANEL_H - 3 * PX_U - FOOTER_H

const MODE_BTN_W = 220
const MODE_BTN_H = 36
const TOGGLE_W = 96

export interface SettingsViewCallbacks {
  onClose(this: void): void
  onToggleControlMode(this: void): void
  onToggleChatNotice(this: void): void
  onToggleAudioMuted(this: void): void
  onToggleShowMonsterHp(this: void): void
  onToggleTownCameraMode(this: void): void
  onToggleReduceMotion(this: void): void
  onStartRebind(this: void, action: BindableActionId): void
  onCancelRebind(this: void): void
  onResetKeybindings(this: void): void
}

type SettingsCursorBinder = (
  this: void,
  control: ClickableControl,
  event: CursorEventType,
  callback: (this: void) => void
) => void

export interface SettingsView {
  init(
    this: void,
    pk: PixelKit,
    modalLayer: ClientUIBaseControl,
    bindCursor: SettingsCursorBinder,
    modalHover: HoverController | undefined,
    callbacks: SettingsViewCallbacks
  ): void
  render(
    this: void,
    world: MapleWorld,
    isMobile: boolean,
    isController: boolean,
    isKb: boolean
  ): void
  setActiveTab(this: void, tab: 0 | 1): void
}

export function createSettingsView(): SettingsView {
  let root: PxGroup | undefined
  let generalGroup: PxGroup | undefined
  let keysGroup: PxGroup | undefined
  let backdrop: PxBackdrop | undefined
  let outsideCloser: ModalOutsideCloser | undefined
  let panel: PxPanel | undefined
  let footer: PxFooter | undefined
  const tabs: PxTab[] = []
  const cards: PxRowCard[] = []
  let modeBtn: PxButton | undefined
  let townCamBtn: PxButton | undefined
  const toggles: PxToggle[] = []
  let keyModeBtn: PxButton | undefined
  let keyResetBtn: PxButton | undefined
  const keyRows: PxRowCard[] = []
  const keyBtns: PxButton[] = []

  let activeTab: 0 | 1 = 0
  let lastOpen = false
  let lastSig = ''

  function applyTabVisibility(): void {
    generalGroup?.setActive(activeTab === 0)
    keysGroup?.setActive(activeTab === 1)
  }

  return {
    setActiveTab(tab: 0 | 1): void {
      if (activeTab === tab) return
      activeTab = tab
      applyTabVisibility()
      lastSig = ''
    },

    init(
      pk: PixelKit,
      modalLayer: ClientUIBaseControl,
      bindCursor: SettingsCursorBinder,
      modalHover: HoverController | undefined,
      callbacks: SettingsViewCallbacks
    ): void {
      const lua = pk.lua
      root = pk.group(modalLayer, 'PxSettingsRoot')
      const rp = root.ctrl ?? modalLayer
      backdrop = pk.backdrop(rp, 'PxSettingsBackdrop')
      backdrop.setActive(true)
      outsideCloser = createModalOutsideCloser(
        lua,
        pk.ui,
        rp,
        pk.prefabs.btn,
        'PxSettingsModal',
        bindCursor,
        () => {
          callbacks.onClose()
        }
      )
      panel = pk.panel(rp, 'PxSettingsPanel', bindCursor, modalHover, () => {
        callbacks.onClose()
      })
      panel.setActive(true)

      for (let ti = 0; ti < 2; ti++) {
        const tabIdx: 0 | 1 = ti === 0 ? 0 : 1
        const tb = pk.tab(rp, `PxSettingsTab${ti}`, bindCursor, modalHover, () => {
          if (activeTab === tabIdx) return
          activeTab = tabIdx
          if (activeTab === 0) callbacks.onCancelRebind()
          applyTabVisibility()
          lastSig = ''
        })
        tb.layout(CARD_X + ti * (TAB_W + 8), TAB_Y, TAB_W, TAB_H)
        tb.setActive(true)
        tabs.push(tb)
      }

      // 常规设置页签
      generalGroup = pk.group(rp, 'PxSettingsGeneral')
      const gp = generalGroup.ctrl ?? rp
      const titles = [
        '操作模式',
        '显示消息通知',
        '音乐与音效',
        '怪物头顶血量',
        '村庄镜头模式',
        '减弱视差与震屏'
      ]
      for (let i = 0; i < titles.length; i++) {
        const card = pk.rowCard(gp, `PxSettingsCard${i}`)
        card.title.setText(titles[i])
        card.setActive(true)
        cards.push(card)
      }
      modeBtn = pk.button(gp, 'PxSettingsMode', bindCursor, modalHover, () => {
        callbacks.onToggleControlMode()
      })
      modeBtn.layout(CARD_X + CARD_W - 20 - MODE_BTN_W, CARD_Y0 + 15, MODE_BTN_W, MODE_BTN_H)
      modeBtn.setActive(true)
      townCamBtn = pk.button(gp, 'PxSettingsTownCam', bindCursor, modalHover, () => {
        callbacks.onToggleTownCameraMode()
      })
      townCamBtn.layout(
        CARD_X + CARD_W - 20 - MODE_BTN_W,
        CARD_Y0 + 4 * (CARD_H + CARD_GAP) + 15,
        MODE_BTN_W,
        MODE_BTN_H
      )
      townCamBtn.setActive(true)
      const toggleCallbacks = [
        () => {
          callbacks.onToggleChatNotice()
        },
        () => {
          callbacks.onToggleAudioMuted()
        },
        () => {
          callbacks.onToggleShowMonsterHp()
        },
        () => {
          callbacks.onToggleReduceMotion()
        }
      ]
      const toggleRowIndices = [1, 2, 3, 5]
      for (let i = 0; i < toggleRowIndices.length; i++) {
        const rowIdx = toggleRowIndices[i]
        const tg = pk.toggle(gp, `PxSettingsToggle${i}`, bindCursor, modalHover, toggleCallbacks[i])
        tg.layout(CARD_X + CARD_W - 20 - TOGGLE_W, CARD_Y0 + rowIdx * (CARD_H + CARD_GAP) + 17)
        tg.setActive(true)
        toggles.push(tg)
      }

      // 键位设置页签
      keysGroup = pk.group(rp, 'PxSettingsKeys')
      const kp = keysGroup.ctrl ?? rp
      keyModeBtn = pk.button(kp, 'PxSettingsKeyMode', bindCursor, modalHover, () => {
        callbacks.onToggleControlMode()
      })
      keyModeBtn.layout(CARD_X, KEY_HEADER_Y, KEY_COL_W, 36)
      keyModeBtn.setActive(true)
      keyResetBtn = pk.button(kp, 'PxSettingsKeyReset', bindCursor, modalHover, () => {
        callbacks.onResetKeybindings()
      })
      keyResetBtn.layout(CARD_X + CARD_W - 168, KEY_HEADER_Y, 168, 36)
      keyResetBtn.setActive(true)
      for (let i = 0; i < BINDABLE_ACTIONS.length; i++) {
        const meta = BINDABLE_ACTIONS[i]
        const row = pk.rowCard(kp, `PxSettingsKeyRow${i}`)
        row.title.setText(meta.label)
        row.title.setFontSize(PX_FONT.BODY)
        row.setActive(true)
        row.desc.setActive(false)
        keyRows.push(row)
        const btn = pk.button(kp, `PxSettingsKeyBtn${i}`, bindCursor, modalHover, () => {
          callbacks.onStartRebind(meta.id)
        })
        btn.setActive(true)
        keyBtns.push(btn)
      }

      footer = pk.footer(rp, 'PxSettingsFooter')
      footer.setActive(true)
      applyTabVisibility()
      root.setActive(false)
    },

    render(world: MapleWorld, isMobile: boolean, isController: boolean, isKb: boolean): void {
      const open = world.settingsPanelOpen
      outsideCloser?.sync(
        open && !world.dialog.open && world.rebindingAction === '',
        world.viewW,
        world.viewH,
        PANEL_X,
        PANEL_Y,
        PANEL_W,
        PANEL_H
      )
      if (open !== lastOpen) {
        lastOpen = open
        root?.setActive(open)
        if (!open) {
          lastSig = ''
          return
        }
      }
      if (!open) return

      const t = resolveUiTheme(world)
      const deviceTag = isMobile ? 'm' : isController ? 'c' : isKb ? 'k' : 'km'
      const audioOn = !world.audioMuted
      const activeBindings = world.keybindings[world.controlMode]
      const keyParts: string[] = []
      for (let i = 0; i < BINDABLE_ACTIONS.length; i++) {
        keyParts.push(activeBindings[BINDABLE_ACTIONS[i].id])
      }
      const sig = `${t.id}|${activeTab}|${deviceTag}|${world.showChatNotice ? 1 : 0}|${audioOn ? 1 : 0}|${world.showMonsterHp ? 1 : 0}|${world.townCameraMode}|${world.reduceMotion ? 1 : 0}|${world.rebindingAction}|${keyParts.join(',')}|${world.viewW}x${world.viewH}`
      if (sig === lastSig) return
      lastSig = sig

      backdrop?.set(world.viewW, world.viewH, t.backdrop)
      panel?.set(PANEL_X, PANEL_Y, PANEL_W, PANEL_H, t, '游戏设置', '', '✕ 关闭')
      const tabLabels = ['常规设置', '键位设置']
      for (let ti = 0; ti < tabs.length; ti++) {
        tabs[ti].style(t, ti === activeTab, tabLabels[ti], PX_FONT.BODY)
      }

      const toggleKeyName = getKeyLabel(activeBindings.toggleMode)
      if (activeTab === 0) {
        const combatSummary = formatCombatBindingSummary(activeBindings)
        const modeDesc = isMobile
          ? '自由拖拽调整虚拟摇杆与技能按钮的位置和大小'
          : isController
            ? '手柄模式自动匹配左摇杆与手柄按键'
            : `切换键鼠或全键盘操作（按 [${toggleKeyName}] 也可随时切换）`
        const descTexts = [
          modeDesc,
          '开启后保留左下角聊天区；关闭则由背景全铺',
          '控制全局背景音乐与战斗、界面交互音效',
          '显示小怪头顶血条（首领顶部血条不受影响）',
          '柔和跟随：小死区平滑追随 · 区域切屏：村内定点稳态切换',
          '开启后锁定远中景视差并关闭受击/命中震屏（防晕眩推荐）'
        ]
        for (let i = 0; i < cards.length; i++) {
          const cy = CARD_Y0 + i * (CARD_H + CARD_GAP)
          const card = cards[i]
          card.set(CARD_X, cy, CARD_W, CARD_H, t, false, true)
          const hasWideBtn = i === 0 || i === 4
          const textW = hasWideBtn ? CARD_W - MODE_BTN_W - 72 : CARD_W - TOGGLE_W - 72
          card.title.setRect(CARD_X + 32, cy + 4, textW, 28)
          card.title.setFontSize(PX_FONT.SUB)
          const fitted = fitWrappedText(
            descTexts[i],
            textW,
            30,
            PX_FONT.CAPTION,
            PX_FONT.CAPTION,
            8
          )
          card.desc.setRect(CARD_X + 32, cy + 32, textW, 30)
          card.desc.setText(fitted.text)
          card.desc.setFontSize(fitted.fontSize)
        }

        if (modeBtn) {
          if (isMobile) {
            modeBtn.style(t, 'primary', 'idle', '✦ 自定义触控布局', PX_FONT.BODY)
          } else if (isController) {
            modeBtn.style(t, 'secondary', 'disabled', '手柄模式 (自动)', PX_FONT.BODY)
          } else if (isKb) {
            modeBtn.style(t, 'primary', 'idle', `全键盘 (${combatSummary})`, PX_FONT.BODY)
          } else {
            modeBtn.style(t, 'primary', 'idle', `键鼠 (${combatSummary})`, PX_FONT.BODY)
          }
        }
        townCamBtn?.style(
          t,
          'primary',
          'idle',
          world.townCameraMode === 'room' ? '区域切屏' : '柔和跟随',
          PX_FONT.BODY
        )
        const states = [world.showChatNotice, audioOn, world.showMonsterHp, world.reduceMotion]
        for (let i = 0; i < toggles.length; i++) toggles[i].style(t, states[i], true)
      } else {
        const canRebind = !isMobile && !isController
        if (keyModeBtn) {
          if (isMobile) {
            keyModeBtn.style(t, 'primary', 'idle', '✦ 自定义触控布局 (点击进入)', PX_FONT.BODY)
          } else if (!canRebind) {
            keyModeBtn.style(t, 'secondary', 'disabled', '手柄模式 (自动)', PX_FONT.BODY)
          } else if (isKb) {
            keyModeBtn.style(t, 'primary', 'idle', '当前编辑：全键盘模式 (点击切换)', PX_FONT.BODY)
          } else {
            keyModeBtn.style(t, 'primary', 'idle', '当前编辑：键鼠模式 (点击切换)', PX_FONT.BODY)
          }
        }
        keyResetBtn?.style(t, 'danger', canRebind ? 'idle' : 'disabled', '↺ 恢复默认', PX_FONT.BODY)
        for (let i = 0; i < BINDABLE_ACTIONS.length; i++) {
          const actionId = BINDABLE_ACTIONS[i].id
          const col = i >= KEY_ROWS_COL0 ? 1 : 0
          const row = i >= KEY_ROWS_COL0 ? i - KEY_ROWS_COL0 : i
          const rx = CARD_X + col * (KEY_COL_W + KEY_COL_GAP)
          const ry = KEY_GRID_Y0 + row * (KEY_ROW_H + KEY_ROW_GAP)
          const card = keyRows[i]
          card.set(rx, ry, KEY_COL_W, KEY_ROW_H, t, false, false)
          card.title.setRect(rx + 14, ry, 180, KEY_ROW_H)
          const btn = keyBtns[i]
          const isWaiting = canRebind && world.rebindingAction === actionId
          btn.layout(rx + KEY_COL_W - 140, ry + 5, 132, KEY_ROW_H - 10)
          if (!canRebind) {
            btn.style(t, 'secondary', 'disabled', '自动', PX_FONT.BODY)
          } else if (isWaiting) {
            btn.style(t, 'gold', 'selected', '请按键...', PX_FONT.BODY)
          } else {
            btn.style(
              t,
              'secondary',
              'idle',
              `[${getKeyLabel(activeBindings[actionId])}]`,
              PX_FONT.BODY
            )
          }
        }
      }

      let hint: string
      if (activeTab === 1) {
        hint = isMobile
          ? '点击上方「自定义触控布局」可自由拖拽摇杆与技能按键位置和大小'
          : isController
            ? '当前设备使用原生摇杆/按键映射，PC 端可在此自定义快捷键'
            : world.rebindingAction !== ''
              ? '请按下目标按键（再点一次当前按键框取消，冲突按键自动互换）'
              : '点击右侧按键框即可改键   |   键鼠 / 全键盘两套方案独立配置'
      } else {
        hint = isMobile
          ? '点击选项即时生效   |   右上角 [✕ 关闭]'
          : isController
            ? '点击开关即时生效   |   [返回 / 交互] 关闭设置'
            : `点击右侧按钮/开关即时生效   |   [${toggleKeyName}] 切换操作模式   |   点击外部或 [✕] 关闭`
      }
      footer?.set(
        PANEL_X + 3 * PX_U,
        FOOTER_Y,
        PANEL_W - 6 * PX_U,
        FOOTER_H,
        t,
        hint,
        PX_FONT.CAPTION
      )
    }
  }
}
