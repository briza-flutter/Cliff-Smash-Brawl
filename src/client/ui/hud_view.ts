/**
 * 冒险岛风 2D RPG - 像素风分区 HUD、快捷技能栏、Boss 顶部血条与弹窗汇总视图
 */

import type {
  ClientGlobals,
  ClientUIBaseControl,
  ControlPrefabIndex,
  CursorEventData,
  CursorEventType
} from 'genshin-ts/runtime/lua'

import {
  formatSkillMultiplier,
  getHeroProto,
  getHeroSkillCatalog,
  HERO_HUD_ICON_IDS,
  isHeroId,
  MAX_HERO_LEVEL,
  SP_CONFIG,
  STAMINA_CONFIG,
  type HeroId,
  type HeroSkillCatalogEntry
} from '../characters/index'
import { CONFIG, getSafeInsets, SAFE_AREA_CONFIG, UI_REF_CONSTANTS } from '../config'
import { MAPS } from '../maps'
import type { Rgba } from '../maps/types'
import { type MapleWorld } from '../world'
import { buildHeroHudView } from '../world/hero_hook_ctx'
import { getAliveSameMapPeers, getExitVoteTallies } from '../world/multiplayer'
import { PVP_ARENA_MAP_ID, PVP_MATCH } from '../world/pvp_rules'
import {
  getSmashOrbDetailDesc,
  getSmashOrbLabel,
  getSmashOrbShortVerb,
  isArenaBattleMapId,
  SMASH_MATCH
} from '../world/smash/smash_rules'
import type { SmashFighterState, SmashOrbKind, SmashPanelAction } from '../world/smash/smash_types'
import {
  fitWrappedText,
  getActiveInteractTarget,
  measureTextDisplayUnits,
  truncateDisplayName
} from '../world/utils'
import { getWorldActionHint, type BindableActionId } from './keybindings'
import { createMobileControlsView } from './mobile_controls'
import type { MobileLayoutProfile } from './mobile_layout'
import { getHeroPxPortrait } from './pixel_icons'
import {
  createPixelKit,
  estimateTextWidth,
  PX_U,
  type PixelKit,
  type PxBar,
  type PxButton,
  type PxFrame,
  type PxGroup,
  type PxImage,
  type PxItemSlot,
  type PxRect,
  type PxTag,
  type PxText
} from './pixel_kit'
import { createCharPanelView } from './char_panel_view'
import { createHeroPanelView } from './hero_panel_view'
import { createPvpView } from './pvp_view'
import { createSettingsView } from './settings_view'
import { createSmashView } from './smash_view'
import { createToastDialogView } from './toast_dialog'
import {
  setBoxRect,
  type ClickableControl,
  type HoverController,
  type IconHandle,
  type UiKit
} from './ui_kit'
import {
  PX_FONT,
  PX_TEXT_SHADOW,
  PX_WHITE,
  resolveUiTheme,
  STATUS_COLOR,
  themeTextOutline,
  type UiTheme
} from './ui_theme'

const MP_ROW_W = 226
const MAX_PLAYER_STATUS_TILES = 12

const HOTBAR_RIGHT_X = 1247
const HOTBAR_TOP_Y = 576

interface HotbarCircleSpec {
  readonly id: HotbarHoverSlot
  readonly cx: number
  readonly cy: number
  readonly size: number
  readonly iconSize: number
}

const HOTBAR_CIRCLE_SPECS: readonly HotbarCircleSpec[] = [
  { id: 'skill', cx: 1094, cy: 634, size: 64, iconSize: 44 },
  { id: 'ult', cx: 1196, cy: 622, size: 88, iconSize: 62 },
  { id: 'item', cx: 1014, cy: 634, size: 54, iconSize: 36 }
]

const KEYCAP_WHITE_BG: Rgba = [248, 250, 252, 236]
const KEYCAP_WHITE_MUTED: Rgba = [212, 216, 224, 165]
const KEYCAP_RIM: Rgba = [24, 28, 36, 110]
const KEYCAP_TXT_DARK: Rgba = [30, 34, 44, 255]
const KEYCAP_TXT_MUTED: Rgba = [64, 70, 82, 210]

// 高亮度前景文字色（用于深色 HUD 胶囊、血条、拾取/队伍暗底行，在城镇浅色主题下亦保持亮字描边）
const BRIGHT_CYAN: Rgba = [168, 236, 255, 255]
const BRIGHT_MINT: Rgba = [156, 248, 204, 255]
const BRIGHT_RED: Rgba = [255, 168, 172, 255]
const BRIGHT_GOLD: Rgba = [255, 224, 110, 255]
const BRIGHT_SILVER: Rgba = [214, 224, 240, 255]
const KEYCAP_DARK: Rgba = [52, 32, 18, 255]
const BAR_TRACK_DARK: Rgba = [18, 24, 38, 255]

// 进度条配色
const HP_HIGH_FILL: Rgba = [214, 52, 60, 255]
const HP_HIGH_HI: Rgba = [255, 128, 132, 255]
const HP_LOW_FILL: Rgba = [242, 106, 40, 255]
const HP_LOW_HI: Rgba = [255, 178, 110, 255]
const SP_CHARGE_FILL: Rgba = [52, 198, 170, 255]
const SP_CHARGE_HI: Rgba = [150, 244, 226, 255]
const SP_READY_FILL: Rgba = [232, 176, 44, 255]
const SP_READY_HI: Rgba = [255, 234, 136, 255]
const EXP_FILL: Rgba = [120, 152, 246, 255]
const EXP_HI: Rgba = [196, 214, 255, 255]

// 体力条配色
const PVP_DODGE_FILL: Rgba = [232, 188, 56, 255]
const PVP_DODGE_HI: Rgba = [255, 238, 156, 255]
const PVP_WARN_FILL: Rgba = [240, 128, 42, 255]
const PVP_WARN_HI: Rgba = [255, 196, 134, 255]

// 技能槽 / 状态图标暗底
const SLOT_ACTIVE_BG: Rgba = [36, 68, 108, 245]
const SLOT_CHAIN_BG: Rgba = [86, 46, 22, 245]
const SLOT_READY_BG: Rgba = [48, 34, 82, 245]
const SLOT_MUTED_BG: Rgba = [22, 26, 38, 220]
const STATUS_TILE_BG: Record<'gold' | 'cyan' | 'emerald' | 'red' | 'silver', Rgba> = {
  gold: [48, 28, 14, 236],
  cyan: [14, 34, 52, 236],
  emerald: [12, 42, 32, 236],
  red: [52, 16, 24, 238],
  silver: [24, 30, 42, 232]
}
const STATUS_TILE_RIM: Record<'gold' | 'cyan' | 'emerald' | 'red' | 'silver', Rgba> = {
  gold: [232, 188, 68, 255],
  cyan: [72, 170, 236, 255],
  emerald: [70, 170, 70, 255],
  red: [200, 60, 52, 255],
  silver: [148, 160, 182, 255]
}

function formatMpRowMapLabel(mapId: string): string {
  const shortLabel = MAPS[mapId]?.shortLabel
  if (shortLabel !== undefined) return shortLabel
  return truncateDisplayName(MAPS[mapId]?.name ?? mapId, 10)
}

/** 底部技能按钮、角色头像与出征弹窗的点击回调集合 */
export interface HudActionCallbacks {
  /** 点击左上角角色信息图标或弹窗关闭按钮 */
  onToggleCharPanel(this: void): void
  /** 点击左上角「设置」按钮开关游戏设置弹窗 */
  onToggleSettingsPanel(this: void): void
  /** 点击关闭「游戏设置」弹窗 */
  onCloseSettingsPanel(this: void): void
  /** 设置弹窗中切换操作模式（键鼠 / 全键盘；移动端进入触控布局编辑） */
  onToggleControlMode(this: void): void
  /** 关闭移动端触控布局自由拖拽编辑模式 */
  onCloseMobileLayoutEdit(this: void): void
  /** 保存当前英雄的移动端触控布局 */
  onSaveMobileLayout(this: void, layout: MobileLayoutProfile): void
  /** 移动端布局编辑反馈提示 */
  onMobileLayoutToast(this: void, text: string): void
  /** 按下普攻按钮 */
  onAttackDown(this: void): void
  /** 按下元素战技 E（支持长按蓄力） */
  onSkillDown(this: void): void
  /** 松开元素战技 E */
  onSkillUp(this: void): void
  /** 按下闪避按钮（消耗体力） */
  onDodgeDown(this: void): void
  /** 点击元素爆发 Q */
  onUltDown(this: void): void
  /** 点击道具 / 交互槽 */
  onUseItemDown?(this: void): void
  /** 移动端虚拟摇杆：同步左移/右移/下穿三向按住状态 */
  onTouchMoveState(this: void, left: boolean, right: boolean, down: boolean): void
  /** 移动端虚拟按键：跳跃按下 */
  onTouchJumpDown(this: void): void
  /** 点击左上角「退出关卡」按钮 */
  onRequestExitStage(this: void): void
  /** 点击联机结算退出投票「同意/拒绝」按钮 */
  onCastExitVote(this: void, agree: boolean): void
  /** 点击左上角「提醒开聊」按钮，一键通知联机队友开启消息通知 */
  onNudgeChatNotice(this: void): void
  /** 点击右上角「显示消息通知」开关 */
  onToggleChatNotice(this: void): void
  /** 点击右上角「音乐与音效」静音开关 */
  onToggleAudioMuted(this: void): void
  /** 点击设置内「怪物头顶血量」开关 */
  onToggleShowMonsterHp(this: void): void
  /** 点击设置内「村庄镜头模式」切换按钮 */
  onToggleTownCameraMode(this: void): void
  /** 点击设置内「减弱视差与震屏」开关 */
  onToggleReduceMotion(this: void): void
  /** 点击设置内某个动作按键框进入/取消改键捕获 */
  onStartRebind(this: void, action: BindableActionId): void
  /** 取消设置内正在进行的改键捕获 */
  onCancelRebind(this: void): void
  /** 恢复当前操作模式的默认快捷键 */
  onResetKeybindings(this: void): void
  /** 悬停/高亮公共弹窗按钮 */
  onSelectDialogOption(this: void, idx: number): void
  /** 点击公共弹窗按钮（0~3） */
  onConfirmDialogOption(this: void, idx: number): void
  /** 点击关闭公共弹窗 */
  onCloseDialog(this: void): void
  /** 观战时切换到上一位/下一位同图存活队友 */
  onCycleSpectate(this: void, delta: number): void
  /** 观战时打开阵亡复活/返回弹窗 */
  onOpenSpectateMenu(this: void): void
  /** 奇趣游艺大厅 / 悬崖大乱斗面板按钮 */
  onSmashAction(this: void, action: SmashPanelAction): void
  /** 单人 PVP 训练场面板按钮 */
  onPvpAction?(this: void, action: import('../world/types').PvpPanelAction): void
  /** 备战教官切角弹窗：点击选中某个角色下标 */
  onSelectHeroByIndex?(this: void, idx: number): void
  /** 备战教官切角弹窗：确认切换当前选中角色 */
  onConfirmHeroSelect?(this: void): void
  /** 备战教官切角弹窗：关闭弹窗 */
  onCloseHeroPanel?(this: void): void
}

/** 光标/点击事件绑定器类型（由 clientControlScript 回调注入，透传 CursorEventData） */
export type CursorBinder = (
  this: void,
  control: ClickableControl,
  event: CursorEventType,
  callback: (this: void, evt: CursorEventData) => void
) => void

/** 分区锚定的 HUD 根容器集合（由 maple_main 按实时视口四边与居中动态对齐） */
export interface HudRootLayers {
  readonly topLeft: ClientUIBaseControl
  readonly topCenter: ClientUIBaseControl
  readonly topRight: ClientUIBaseControl
  readonly bottomLeft: ClientUIBaseControl
  readonly bottomCenter: ClientUIBaseControl
  readonly bottomRight: ClientUIBaseControl
  readonly modal: ClientUIBaseControl
}

/** 战斗 HUD 与各大弹窗 UI 视图接口 */
export interface HudView {
  init(
    this: void,
    lua: ClientGlobals,
    ui: UiKit,
    layers: HudRootLayers,
    boxPrefabId: ControlPrefabIndex | undefined,
    btnPrefabId: ControlPrefabIndex | undefined,
    bindCursor: CursorBinder,
    actions: HudActionCallbacks,
    imagePrefabId?: ControlPrefabIndex
  ): void
  render(this: void, world: MapleWorld): void
  isPointerOverHud(this: void): boolean
}

type HotbarHoverSlot = 'skill' | 'ult' | 'item'
type StatusToneKey = 'gold' | 'cyan' | 'emerald' | 'red' | 'silver'

interface PartyRowHandle {
  readonly group: PxGroup
  readonly outer: PxRect
  readonly fill: PxRect
  readonly text: PxText
  readonly hpBar: PxBar
  lastSig: string
}

interface StatusTileHandle {
  readonly group: PxGroup
  readonly outer: PxRect
  readonly rim: PxRect
  readonly fill: PxRect
  readonly icon: PxImage
  readonly label: PxText
  click?: ClickableControl
  lastClickOn: boolean
  lastSig: string
}

interface HotbarSlotHandle {
  readonly spec: HotbarCircleSpec
  glow?: IconHandle
  disc?: IconHandle
  ring?: IconHandle
  chargeRing?: IconHandle
  icon?: IconHandle
  readonly keyOut: PxRect
  readonly keyFill: PxRect
  readonly keyText: PxText
  readonly cdText: PxText
  click?: ClickableControl
  lastVisible: boolean
  lastSig: string
  lastChargeRatio: number
  lastClickOn: boolean
}

export function createHudView(): HudView {
  let pixelKit: PixelKit | undefined
  let curModalOpen = false
  let curAllowStatusHover = false

  // ---- 左上角 ----
  const topLeftUi: {
    avatar?: PxItemSlot
    avatarClick?: ClickableControl
    avatarClickOn?: boolean
    avatarSig: string
    charBtn?: PxButton
    charBtnSig: string
    exitBtn?: PxButton
    settingsBtn?: PxButton
    topBtnsSig: string
    mpBadge?: PxTag
    mpBadgeSig: string
    chatNudgeBtn?: PxButton
    chatNudgeOn: boolean
    chatNudgeSig: string
    partyRows: PartyRowHandle[]
  } = {
    avatarSig: '',
    charBtnSig: '',
    topBtnsSig: '',
    mpBadgeSig: '',
    chatNudgeOn: false,
    chatNudgeSig: '',
    partyRows: []
  }

  // ---- 右上角 ----
  const topRightUi: {
    mapFrame?: PxFrame
    mapTickL?: PxRect
    mapTickR?: PxRect
    mapText?: PxText
    mapSig: string
    chatDockCoverClick?: ClickableControl
    coverActiveOn: boolean
    lastCoverDockKey: string
  } = {
    mapSig: '',
    coverActiveOn: true,
    lastCoverDockKey: ''
  }

  // ---- 联机结算退出投票 ----
  const exitVoteUi: {
    group?: PxGroup
    frame?: PxFrame
    title?: PxText
    timer?: PxText
    sub?: PxText
    slotOuters: PxRect[]
    slotFills: PxRect[]
    yesBtn?: PxButton
    noBtn?: PxButton
    statusTag?: PxTag
    visible: boolean
    lastSig: string
  } = {
    slotOuters: [],
    slotFills: [],
    visible: false,
    lastSig: ''
  }

  // ---- 屏幕中下 HP + 体力 + 状态图标 + 观战 ----
  const bottomUi: {
    frame?: PxFrame
    hpBar?: PxBar
    hpText?: PxText
    barsSig: string
    pvpGroup?: PxGroup
    pvpBar?: PxBar
    pvpTicks: PxRect[]
    pvpVisible: boolean
    pvpSig: string
    statusTiles: StatusTileHandle[]
    hoveredStatusIdx: number
    statusPopupGroup?: PxGroup
    statusPopupFrame?: PxFrame
    statusPopupTitle?: PxText
    statusPopupMeta?: PxText
    statusPopupDesc?: PxText
    statusPopupVisible: boolean
    statusPopupSig: string
    spectateGroup?: PxGroup
    spectateFrame?: PxFrame
    spectateInfo?: PxText
    spectatePrevBtn?: PxButton
    spectateNextBtn?: PxButton
    spectateMenuBtn?: PxButton
    spectateVisible: boolean
    spectateSig: string
    calloutGroup?: PxGroup
    calloutOuter?: PxRect
    calloutFill?: PxRect
    calloutAccent?: PxRect
    calloutTitle?: PxText
    calloutSub?: PxText
    calloutVisible: boolean
    calloutSig: string
  } = {
    barsSig: '',
    pvpTicks: [],
    pvpVisible: false,
    pvpSig: '',
    statusTiles: [],
    hoveredStatusIdx: -1,
    statusPopupVisible: false,
    statusPopupSig: '',
    spectateVisible: false,
    spectateSig: '',
    calloutVisible: false,
    calloutSig: ''
  }

  // ---- 屏幕中下 交互提示框（PC 按 F / 移动端点击） ----
  const interactUi: {
    group?: PxGroup
    frame?: PxFrame
    badgeOuter?: PxRect
    badgeFill?: PxRect
    badgeText?: PxText
    labelText?: PxText
    click?: ClickableControl
    visible: boolean
    lastClickOn: boolean
    lastSig: string
  } = {
    visible: false,
    lastClickOn: false,
    lastSig: ''
  }

  // ---- 右下角 PC 原神风圆形技能栏 + 悬停详情 ----
  const hotbarUi: {
    group?: PxGroup
    visible: boolean
    slots: HotbarSlotHandle[]
    hoveredSlot: HotbarHoverSlot | ''
    popupGroup?: PxGroup
    popupFrame?: PxFrame
    popupTitle?: PxText
    popupMeta?: PxText
    popupDesc?: PxText
    popupVisible: boolean
    popupSig: string
    cDiscReady?: ReturnType<ClientGlobals['Color']>
    cDiscHighlight?: ReturnType<ClientGlobals['Color']>
    cDiscMuted?: ReturnType<ClientGlobals['Color']>
    cRingReady?: ReturnType<ClientGlobals['Color']>
    cRingMuted?: ReturnType<ClientGlobals['Color']>
    cRingHighlight?: ReturnType<ClientGlobals['Color']>
    cRingActive?: ReturnType<ClientGlobals['Color']>
    cChargeRing?: ReturnType<ClientGlobals['Color']>
    cIconReady?: ReturnType<ClientGlobals['Color']>
    cIconMuted?: ReturnType<ClientGlobals['Color']>
    cIconActive?: ReturnType<ClientGlobals['Color']>
    cGlowGold?: ReturnType<ClientGlobals['Color']>
    cGlowCyan?: ReturnType<ClientGlobals['Color']>
  } = {
    visible: true,
    slots: [],
    hoveredSlot: '',
    popupVisible: false,
    popupSig: ''
  }

  // ---- 子视图 ----
  const mobileControls = createMobileControlsView()
  const charPanelView = createCharPanelView()
  const heroPanelView = createHeroPanelView()
  const settingsView = createSettingsView()
  const smashView = createSmashView()
  const pvpView = createPvpView()
  const toastDialog = createToastDialogView()

  let topLeftHover: HoverController | undefined
  let topCenterHover: HoverController | undefined
  let topRightHover: HoverController | undefined
  let bottomCenterHover: HoverController | undefined
  let modalHover: HoverController | undefined

  return {
    init(
      lua: ClientGlobals,
      ui: UiKit,
      layers: HudRootLayers,
      boxPrefabId: ControlPrefabIndex | undefined,
      btnPrefabId: ControlPrefabIndex | undefined,
      bindCursor: CursorBinder,
      actions: HudActionCallbacks,
      imagePrefabId?: ControlPrefabIndex
    ): void {
      const prefabs: {
        box?: ControlPrefabIndex
        image?: ControlPrefabIndex
        btn?: ControlPrefabIndex
      } = {}
      if (boxPrefabId !== undefined) prefabs.box = boxPrefabId
      if (imagePrefabId !== undefined) prefabs.image = imagePrefabId
      if (btnPrefabId !== undefined) prefabs.btn = btnPrefabId
      const pk = createPixelKit(lua, ui, prefabs)
      pixelKit = pk

      topLeftHover = ui.createHoverController(layers.topLeft, boxPrefabId, bindCursor, 'HudTopLeft')
      topCenterHover = ui.createHoverController(
        layers.topCenter,
        boxPrefabId,
        bindCursor,
        'HudTopCenter'
      )
      topRightHover = ui.createHoverController(
        layers.topRight,
        boxPrefabId,
        bindCursor,
        'HudTopRight'
      )
      bottomCenterHover = ui.createHoverController(
        layers.bottomCenter,
        boxPrefabId,
        bindCursor,
        'HudBottomCenter'
      )
      modalHover = ui.createHoverController(layers.modal, boxPrefabId, bindCursor, 'HudModal')

      // ---- 1. 左上角：像素头像 + 角色入口 + 退出/设置 + 联机徽章 + 4人小队 ----
      const tl = layers.topLeft
      topLeftUi.avatar = pk.slot(tl, 'PxHudAvatar')
      topLeftUi.avatar.setActive(true)
      topLeftUi.charBtn = pk.button(tl, 'PxHudCharBtn', bindCursor, topLeftHover, () => {
        if (!curModalOpen) actions.onToggleCharPanel()
      })
      topLeftUi.charBtn.layout(10, 82, 76, 26)
      topLeftUi.charBtn.setActive(true)

      const avatarClick = ui.findOrSpawnClickable(
        tl,
        btnPrefabId,
        'PxHudAvatarClick',
        14,
        12,
        68,
        68
      )
      if (avatarClick !== undefined) {
        topLeftUi.avatarClick = avatarClick
        bindCursor(avatarClick, lua.Enum.CursorEventType.CursorClick, () => {
          if (!curModalOpen) actions.onToggleCharPanel()
        })
        topLeftHover.attach(avatarClick, topLeftUi.charBtn.group, [255, 224, 96])
      }

      topLeftUi.exitBtn = pk.button(tl, 'PxHudExitBtn', bindCursor, topLeftHover, () => {
        if (!curModalOpen) actions.onRequestExitStage()
      })
      topLeftUi.exitBtn.layout(96, 12, 92, 34)
      topLeftUi.exitBtn.setActive(true)

      topLeftUi.settingsBtn = pk.button(tl, 'PxHudSettingsBtn', bindCursor, topLeftHover, () => {
        if (!curModalOpen) actions.onToggleSettingsPanel()
      })
      topLeftUi.settingsBtn.layout(196, 12, 76, 34)
      topLeftUi.settingsBtn.setActive(true)

      topLeftUi.mpBadge = pk.tag(tl, 'PxHudMpBadge')
      topLeftUi.mpBadge.setActive(true)

      topLeftUi.chatNudgeBtn = pk.button(tl, 'PxHudChatNudge', bindCursor, topLeftHover, () => {
        if (!curModalOpen) actions.onNudgeChatNotice()
      })
      topLeftUi.chatNudgeBtn.layout(196, 50, 88, 28)
      topLeftUi.chatNudgeBtn.setActive(false)

      for (let pi = 0; pi < 4; pi++) {
        const g = pk.group(tl, `PxMpRow_${pi}`)
        const gp = g.ctrl ?? tl
        const outer = pk.rect(gp, `PxMpRowO_${pi}`)
        const fill = pk.rect(gp, `PxMpRowF_${pi}`)
        const text = pk.text(gp, `PxMpRowT_${pi}`, PX_FONT.BADGE, 'left', 'middle')
        const hpBar = pk.bar(gp, `PxMpRowHp_${pi}`)
        outer.setActive(true)
        fill.setActive(true)
        text.setActive(true)
        hpBar.setActive(true)
        g.setActive(false)
        topLeftUi.partyRows.push({ group: g, outer, fill, text, hpBar, lastSig: '' })
      }

      // 左上角固定核心博弈战斗播报标签（单条顶替，紧贴角色信息/队伍栏下方）
      const coG = pk.group(tl, 'PxCombatCalloutRoot')
      const cop = coG.ctrl ?? tl
      bottomUi.calloutGroup = coG
      bottomUi.calloutOuter = pk.rect(cop, 'PxCalloutOuter')
      bottomUi.calloutFill = pk.rect(cop, 'PxCalloutFill')
      bottomUi.calloutAccent = pk.rect(cop, 'PxCalloutAccent')
      bottomUi.calloutTitle = pk.text(cop, 'PxCalloutTitle', PX_FONT.SUB, 'left', 'middle')
      bottomUi.calloutSub = pk.text(cop, 'PxCalloutSub', PX_FONT.BADGE, 'right', 'middle')
      bottomUi.calloutOuter.setActive(true)
      bottomUi.calloutFill.setActive(true)
      bottomUi.calloutAccent.setActive(true)
      bottomUi.calloutTitle.setActive(true)
      bottomUi.calloutSub.setActive(true)
      coG.setActive(false)

      // ---- 2. 右上角：区域横幅、退出投票 ----
      const tr = layers.topRight
      topRightUi.mapFrame = pk.frame(tr, 'PxMapBannerFrame')
      topRightUi.mapTickL = pk.rect(tr, 'PxMapTickL')
      topRightUi.mapTickR = pk.rect(tr, 'PxMapTickR')
      topRightUi.mapText = pk.text(tr, 'PxMapText', PX_FONT.SUB, 'center', 'middle')
      topRightUi.mapFrame.setActive(true)
      topRightUi.mapTickL.setActive(true)
      topRightUi.mapTickR.setActive(true)
      topRightUi.mapText.setActive(true)

      // 联机结算退出投票面板
      const evG = pk.group(tr, 'PxExitVoteRoot')
      const ep = evG.ctrl ?? tr
      exitVoteUi.group = evG
      exitVoteUi.frame = pk.frame(ep, 'PxExitVoteFrame')
      exitVoteUi.title = pk.text(ep, 'PxExitVoteTitle', PX_FONT.CAPTION, 'left', 'middle')
      exitVoteUi.timer = pk.text(ep, 'PxExitVoteTimer', PX_FONT.CAPTION, 'right', 'middle')
      exitVoteUi.sub = pk.text(ep, 'PxExitVoteSub', PX_FONT.BADGE, 'left', 'middle')
      exitVoteUi.frame.setActive(true)
      exitVoteUi.title.setActive(true)
      exitVoteUi.timer.setActive(true)
      exitVoteUi.sub.setActive(true)
      for (let vi = 0; vi < 4; vi++) {
        const so = pk.rect(ep, `PxExitVoteSO_${vi}`)
        const sf = pk.rect(ep, `PxExitVoteSF_${vi}`)
        so.setActive(true)
        sf.setActive(true)
        exitVoteUi.slotOuters.push(so)
        exitVoteUi.slotFills.push(sf)
      }
      exitVoteUi.yesBtn = pk.button(ep, 'PxExitVoteYes', bindCursor, topRightHover, () => {
        if (!curModalOpen) actions.onCastExitVote(true)
      })
      exitVoteUi.yesBtn.layout(998, 250, 108, 36)
      exitVoteUi.noBtn = pk.button(ep, 'PxExitVoteNo', bindCursor, topRightHover, () => {
        if (!curModalOpen) actions.onCastExitVote(false)
      })
      exitVoteUi.noBtn.layout(1114, 250, 108, 36)
      exitVoteUi.statusTag = pk.tag(ep, 'PxExitVoteStatus')
      evG.setActive(false)

      const chatDockCoverClick = ui.findOrSpawnClickable(
        layers.bottomLeft,
        btnPrefabId,
        'ChatDockCoverClick',
        0,
        CONFIG.SCREEN.HEIGHT - SAFE_AREA_CONFIG.CHAT_DOCK_PC.HEIGHT,
        SAFE_AREA_CONFIG.CHAT_DOCK_PC.WIDTH,
        SAFE_AREA_CONFIG.CHAT_DOCK_PC.HEIGHT
      )
      if (chatDockCoverClick !== undefined) {
        topRightUi.chatDockCoverClick = chatDockCoverClick
        chatDockCoverClick.SetActive(true)
      }

      // ---- 4. 屏幕中下：HP + 体力条 + 状态图标 + 观战控制条 ----
      const bc = layers.bottomCenter
      bottomUi.frame = pk.frame(bc, 'PxBottomHudFrame')
      bottomUi.hpBar = pk.bar(bc, 'PxHpBar')
      bottomUi.hpText = pk.text(bc, 'PxHpText', PX_FONT.BADGE, 'center', 'middle')
      bottomUi.frame.setActive(true)
      bottomUi.hpBar.setActive(true)
      bottomUi.hpText.setActive(true)

      const pvpG = pk.group(bc, 'PxPvpStaminaRoot')
      const pp = pvpG.ctrl ?? bc
      bottomUi.pvpGroup = pvpG
      bottomUi.pvpBar = pk.bar(pp, 'PxPvpStaminaBar')
      bottomUi.pvpBar.setActive(true)
      const tickRatios = [0.35, 0.7]
      for (let ti = 0; ti < tickRatios.length; ti++) {
        const tk = pk.rect(pp, `PxPvpTick_${ti}`)
        tk.set(456 + Math.round(368 * tickRatios[ti]), 693, PX_U, 6, BAR_TRACK_DARK)
        tk.setActive(true)
        bottomUi.pvpTicks.push(tk)
      }
      pvpG.setActive(false)

      for (let si = 0; si < MAX_PLAYER_STATUS_TILES; si++) {
        const slotIdx = si
        const sg = pk.group(bc, `PxStatusTile_${si}`)
        const sp = sg.ctrl ?? bc
        const outer = pk.rect(sp, `PxStatusO_${si}`)
        const rim = pk.rect(sp, `PxStatusR_${si}`)
        const fill = pk.rect(sp, `PxStatusF_${si}`)
        const icon = pk.image(sp, `PxStatusIc_${si}`)
        const label = pk.text(sp, `PxStatusLb_${si}`, PX_FONT.BADGE, 'center', 'middle')
        const click = ui.findOrSpawnClickable(
          sp,
          btnPrefabId,
          `PxStatusClick_${si}`,
          442 + si * 42,
          611,
          40,
          38
        )
        if (click !== undefined) {
          bindCursor(click, lua.Enum.CursorEventType.CursorEnter, () => {
            bottomUi.hoveredStatusIdx = slotIdx
          })
          bindCursor(click, lua.Enum.CursorEventType.CursorExit, () => {
            if (bottomUi.hoveredStatusIdx === slotIdx) bottomUi.hoveredStatusIdx = -1
          })
          bindCursor(click, lua.Enum.CursorEventType.CursorDown, () => {
            bottomUi.hoveredStatusIdx = bottomUi.hoveredStatusIdx === slotIdx ? -1 : slotIdx
          })
          click.SetActive(false)
        }
        outer.setActive(true)
        rim.setActive(true)
        fill.setActive(true)
        icon.setActive(true)
        label.setActive(true)
        sg.setActive(false)
        const tileHandle: StatusTileHandle = {
          group: sg,
          outer,
          rim,
          fill,
          icon,
          label,
          lastClickOn: false,
          lastSig: ''
        }
        if (click !== undefined) tileHandle.click = click
        bottomUi.statusTiles.push(tileHandle)
      }

      const stPopG = pk.group(bc, 'PxStatusPopupRoot')
      const stPopP = stPopG.ctrl ?? bc
      bottomUi.statusPopupGroup = stPopG
      bottomUi.statusPopupFrame = pk.frame(stPopP, 'PxStatusPopupFrame')
      bottomUi.statusPopupTitle = pk.text(
        stPopP,
        'PxStatusPopupTitle',
        PX_FONT.SUB,
        'left',
        'middle'
      )
      bottomUi.statusPopupMeta = pk.text(stPopP, 'PxStatusPopupMeta', PX_FONT.BADGE, 'left', 'top')
      bottomUi.statusPopupDesc = pk.text(stPopP, 'PxStatusPopupDesc', PX_FONT.BADGE, 'left', 'top')
      bottomUi.statusPopupFrame.setActive(true)
      bottomUi.statusPopupTitle.setActive(true)
      bottomUi.statusPopupMeta.setActive(true)
      bottomUi.statusPopupDesc.setActive(true)
      stPopG.setActive(false)

      const spG = pk.group(bc, 'PxSpectateRoot')
      const sgp = spG.ctrl ?? bc
      bottomUi.spectateGroup = spG
      bottomUi.spectateFrame = pk.frame(sgp, 'PxSpectateFrame')
      bottomUi.spectateInfo = pk.text(sgp, 'PxSpectateInfo', PX_FONT.CAPTION, 'left', 'middle')
      bottomUi.spectatePrevBtn = pk.button(
        sgp,
        'PxSpectatePrev',
        bindCursor,
        bottomCenterHover,
        () => {
          actions.onCycleSpectate(-1)
        }
      )
      bottomUi.spectateNextBtn = pk.button(
        sgp,
        'PxSpectateNext',
        bindCursor,
        bottomCenterHover,
        () => {
          actions.onCycleSpectate(1)
        }
      )
      bottomUi.spectateMenuBtn = pk.button(
        sgp,
        'PxSpectateMenu',
        bindCursor,
        bottomCenterHover,
        () => {
          actions.onOpenSpectateMenu()
        }
      )
      bottomUi.spectateFrame.setActive(true)
      bottomUi.spectateInfo.setActive(true)
      bottomUi.spectatePrevBtn.layout(650, 583, 74, 36)
      bottomUi.spectateNextBtn.layout(730, 583, 74, 36)
      bottomUi.spectateMenuBtn.layout(810, 583, 114, 36)
      spG.setActive(false)

      const ipG = pk.group(bc, 'PxInteractPromptRoot')
      const ipp = ipG.ctrl ?? bc
      interactUi.group = ipG
      interactUi.frame = pk.frame(ipp, 'PxInteractPromptFrame')
      interactUi.badgeOuter = pk.rect(ipp, 'PxInteractBadgeO')
      interactUi.badgeFill = pk.rect(ipp, 'PxInteractBadgeF')
      interactUi.badgeText = pk.text(ipp, 'PxInteractBadgeT', PX_FONT.CAPTION, 'center', 'middle')
      interactUi.labelText = pk.text(ipp, 'PxInteractLabelT', PX_FONT.SUB, 'left', 'middle')
      interactUi.frame.setActive(true)
      interactUi.badgeOuter.setActive(true)
      interactUi.badgeFill.setActive(true)
      interactUi.badgeText.setActive(true)
      interactUi.labelText.setActive(true)
      const ipClick = ui.findOrSpawnClickable(
        bc,
        btnPrefabId,
        'PxInteractPromptClick',
        520,
        556,
        240,
        44
      )
      if (ipClick !== undefined) {
        interactUi.click = ipClick
        bindCursor(ipClick, lua.Enum.CursorEventType.CursorClick, () => {
          if (!curModalOpen) actions.onUseItemDown?.()
        })
        if (ipG.ctrl) bottomCenterHover?.attach(ipClick, ipG.ctrl, [255, 224, 96])
        ipClick.SetActive(false)
      }
      ipG.setActive(false)

      // ---- 5. 右下角 PC 原神风圆形技能栏 [E][Q] (+ 乱斗道具) + 悬停详情 ----
      const br = layers.bottomRight
      const hbG = pk.group(br, 'PxHotbarRoot')
      const hbp = hbG.ctrl ?? br
      hotbarUi.group = hbG
      hotbarUi.cDiscReady = lua.Color(24, 28, 38, 108)
      hotbarUi.cDiscHighlight = lua.Color(102, 74, 22, 168)
      hotbarUi.cDiscMuted = lua.Color(18, 22, 30, 82)
      hotbarUi.cRingReady = lua.Color(240, 244, 255, 42)
      hotbarUi.cRingMuted = lua.Color(190, 198, 214, 24)
      hotbarUi.cRingHighlight = lua.Color(255, 228, 108, 225)
      hotbarUi.cRingActive = lua.Color(148, 236, 255, 165)
      hotbarUi.cChargeRing = lua.Color(245, 248, 255, 140)
      hotbarUi.cIconReady = lua.Color(255, 255, 255, 245)
      hotbarUi.cIconMuted = lua.Color(215, 220, 230, 115)
      hotbarUi.cIconActive = lua.Color(180, 242, 255, 250)
      hotbarUi.cGlowGold = lua.Color(255, 214, 68, 178)
      hotbarUi.cGlowCyan = lua.Color(140, 230, 255, 130)

      for (let hi = 0; hi < HOTBAR_CIRCLE_SPECS.length; hi++) {
        const spec = HOTBAR_CIRCLE_SPECS[hi]
        const hoverId = spec.id
        const sx = spec.cx - spec.size * 0.5
        const sy = spec.cy - spec.size * 0.5

        const glow = ui.createSpriteIcon(
          hbp,
          imagePrefabId,
          boxPrefabId,
          `PxHbGlow_${hi}`,
          UI_REF_CONSTANTS.GLOW_SOFT_ID,
          hotbarUi.cGlowGold,
          ''
        )
        if (glow) {
          const glowScale = hoverId === 'ult' ? 1.44 : 1.28
          glow.SetCenterPose(spec.cx, spec.cy, spec.size * glowScale, spec.size * glowScale, 0, 1)
          glow.SetActive(false)
        }

        const disc = ui.createSpriteIcon(
          hbp,
          imagePrefabId,
          boxPrefabId,
          `PxHbDisc_${hi}`,
          UI_REF_CONSTANTS.PURE_CIRCLE_DISC_ID,
          hotbarUi.cDiscReady,
          ''
        )
        if (disc) {
          disc.SetCenterPose(spec.cx, spec.cy, spec.size, spec.size, 0, 1)
          disc.SetActive(hoverId !== 'item')
        }

        const ring = ui.createSpriteIcon(
          hbp,
          imagePrefabId,
          boxPrefabId,
          `PxHbRing_${hi}`,
          UI_REF_CONSTANTS.THIN_RING_ID,
          hotbarUi.cRingReady,
          ''
        )
        if (ring) {
          ring.SetCenterPose(spec.cx, spec.cy, spec.size, spec.size, 0, 1)
          ring.SetActive(hoverId !== 'item')
        }

        let chargeRing: IconHandle | undefined
        if (hoverId === 'ult') {
          chargeRing = ui.createSpriteIcon(
            hbp,
            imagePrefabId,
            boxPrefabId,
            'PxHbUltChargeRing',
            UI_REF_CONSTANTS.THIN_RING_ID,
            hotbarUi.cChargeRing,
            ''
          )
          if (chargeRing) {
            chargeRing.SetCenterPose(spec.cx, spec.cy, spec.size, spec.size, 0, 1)
            chargeRing.SetFillRadial360?.(0)
            chargeRing.SetActive(false)
          }
        }

        const icon = ui.createSpriteIcon(
          hbp,
          imagePrefabId,
          boxPrefabId,
          `PxHbIcon_${hi}`,
          hoverId === 'ult' ? HERO_HUD_ICON_IDS.ULT : HERO_HUD_ICON_IDS.WAVE,
          hotbarUi.cIconReady,
          hoverId === 'ult' ? 'Q' : hoverId === 'skill' ? 'E' : 'F'
        )
        if (icon) {
          icon.SetCenterPose(spec.cx, spec.cy, spec.iconSize, spec.iconSize, 0, 1)
          icon.SetActive(hoverId !== 'item')
        }

        const keyOut = pk.rect(hbp, `PxHbKeyO_${hi}`)
        const keyFill = pk.rect(hbp, `PxHbKeyF_${hi}`)
        const keyText = pk.text(hbp, `PxHbKeyT_${hi}`, PX_FONT.BADGE, 'center', 'middle')
        const cdText = pk.text(
          hbp,
          `PxHbCd_${hi}`,
          hoverId === 'ult' ? PX_FONT.SUB : PX_FONT.BODY,
          'center',
          'middle'
        )
        keyOut.setActive(hoverId !== 'item')
        keyFill.setActive(hoverId !== 'item')
        keyText.setActive(hoverId !== 'item')
        cdText.setActive(false)

        const click = ui.findOrSpawnClickable(
          hbp,
          btnPrefabId,
          `PxHbClick_${hi}`,
          sx,
          sy,
          spec.size,
          spec.size
        )
        if (click) {
          if (hoverId === 'skill') {
            bindCursor(click, lua.Enum.CursorEventType.CursorDown, actions.onSkillDown)
            bindCursor(click, lua.Enum.CursorEventType.CursorUp, actions.onSkillUp)
          } else if (hoverId === 'ult') {
            bindCursor(click, lua.Enum.CursorEventType.CursorDown, actions.onUltDown)
          } else {
            bindCursor(click, lua.Enum.CursorEventType.CursorDown, () => {
              actions.onUseItemDown?.()
            })
          }
          bindCursor(click, lua.Enum.CursorEventType.CursorEnter, () => {
            hotbarUi.hoveredSlot = hoverId
          })
          bindCursor(click, lua.Enum.CursorEventType.CursorExit, () => {
            if (hotbarUi.hoveredSlot === hoverId) hotbarUi.hoveredSlot = ''
          })
          if (hoverId === 'item') click.SetActive(false)
        }
        const slotHandle: HotbarSlotHandle = {
          spec,
          keyOut,
          keyFill,
          keyText,
          cdText,
          lastVisible: hoverId !== 'item',
          lastSig: '',
          lastChargeRatio: -1,
          lastClickOn: click !== undefined && hoverId !== 'item'
        }
        if (glow !== undefined) slotHandle.glow = glow
        if (disc !== undefined) slotHandle.disc = disc
        if (ring !== undefined) slotHandle.ring = ring
        if (chargeRing !== undefined) slotHandle.chargeRing = chargeRing
        if (icon !== undefined) slotHandle.icon = icon
        if (click !== undefined) slotHandle.click = click
        hotbarUi.slots.push(slotHandle)
      }

      const popG = pk.group(br, 'PxSkillPopupRoot')
      const popP = popG.ctrl ?? br
      hotbarUi.popupGroup = popG
      hotbarUi.popupFrame = pk.frame(popP, 'PxSkillPopupFrame')
      hotbarUi.popupTitle = pk.text(popP, 'PxSkillPopupTitle', PX_FONT.SUB, 'left', 'middle')
      hotbarUi.popupMeta = pk.text(popP, 'PxSkillPopupMeta', PX_FONT.CAPTION, 'left', 'middle')
      hotbarUi.popupDesc = pk.text(popP, 'PxSkillPopupDesc', PX_FONT.CAPTION, 'left', 'top')
      hotbarUi.popupFrame.setActive(true)
      hotbarUi.popupTitle.setActive(true)
      hotbarUi.popupMeta.setActive(true)
      hotbarUi.popupDesc.setActive(true)
      popG.setActive(false)

      // ---- 5.5 移动端虚拟摇杆与右侧环形技能集群 ----
      mobileControls.init(
        lua,
        ui,
        layers.bottomLeft,
        layers.bottomRight,
        layers.topCenter,
        boxPrefabId,
        btnPrefabId,
        imagePrefabId,
        bindCursor,
        {
          onTouchMoveState: actions.onTouchMoveState,
          onTouchJumpDown: actions.onTouchJumpDown,
          onAttackDown: actions.onAttackDown,
          onSkillDown: actions.onSkillDown,
          onSkillUp: actions.onSkillUp,
          onDodgeDown: actions.onDodgeDown,
          onUltDown: actions.onUltDown,
          onUseItemDown: () => actions.onUseItemDown?.(),
          onCloseLayoutEdit: actions.onCloseMobileLayoutEdit,
          onSaveLayout: actions.onSaveMobileLayout,
          onLayoutToast: actions.onMobileLayoutToast
        }
      )

      const modalRoot = layers.modal
      charPanelView.init(pk, modalRoot, bindCursor, modalHover, {
        onClose: () => actions.onToggleCharPanel()
      })

      heroPanelView.init(pk, modalRoot, bindCursor, modalHover, {
        onSelectIndex: (idx: number) => actions.onSelectHeroByIndex?.(idx),
        onConfirm: () => actions.onConfirmHeroSelect?.(),
        onClose: () => actions.onCloseHeroPanel?.()
      })

      settingsView.init(pk, modalRoot, bindCursor, modalHover, {
        onClose: () => actions.onCloseSettingsPanel(),
        onToggleControlMode: () => actions.onToggleControlMode(),
        onToggleChatNotice: () => actions.onToggleChatNotice(),
        onToggleAudioMuted: () => actions.onToggleAudioMuted(),
        onToggleShowMonsterHp: () => actions.onToggleShowMonsterHp(),
        onToggleTownCameraMode: () => actions.onToggleTownCameraMode(),
        onToggleReduceMotion: () => actions.onToggleReduceMotion(),
        onStartRebind: (action: BindableActionId) => actions.onStartRebind(action),
        onCancelRebind: () => actions.onCancelRebind(),
        onResetKeybindings: () => actions.onResetKeybindings()
      })

      smashView.init(pk, layers.topCenter, modalRoot, bindCursor, topCenterHover, modalHover, {
        onSmashAction: (action: SmashPanelAction) => actions.onSmashAction(action)
      })

      pvpView.init(pk, layers.topRight, bindCursor, topRightHover, {
        onPanelAction: (action) => actions.onPvpAction?.(action)
      })

      toastDialog.init(pk, modalRoot, bindCursor, {
        onSelectOption: (idx: number) => actions.onSelectDialogOption(idx),
        onConfirmOption: (idx?: number) => actions.onConfirmDialogOption(idx ?? 0),
        onCloseDialog: () => actions.onCloseDialog()
      })
    },

    isPointerOverHud(): boolean {
      return (
        (topLeftHover?.isHovering() ?? false) ||
        (topCenterHover?.isHovering() ?? false) ||
        (topRightHover?.isHovering() ?? false) ||
        (bottomCenterHover?.isHovering() ?? false) ||
        (modalHover?.isHovering() ?? false) ||
        (curAllowStatusHover && bottomUi.hoveredStatusIdx >= 0)
      )
    },

    render(world: MapleWorld): void {
      const p = world.player
      const heroProto = getHeroProto(p.heroId)
      const isKb = world.controlMode === 'keyboard'
      const isMobile = world.inputDevice === 'mobile'
      const isController = world.inputDevice === 'controller'
      const t: UiTheme = resolveUiTheme(world)
      pixelKit?.setEnv(t)

      const allowHover = world.inputDevice === 'kbm'
      const pvpModalOpen = world.pvp.phase === 'lobby' || world.pvp.phase === 'match_end'
      const smashModalOpen =
        world.smash.hubOpen ||
        world.smash.rulesOpen ||
        world.smash.phase === 'lobby' ||
        world.smash.phase === 'map_roll' ||
        world.smash.phase === 'hero_pick' ||
        world.smash.phase === 'match_end'
      const introScripted = world.intro.phase !== 'done' && world.intro.phase !== 'tutorial'
      const modalOpen =
        world.playerDead ||
        pvpModalOpen ||
        smashModalOpen ||
        introScripted ||
        world.dialog.open ||
        world.charPanelOpen ||
        world.heroPanelOpen ||
        world.guidePanelOpen ||
        world.settingsPanelOpen ||
        world.mobileLayoutEditOpen
      curModalOpen = modalOpen
      curAllowStatusHover = allowHover && !modalOpen

      topLeftHover?.sync(world.worldTime, allowHover && !modalOpen)
      topCenterHover?.sync(world.worldTime, allowHover && !modalOpen)
      topRightHover?.sync(world.worldTime, allowHover && !modalOpen)
      const activeInteract =
        !modalOpen && !world.playerDead ? getActiveInteractTarget(world) : undefined
      const interactPromptVisible = activeInteract !== undefined
      const spectateBarVisible =
        world.spectating && !world.dialog.open && world.pvp.phase !== 'match_end'
      bottomCenterHover?.sync(
        world.worldTime,
        allowHover && (spectateBarVisible || interactPromptVisible)
      )
      modalHover?.sync(world.worldTime, allowHover && modalOpen && !world.dialog.open)

      // 1. 左上角：像素头像 + 角色入口 + 退出/设置 + 联机状态 + 4 人小队
      const avatarSig = `${t.id}|${heroProto.id}`
      if (topLeftUi.avatar && avatarSig !== topLeftUi.avatarSig) {
        topLeftUi.avatarSig = avatarSig
        topLeftUi.avatar.set(14, 12, 68, t, getHeroPxPortrait(heroProto.id), 'legend', false)
      }
      if (topLeftUi.avatarClick && topLeftUi.avatarClickOn !== !modalOpen) {
        topLeftUi.avatarClickOn = !modalOpen
        topLeftUi.avatarClick.SetActive(!modalOpen)
      }

      const pendingHonors = 0
      const charKey = getWorldActionHint(world, 'charPanel')
      const charBtnSig = `${t.id}|${pendingHonors}|${isMobile ? 1 : 0}|${charKey}`
      if (topLeftUi.charBtn && charBtnSig !== topLeftUi.charBtnSig) {
        topLeftUi.charBtnSig = charBtnSig
        const label =
          pendingHonors > 0
            ? isMobile
              ? `★可领(${pendingHonors})`
              : `★可领[${charKey}]`
            : isMobile
              ? '角色信息'
              : `角色 ${charKey}`
        topLeftUi.charBtn.style(
          t,
          'gold',
          pendingHonors > 0 ? 'selected' : 'idle',
          label,
          PX_FONT.BADGE
        )
      }

      if (t.id !== topLeftUi.topBtnsSig) {
        topLeftUi.topBtnsSig = t.id
        topLeftUi.exitBtn?.style(t, 'danger', 'idle', '结算退出', PX_FONT.CAPTION)
        topLeftUi.settingsBtn?.style(t, 'secondary', 'idle', '设置', PX_FONT.CAPTION)
      }

      const roster = world.mp.roster
      const memberCount = roster.length > 0 ? roster.length : 1
      const coop = memberCount > 1
      const mpSig = `${t.id}|${memberCount}|${world.mp.isRoomHost ? 1 : 0}`
      if (topLeftUi.mpBadge && mpSig !== topLeftUi.mpBadgeSig) {
        topLeftUi.mpBadgeSig = mpSig
        const mpText = coop
          ? world.mp.isRoomHost
            ? `★房主 ${memberCount}/4`
            : `联机 ${memberCount}/4`
          : '单人 1/4'
        const mpTextCol = coop ? (world.mp.isRoomHost ? t.title : BRIGHT_MINT) : t.tagText
        const mpBorder = coop ? STATUS_COLOR.success : undefined
        topLeftUi.mpBadge.set(96, 52, 92, 26, mpText, t.tagFill, mpTextCol, mpBorder, PX_FONT.BADGE)
      }

      const showPartyRows = !modalOpen && roster.length > 1
      if (topLeftUi.chatNudgeBtn) {
        if (showPartyRows !== topLeftUi.chatNudgeOn) {
          topLeftUi.chatNudgeOn = showPartyRows
          topLeftUi.chatNudgeBtn.setActive(showPartyRows)
        }
        if (showPartyRows && t.id !== topLeftUi.chatNudgeSig) {
          topLeftUi.chatNudgeSig = t.id
          topLeftUi.chatNudgeBtn.style(t, 'primary', 'idle', '提醒开聊', PX_FONT.BADGE)
        }
      }

      for (let pi = 0; pi < 4; pi++) {
        const row = topLeftUi.partyRows[pi]
        const m = showPartyRows ? roster[pi] : undefined
        if (m === undefined) {
          if (row.lastSig !== '') {
            row.lastSig = ''
            row.group.setActive(false)
          }
          continue
        }
        const isHost = m.pid === world.mp.hostPid
        const isSelf = m.pid === world.mp.localPid
        const effDead = isSelf ? world.playerDead : m.dead
        const effLevel = isSelf ? p.level : m.level
        const effHp = isSelf ? p.hp : m.hp
        const effMaxHp = isSelf ? p.maxHp : m.maxHp
        const effMapId = isSelf ? world.currentMap.id : m.mapId
        const ratio = effMaxHp > 0 ? Math.max(0, Math.min(1, effHp / effMaxHp)) : 0
        const qRatio = Math.round(ratio * 100)
        const sig = `${t.id}|${m.pid}|${m.name}|${isHost ? 1 : 0}|${isSelf ? 1 : 0}|${effDead ? 1 : 0}|${effLevel}|${qRatio}|${effMapId}|${world.currentMap.id}`
        if (sig === row.lastSig) continue
        row.lastSig = sig

        const ry = 114 + pi * 34
        row.group.setActive(true)
        row.outer.set(12, ry, MP_ROW_W, 30, t.outline)
        row.fill.set(12 + PX_U, ry + PX_U, MP_ROW_W - 2 * PX_U, 30 - 2 * PX_U, t.tagFill)
        const prefix = isHost ? '★' : isSelf ? '●' : '•'
        const statTag = effDead ? '[战败]' : `Lv${effLevel}`
        let mapTag = ''
        let nameLimit = 12
        if (effMapId === '') {
          nameLimit = 8
          mapTag = '·连接中'
        } else if (effMapId !== world.currentMap.id) {
          nameLimit = 8
          mapTag = `·${formatMpRowMapLabel(effMapId)}`
        }
        const shortName = truncateDisplayName(m.name !== '' ? m.name : `P${m.pid}`, nameLimit)
        row.text.setRect(18, ry, MP_ROW_W - 12, 22)
        row.text.setText(`${prefix}${shortName} ${statTag}${mapTag}`)
        row.text.setColor(
          effDead ? BRIGHT_RED : isSelf ? BRIGHT_CYAN : isHost ? BRIGHT_GOLD : PX_WHITE
        )
        row.text.setOutline(PX_TEXT_SHADOW)
        const barFill = effDead ? HP_HIGH_FILL : isHost ? SP_READY_FILL : STATUS_COLOR.success
        const barHi = effDead ? HP_HIGH_HI : isHost ? SP_READY_HI : BRIGHT_MINT
        row.hpBar.set(16, ry + 22, MP_ROW_W - 8, 6, ratio, t, barFill, barHi)
      }

      // 2. 右上角：区域横幅、退出投票
      const mapLabel = world.currentMap.name
      const mapSig = `${t.id}|${mapLabel}`
      if (mapSig !== topRightUi.mapSig) {
        topRightUi.mapSig = mapSig
        topRightUi.mapFrame?.set(996, 12, 236, 40, t, t.header, t.headerShade)
        topRightUi.mapTickL?.set(1006, 30, 8, 4, t.trim)
        topRightUi.mapTickR?.set(1214, 30, 8, 4, t.trim)
        if (topRightUi.mapText) {
          topRightUi.mapText.setRect(1016, 14, 196, 34)
          topRightUi.mapText.setText(mapLabel)
          topRightUi.mapText.setColor(t.title)
          topRightUi.mapText.setOutline(t.titleOutline)
        }
      }

      const ev = world.mp.exitVote
      const showExitVote = !modalOpen && (ev.active || ev.passedPendingExit)
      if (showExitVote !== exitVoteUi.visible) {
        exitVoteUi.visible = showExitVote
        exitVoteUi.group?.setActive(showExitVote)
        if (!showExitVote) exitVoteUi.lastSig = ''
      }
      if (showExitVote) {
        const tallies = getExitVoteTallies(world)
        const total = Math.min(4, Math.max(1, tallies.total))
        const remSec = Math.max(0, Math.ceil(ev.remainingSec))
        const myVote = ev.votes[world.mp.localPid]
        const canVote = ev.active && !ev.passedPendingExit && myVote === undefined
        const evSig = `${t.id}|${ev.passedPendingExit ? 1 : 0}|${tallies.yesCount}|${tallies.noCount}|${total}|${tallies.requiredYes}|${remSec}|${ev.initiatorName}|${myVote ?? ''}`
        if (evSig !== exitVoteUi.lastSig) {
          exitVoteUi.lastSig = evSig
          const ol = themeTextOutline(t)
          exitVoteUi.frame?.set(988, 174, 244, 132, t)
          if (exitVoteUi.title) {
            exitVoteUi.title.setRect(998, 182, 172, 22)
            exitVoteUi.title.setText(
              ev.passedPendingExit
                ? '结算投票通过'
                : `结算退出投票 · ${tallies.yesCount}/${tallies.total}`
            )
            exitVoteUi.title.setColor(t.text)
            exitVoteUi.title.setOutline(ol)
          }
          if (exitVoteUi.timer) {
            exitVoteUi.timer.setRect(1172, 182, 50, 22)
            exitVoteUi.timer.setText(ev.passedPendingExit ? '结算中' : `${remSec}s`)
            exitVoteUi.timer.setColor(STATUS_COLOR.info)
            exitVoteUi.timer.setOutline(ol)
          }
          if (exitVoteUi.sub) {
            exitVoteUi.sub.setRect(998, 204, 224, 20)
            exitVoteUi.sub.setText(`发起人：${ev.initiatorName}（需${tallies.requiredYes}人同意）`)
            exitVoteUi.sub.setColor(t.sub)
            exitVoteUi.sub.setOutline(ol)
          }
          const gap = 6
          const slotW = Math.floor((224 - (total - 1) * gap) / total)
          for (let vi = 0; vi < 4; vi++) {
            const activeSlot = vi < total
            exitVoteUi.slotOuters[vi].setActive(activeSlot)
            exitVoteUi.slotFills[vi].setActive(activeSlot)
            if (!activeSlot) continue
            const sx = 998 + vi * (slotW + gap)
            const fillCol =
              vi < tallies.yesCount
                ? STATUS_COLOR.success
                : vi < tallies.yesCount + tallies.noCount
                  ? STATUS_COLOR.danger
                  : t.fillShade
            exitVoteUi.slotOuters[vi].set(sx, 228, slotW, 10, t.outline)
            exitVoteUi.slotFills[vi].set(
              sx + PX_U,
              228 + PX_U,
              slotW - 2 * PX_U,
              10 - 2 * PX_U,
              fillCol
            )
          }
          exitVoteUi.yesBtn?.setActive(canVote)
          exitVoteUi.noBtn?.setActive(canVote)
          exitVoteUi.statusTag?.setActive(!canVote)
          if (canVote) {
            exitVoteUi.yesBtn?.style(t, 'primary', 'idle', '同意', PX_FONT.CAPTION)
            exitVoteUi.noBtn?.style(t, 'danger', 'idle', '拒绝', PX_FONT.CAPTION)
          } else {
            const stText = ev.passedPendingExit
              ? '投票通过！正在结算...'
              : myVote === 'yes'
                ? '已投票：同意（等待队友...）'
                : '已投票：拒绝（等待队友...）'
            const stCol = ev.passedPendingExit || myVote === 'yes' ? BRIGHT_MINT : BRIGHT_RED
            exitVoteUi.statusTag?.set(
              998,
              250,
              224,
              36,
              stText,
              t.tagFill,
              stCol,
              t.outline,
              PX_FONT.BADGE
            )
          }
        }
      }

      if (topRightUi.chatDockCoverClick) {
        const coverActive = !world.showChatNotice
        if (coverActive !== topRightUi.coverActiveOn) {
          topRightUi.coverActiveOn = coverActive
          topRightUi.chatDockCoverClick.SetActive(coverActive)
        }
        if (coverActive) {
          const { bottomLeftDockW, bottomLeftDockH } = getSafeInsets(
            world.viewW,
            world.viewH,
            isMobile,
            false
          )
          const dockKey = `${bottomLeftDockW}:${bottomLeftDockH}`
          if (dockKey !== topRightUi.lastCoverDockKey) {
            topRightUi.lastCoverDockKey = dockKey
            setBoxRect(
              topRightUi.chatDockCoverClick,
              0,
              CONFIG.SCREEN.HEIGHT - bottomLeftDockH,
              bottomLeftDockW,
              bottomLeftDockH
            )
          }
        }
      }

      // 3. 屏幕中下：HP 血条 + 闪避体力条
      const frameY = 660
      const hpRatio = p.maxHp > 0 ? Math.max(0, Math.min(1, p.hp / p.maxHp)) : 0
      const spRatio = p.maxSp > 0 ? Math.max(0, Math.min(1, p.sp / p.maxSp)) : 0
      const spReady = p.sp >= SP_CONFIG.ULT_COST
      const qHpW = Math.round(hpRatio * 184)
      const barsSig = `${t.id}|${frameY}|${p.hp}/${p.maxHp}|${qHpW}`
      if (barsSig !== bottomUi.barsSig) {
        bottomUi.barsSig = barsSig
        bottomUi.frame?.set(440, frameY, 400, 48, t)
        const lowHp = hpRatio <= 0.3
        bottomUi.hpBar?.set(
          454,
          frameY + 7,
          372,
          20,
          hpRatio,
          t,
          lowHp ? HP_LOW_FILL : HP_HIGH_FILL,
          lowHp ? HP_LOW_HI : HP_HIGH_HI
        )
        if (bottomUi.hpText) {
          bottomUi.hpText.setRect(454, frameY + 7, 372, 20)
          bottomUi.hpText.setText(`HP  ${p.hp} / ${p.maxHp}`)
          bottomUi.hpText.setColor(PX_WHITE)
          bottomUi.hpText.setOutline(PX_TEXT_SHADOW)
        }
      }

      // 4b. 血条正下方：常驻体力条（规避无限闪避，满值 100 / 闪避耗 35）
      if (!bottomUi.pvpVisible) {
        bottomUi.pvpVisible = true
        bottomUi.pvpGroup?.setActive(true)
      }
      const stMax = p.maxStamina > 0 ? p.maxStamina : STAMINA_CONFIG.MAX_STAMINA
      const stRatio = Math.max(0, Math.min(1, p.stamina / stMax))
      const lowStamina = p.stamina < STAMINA_CONFIG.DODGE_COST
      const qSt = Math.round(stRatio * 184)
      const pSig = `${t.id}|${qSt}|${lowStamina ? 1 : 0}`
      if (pSig !== bottomUi.pvpSig) {
        bottomUi.pvpSig = pSig
        const fillCol = lowStamina ? PVP_WARN_FILL : PVP_DODGE_FILL
        const hiCol = lowStamina ? PVP_WARN_HI : PVP_DODGE_HI
        bottomUi.pvpBar?.set(454, frameY + 31, 372, 10, stRatio, t, fillCol, hiCol)
      }

      // 4c. 血条上方状态图标栏
      const inArenaBattle = isArenaBattleMapId(world.currentMap.id)
      const arenaStatusActive =
        (inArenaBattle &&
          (world.smash.phase === 'fighting' || world.smash.phase === 'countdown')) ||
        world.smash.prepSparring ||
        (world.currentMap.id === PVP_ARENA_MAP_ID && world.pvp.phase === 'training')
      let localArenaFighter: SmashFighterState | undefined
      if (arenaStatusActive || inArenaBattle) {
        for (let si = 0; si < world.smash.fighters.length; si++) {
          const sf = world.smash.fighters[si]
          if (sf.isPlayer && sf.alive) {
            localArenaFighter = sf
            break
          }
        }
      }
      const arenaStatusFighter = arenaStatusActive ? localArenaFighter : undefined

      const heroHud = buildHeroHudView(world)
      const statusSpecs: Array<{
        readonly iconId: number
        readonly fallback: string
        readonly label: string
        readonly theme: StatusToneKey
        readonly iconTint: StatusToneKey | 'white'
        readonly textTint: StatusToneKey
        readonly detailTitle: string
        readonly detailMeta: string
        readonly detailDesc: string
      }> = []
      if (!world.playerDead) {
        if (arenaStatusFighter !== undefined) {
          const dodgeKey = getWorldActionHint(world, 'dodge')
          if (arenaStatusFighter.airRecoverCdTimer > 0) {
            const cdStr = arenaStatusFighter.airRecoverCdTimer.toFixed(1)
            statusSpecs.push({
              iconId: UI_REF_CONSTANTS.ICON_DASH_WING_ID,
              fallback: '脱',
              label: `脱${cdStr}s`,
              theme: 'silver',
              iconTint: 'silver',
              textTint: 'silver',
              detailTitle: '脱离闪避 [冷却中]',
              detailMeta: `冷却剩余：${cdStr}s / ${SMASH_MATCH.AIR_RECOVER_CD_SEC.toFixed(1)}s · 耗体力 ${STAMINA_CONFIG.DODGE_COST}`,
              detailDesc: `冷却期间无法强行脱离受击硬直；冷却结束且体力足够后，浮空受击或地面连受 2 击时按 [${dodgeKey}] 可脱离闪避并获 ${SMASH_MATCH.AIR_RECOVER_INVULN_SEC.toFixed(2)}s 无敌。`
            })
          } else {
            const hasStamina = p.stamina >= STAMINA_CONFIG.DODGE_COST
            const tone: StatusToneKey = hasStamina ? 'emerald' : 'gold'
            statusSpecs.push({
              iconId: UI_REF_CONSTANTS.ICON_DASH_WING_ID,
              fallback: '脱',
              label: '脱离',
              theme: tone,
              iconTint: tone,
              textTint: tone,
              detailTitle: hasStamina ? '脱离闪避 [就绪]' : '脱离闪避 [体力不足]',
              detailMeta: hasStamina
                ? `状态：可触发 · 冷却 ${SMASH_MATCH.AIR_RECOVER_CD_SEC.toFixed(1)}s · 耗体力 ${STAMINA_CONFIG.DODGE_COST}`
                : `状态：体力不足（当前 ${Math.floor(p.stamina)} / 需 ${STAMINA_CONFIG.DODGE_COST}） · 冷却 ${SMASH_MATCH.AIR_RECOVER_CD_SEC.toFixed(1)}s`,
              detailDesc: `浮空受击或地面连受 2 击时按 [${dodgeKey}] 立即挣脱硬直，朝方向键突围（无方向自动回主岛），获得 ${SMASH_MATCH.AIR_RECOVER_INVULN_SEC.toFixed(2)}s 无敌并保底 1 次空跳。`
            })
          }

          if (arenaStatusFighter.elemAura === 'hydro' && arenaStatusFighter.elemAuraTimer > 0) {
            const remStr = arenaStatusFighter.elemAuraTimer.toFixed(1)
            statusSpecs.push({
              iconId: HERO_HUD_ICON_IDS.WAVE,
              fallback: '水',
              label: `水${remStr}s`,
              theme: 'cyan',
              iconTint: 'cyan',
              textTint: 'cyan',
              detailTitle: '当前附着：水元素',
              detailMeta: `剩余附着：${remStr}s / ${SMASH_MATCH.ELEM_AURA_SEC.toFixed(1)}s`,
              detailDesc:
                '受火元素攻击触发【蒸发】(1.35× 伤害与击飞并溅射周围)；受风元素触发【扩散】(1.18× 并传染水附着)；受岩元素触发【结晶】掉落护盾晶球。'
            })
          } else if (arenaStatusFighter.elemAura === 'pyro' && arenaStatusFighter.elemAuraTimer > 0) {
            const remStr = arenaStatusFighter.elemAuraTimer.toFixed(1)
            statusSpecs.push({
              iconId: HERO_HUD_ICON_IDS.FLAME,
              fallback: '火',
              label: `火${remStr}s`,
              theme: 'red',
              iconTint: 'red',
              textTint: 'red',
              detailTitle: '当前附着：火元素',
              detailMeta: `剩余附着：${remStr}s / ${SMASH_MATCH.ELEM_AURA_SEC.toFixed(1)}s`,
              detailDesc:
                '受水元素攻击触发【蒸发】(1.35× 伤害与击飞并溅射周围)；受风元素触发【扩散】(1.18× 并传染火附着)；受岩元素触发【结晶】掉落护盾晶球。'
            })
          } else {
            statusSpecs.push({
              iconId: HERO_HUD_ICON_IDS.ULT,
              fallback: '素',
              label: '无附着',
              theme: 'silver',
              iconTint: 'silver',
              textTint: 'silver',
              detailTitle: '当前附着元素：无',
              detailMeta: '状态：未附着任何元素 · 不会触发元素反应',
              detailDesc: `受到水或火元素攻击后会附着对应元素 ${SMASH_MATCH.ELEM_AURA_SEC.toFixed(1)}s。水+火触发蒸发(1.35×)，风+水/火触发扩散(1.18×)，岩+水/火触发结晶掉落护盾球。`
            })
          }

          if (arenaStatusFighter.comboProtectTimer > 0) {
            const remStr = arenaStatusFighter.comboProtectTimer.toFixed(1)
            statusSpecs.push({
              iconId: UI_REF_CONSTANTS.ICON_INVULN_SHIELD_ID,
              fallback: '保',
              label: `保${remStr}s`,
              theme: 'gold',
              iconTint: 'gold',
              textTint: 'gold',
              detailTitle: '连击保护 [无敌]',
              detailMeta: `剩余无敌：${remStr}s / ${SMASH_MATCH.COMBO_PROTECT_INVULN_SEC.toFixed(2)}s`,
              detailDesc: `短时间内连续受击达到 ${SMASH_MATCH.COMBO_PROTECT_HITS} 次触发强制脱困与金身无敌，免疫后续伤害与控制。`
            })
          }
          if (arenaStatusFighter.justDodgeCounterTimer > 0) {
            const remStr = arenaStatusFighter.justDodgeCounterTimer.toFixed(1)
            statusSpecs.push({
              iconId: HERO_HUD_ICON_IDS.HEAVY_BLADE,
              fallback: '反',
              label: `反${remStr}s`,
              theme: 'gold',
              iconTint: 'gold',
              textTint: 'gold',
              detailTitle: '完美闪避反击 [强化]',
              detailMeta: `剩余窗口：${remStr}s · 下击必暴击 ${SMASH_MATCH.JUST_DODGE_COUNTER_MULT.toFixed(2)}× / 重招判定`,
              detailDesc:
                '闪避躲掉攻击后激活：下一击必定暴击且伤害击飞提升，拼刀时视作重招（与 E 技能平级，直接压穿普通普攻）。'
            })
          }
          if (arenaStatusFighter.crystalShield > 0 && arenaStatusFighter.crystalShieldTimer > 0) {
            const remStr = arenaStatusFighter.crystalShieldTimer.toFixed(1)
            statusSpecs.push({
              iconId: HERO_HUD_ICON_IDS.SHIELD,
              fallback: '晶',
              label: `晶${remStr}s`,
              theme: 'gold',
              iconTint: 'gold',
              textTint: 'gold',
              detailTitle: '岩结晶护盾',
              detailMeta: `剩余时间：${remStr}s · 护盾残量 ${Math.round(arenaStatusFighter.crystalShield)}`,
              detailDesc: '拾取元素结晶球获得的一次性护盾：受击伤害降低 45%，击飞与击飞值累积降低 55%。'
            })
          }
          if (arenaStatusFighter.allyGuardTimer > 0) {
            const remStr = arenaStatusFighter.allyGuardTimer.toFixed(1)
            statusSpecs.push({
              iconId: HERO_HUD_ICON_IDS.SHIELD,
              fallback: '护',
              label: `护${remStr}s`,
              theme: 'gold',
              iconTint: 'gold',
              textTint: 'gold',
              detailTitle: '护心余晖 [队友庇护]',
              detailMeta: `剩余庇护：${remStr}s · 减伤 20% / 抗击飞 25%`,
              detailDesc: '来自诺艾尔护心铠的团队岩护盾祝福，期间承受伤害降低 20%、击飞降低 25%。'
            })
          }
          if (arenaStatusFighter.riptideTimer > 0) {
            const remStr = arenaStatusFighter.riptideTimer.toFixed(1)
            statusSpecs.push({
              iconId: HERO_HUD_ICON_IDS.WAVE,
              fallback: '断',
              label: `断${remStr}s`,
              theme: 'cyan',
              iconTint: 'cyan',
              textTint: 'cyan',
              detailTitle: '断流印记 [负面]',
              detailMeta: `剩余印记：${remStr}s`,
              detailDesc: '被达达利亚附加的断流印记，再次被其特定招式命中将引爆额外水元素爆破与击飞。'
            })
          }
          if (arenaStatusFighter.galeBuffTimer > 0) {
            const remStr = arenaStatusFighter.galeBuffTimer.toFixed(1)
            statusSpecs.push({
              iconId: HERO_HUD_ICON_IDS.WAVE,
              fallback: '风',
              label: `风${remStr}s`,
              theme: 'emerald',
              iconTint: 'emerald',
              textTint: 'emerald',
              detailTitle: '狂风超载',
              detailMeta: `剩余强化：${remStr}s · 移速 1.25× / 伤害 1.3× / 击飞 1.55×`,
              detailDesc: '使用狂风之核道具后的全属性强化状态，大幅增强机动性与击飞斩杀能力。'
            })
          }
          if (arenaStatusFighter.nectarBuffTimer > 0) {
            const remStr = arenaStatusFighter.nectarBuffTimer.toFixed(1)
            statusSpecs.push({
              iconId: UI_REF_CONSTANTS.ICON_INVULN_SHIELD_ID,
              fallback: '泉',
              label: `泉${remStr}s`,
              theme: 'emerald',
              iconTint: 'emerald',
              textTint: 'emerald',
              detailTitle: '圣泉庇护',
              detailMeta: `剩余庇护：${remStr}s · 减伤 25%`,
              detailDesc: '圣泉甘露领域赐予的守护效果，期间受到的全部伤害降低 25%。'
            })
          }
          if (
            world.player.actionState === 'hurt' &&
            world.player.knockbackTimer > 0 &&
            world.player.hardStun === true
          ) {
            const remStr = world.player.knockbackTimer.toFixed(1)
            statusSpecs.push({
              iconId: UI_REF_CONSTANTS.ICON_SHIELD_BREAK_ID,
              fallback: '晕',
              label: `晕${remStr}s`,
              theme: 'red',
              iconTint: 'red',
              textTint: 'red',
              detailTitle: '强控眩晕 [不可脱离]',
              detailMeta: `剩余眩晕：${remStr}s`,
              detailDesc: '处于破盾或击溃强控眩晕中，期间无法移动、出招或使用脱离闪避。'
            })
          }
          if (arenaStatusFighter.guardBrokenTimer > 0) {
            const remStr = arenaStatusFighter.guardBrokenTimer.toFixed(1)
            statusSpecs.push({
              iconId: UI_REF_CONSTANTS.ICON_SHIELD_BREAK_ID,
              fallback: '破',
              label: `破${remStr}s`,
              theme: 'red',
              iconTint: 'red',
              textTint: 'red',
              detailTitle: '破防眩晕 [护盾击溃]',
              detailMeta: `剩余硬直：${remStr}s`,
              detailDesc: '护盾耐力耗尽被击破，恢复前无法继续格挡且易被重创。'
            })
          }
          if (arenaStatusFighter.comboProtectTimer > 0) {
            const remStr = arenaStatusFighter.comboProtectTimer.toFixed(1)
            statusSpecs.push({
              iconId: UI_REF_CONSTANTS.ICON_INVULN_SHIELD_ID,
              fallback: '护',
              label: `护${remStr}s`,
              theme: 'emerald',
              iconTint: 'emerald',
              textTint: 'emerald',
              detailTitle: '连击保护 [受身无敌]',
              detailMeta: `剩余无敌：${remStr}s`,
              detailDesc: '连续受击 5 次触发强制受身脱战，短时间内免疫伤害与眩晕。'
            })
          } else if (arenaStatusFighter.comboHitsTaken > 0) {
            statusSpecs.push({
              iconId: UI_REF_CONSTANTS.ICON_INVULN_SHIELD_ID,
              fallback: '连',
              label: `连${arenaStatusFighter.comboHitsTaken}/5`,
              theme: 'gold',
              iconTint: 'gold',
              textTint: 'gold',
              detailTitle: '受击连段计数',
              detailMeta: `当前连段：${arenaStatusFighter.comboHitsTaken} / 5 击`,
              detailDesc: '连续受击达到 5 击时将自动触发强制受身并脱离眩晕。'
            })
          }
        }

        const pvpActive = false
        if (pvpActive) {
          const pv = world.pvp.victim
          if (pv.guardBrokenTimer > 0) {
            statusSpecs.push({
              iconId: UI_REF_CONSTANTS.ICON_SHIELD_BREAK_ID,
              fallback: '破',
              label: `破${pv.guardBrokenTimer.toFixed(1)}s`,
              theme: 'red',
              iconTint: 'red',
              textTint: 'red',
              detailTitle: '破防硬直 [竞技场]',
              detailMeta: `剩余硬直：${pv.guardBrokenTimer.toFixed(1)}s`,
              detailDesc: '护盾耐力耗尽被击破，恢复前无法继续格挡且易被重创。'
            })
          }
          if (pv.protectTimer > 0) {
            statusSpecs.push({
              iconId: UI_REF_CONSTANTS.ICON_INVULN_SHIELD_ID,
              fallback: '无',
              label: `无${pv.protectTimer.toFixed(1)}s`,
              theme: 'emerald',
              iconTint: 'emerald',
              textTint: 'emerald',
              detailTitle: '受身无敌 [竞技场]',
              detailMeta: `剩余无敌：${pv.protectTimer.toFixed(1)}s`,
              detailDesc: '触发强制受身脱战，短时间内免疫敌方伤害与控制。'
            })
          }
          if (
            pv.dodgeChainCount >= PVP_MATCH.DODGE_DECAY_MULTS.length &&
            pv.dodgeChainResetTimer > 0
          ) {
            statusSpecs.push({
              iconId: UI_REF_CONSTANTS.ICON_DASH_WING_ID,
              fallback: '疲',
              label: `疲${pv.dodgeChainResetTimer.toFixed(1)}s`,
              theme: 'red',
              iconTint: 'red',
              textTint: 'red',
              detailTitle: '连闪疲惫 [竞技场]',
              detailMeta: `恢复倒计时：${pv.dodgeChainResetTimer.toFixed(1)}s`,
              detailDesc: '短时间连续闪避过多触发体力惩罚，无敌帧大幅缩短。'
            })
          }
        } else if (
          p.invulnTimer > 0.45 &&
          (arenaStatusFighter === undefined || arenaStatusFighter.comboProtectTimer <= 0)
        ) {
          statusSpecs.push({
            iconId: UI_REF_CONSTANTS.ICON_INVULN_SHIELD_ID,
            fallback: '无',
            label: `无${p.invulnTimer.toFixed(1)}s`,
            theme: 'emerald',
            iconTint: 'emerald',
            textTint: 'emerald',
            detailTitle: '无敌护体',
            detailMeta: `剩余无敌：${p.invulnTimer.toFixed(1)}s`,
            detailDesc: '当前免疫全部伤害与负面状态，抓紧调整站位或反攻。'
          })
        }

        for (let si = 0; si < heroHud.statusTiles.length; si++) {
          const tile = heroHud.statusTiles[si]
          statusSpecs.push({
            iconId: tile.iconId,
            fallback: tile.fallback,
            label: tile.label,
            theme: tile.theme,
            iconTint: tile.iconTint,
            textTint: tile.textTint,
            detailTitle: tile.detailTitle ?? tile.label,
            detailMeta: tile.detailMeta ?? '角色专属战斗状态',
            detailDesc: tile.detailDesc ?? '当前角色技能或动作机制触发状态。'
          })
        }

        if (pvpActive && world.pvp.victim.escapeCdTimer > 0) {
          statusSpecs.push({
            iconId: UI_REF_CONSTANTS.ICON_DASH_WING_ID,
            fallback: '受',
            label: `受${Math.ceil(world.pvp.victim.escapeCdTimer)}s`,
            theme: 'silver',
            iconTint: 'silver',
            textTint: 'silver',
            detailTitle: '受身脱战冷却 [竞技场]',
            detailMeta: `冷却剩余：${Math.ceil(world.pvp.victim.escapeCdTimer)}s`,
            detailDesc: '冷却期间被连续命中无法再度触发竞技场受身保护。'
          })
        }
      }

      const resolveStatusBright = (tone: StatusToneKey | 'white'): Rgba => {
        if (tone === 'gold') return BRIGHT_GOLD
        if (tone === 'emerald') return BRIGHT_MINT
        if (tone === 'red') return BRIGHT_RED
        if (tone === 'cyan') return BRIGHT_CYAN
        if (tone === 'white') return PX_WHITE
        return BRIGHT_SILVER
      }

      const activeTileCount = Math.min(MAX_PLAYER_STATUS_TILES, statusSpecs.length)
      const tileStartX = activeTileCount <= 9 ? 442 : 416
      const tileH = 38
      const tileY = frameY - 41

      for (let si = 0; si < MAX_PLAYER_STATUS_TILES; si++) {
        const tile = bottomUi.statusTiles[si]
        const spec = si < statusSpecs.length ? statusSpecs[si] : undefined
        if (spec === undefined) {
          if (tile.lastSig !== '') {
            tile.lastSig = ''
            tile.group.setActive(false)
          }
          if (tile.click && tile.lastClickOn) {
            tile.lastClickOn = false
            tile.click.SetActive(false)
          }
          continue
        }
        const bx = tileStartX + si * 42
        if (tile.click && !tile.lastClickOn) {
          tile.lastClickOn = true
          tile.click.SetActive(true)
        }
        const sig = `${t.id}|${bx}|${tileY}|${spec.iconId}|${spec.fallback}|${spec.label}|${spec.theme}|${spec.iconTint}|${spec.textTint}`
        if (sig === tile.lastSig) continue
        tile.lastSig = sig
        tile.group.setActive(true)
        if (tile.click) {
          setBoxRect(tile.click, bx, tileY, 40, tileH)
        }
        tile.outer.set(bx, tileY, 40, tileH, t.outline)
        tile.rim.set(bx + PX_U, tileY + PX_U, 36, tileH - 2 * PX_U, STATUS_TILE_RIM[spec.theme])
        tile.fill.set(
          bx + 2 * PX_U,
          tileY + 2 * PX_U,
          32,
          tileH - 4 * PX_U,
          STATUS_TILE_BG[spec.theme]
        )
        tile.icon.set(
          spec.iconId,
          spec.fallback,
          bx + 11,
          tileY + 2,
          17,
          resolveStatusBright(spec.iconTint)
        )
        tile.label.setRect(bx - 2, tileY + 18, 44, 18)
        tile.label.setText(spec.label)
        tile.label.setColor(resolveStatusBright(spec.textTint))
        tile.label.setOutline(PX_TEXT_SHADOW)
      }

      if (
        modalOpen ||
        spectateBarVisible ||
        isController ||
        bottomUi.hoveredStatusIdx >= activeTileCount
      ) {
        if (
          bottomUi.hoveredStatusIdx >= activeTileCount ||
          modalOpen ||
          spectateBarVisible ||
          isController
        ) {
          bottomUi.hoveredStatusIdx = -1
        }
      }
      const hoveredIdx = bottomUi.hoveredStatusIdx
      const hoveredSpec =
        hoveredIdx >= 0 && hoveredIdx < activeTileCount ? statusSpecs[hoveredIdx] : undefined
      const showStatusPopup = hoveredSpec !== undefined
      if (showStatusPopup !== bottomUi.statusPopupVisible) {
        bottomUi.statusPopupVisible = showStatusPopup
        bottomUi.statusPopupGroup?.setActive(showStatusPopup)
        if (!showStatusPopup) bottomUi.statusPopupSig = ''
      }
      if (hoveredSpec !== undefined) {
        const spSig = `${t.id}|${hoveredIdx}|${tileStartX}|${tileY}|${hoveredSpec.detailTitle}|${hoveredSpec.detailMeta}|${hoveredSpec.detailDesc}`
        if (spSig !== bottomUi.statusPopupSig) {
          bottomUi.statusPopupSig = spSig
          const popupW = 376
          const popupInnerW = popupW - 28
          const hoveredBx = tileStartX + hoveredIdx * 42
          const popupX = Math.max(
            330,
            Math.min(930 - popupW, hoveredBx + 20 - Math.floor(popupW * 0.5))
          )
          const metaFit = fitWrappedText(
            hoveredSpec.detailMeta,
            popupInnerW,
            64,
            PX_FONT.BADGE,
            PX_FONT.BADGE,
            24
          )
          const metaLines = metaFit.text.split('\n').length
          const metaH = Math.max(20, metaLines * Math.ceil(metaFit.fontSize * 1.38) + 6)
          const descFit = fitWrappedText(
            hoveredSpec.detailDesc,
            popupInnerW,
            120,
            PX_FONT.BADGE,
            PX_FONT.BADGE,
            24
          )
          const descLines = descFit.text.split('\n').length
          const descH = Math.max(22, descLines * Math.ceil(descFit.fontSize * 1.38) + 8)
          const titleYOff = 10
          const titleH = 26
          const metaYOff = titleYOff + titleH + 2
          const descYOff = metaYOff + metaH + 4
          const popupH = Math.ceil((descYOff + descH + 10) / 2) * 2
          const popupY = tileY - popupH - 8
          const ol = themeTextOutline(t)

          bottomUi.statusPopupFrame?.set(popupX, popupY, popupW, popupH, t)
          if (bottomUi.statusPopupTitle) {
            bottomUi.statusPopupTitle.setRect(popupX + 14, popupY + titleYOff, popupInnerW, titleH)
            bottomUi.statusPopupTitle.setText(hoveredSpec.detailTitle)
            bottomUi.statusPopupTitle.setColor(t.text)
            bottomUi.statusPopupTitle.setOutline(ol)
          }
          if (bottomUi.statusPopupMeta) {
            bottomUi.statusPopupMeta.setRect(popupX + 14, popupY + metaYOff, popupInnerW, metaH)
            bottomUi.statusPopupMeta.setFontSize(metaFit.fontSize)
            bottomUi.statusPopupMeta.setText(metaFit.text)
            bottomUi.statusPopupMeta.setColor(STATUS_COLOR.info)
            bottomUi.statusPopupMeta.setOutline(ol)
          }
          if (bottomUi.statusPopupDesc) {
            bottomUi.statusPopupDesc.setRect(popupX + 14, popupY + descYOff, popupInnerW, descH)
            bottomUi.statusPopupDesc.setFontSize(descFit.fontSize)
            bottomUi.statusPopupDesc.setText(descFit.text)
            bottomUi.statusPopupDesc.setColor(t.sub)
            bottomUi.statusPopupDesc.setOutline(ol)
          }
        }
      }

      // 4d. 联机观战控制条
      if (spectateBarVisible !== bottomUi.spectateVisible) {
        bottomUi.spectateVisible = spectateBarVisible
        bottomUi.spectateGroup?.setActive(spectateBarVisible)
        if (!spectateBarVisible) bottomUi.spectateSig = ''
      }
      if (spectateBarVisible) {
        const alivePeers = getAliveSameMapPeers(world)
        let targetIdx = 0
        for (let ai = 0; ai < alivePeers.length; ai++) {
          if (alivePeers[ai].pid === world.spectateTargetPid) {
            targetIdx = ai
            break
          }
        }
        const curPeer = alivePeers[targetIdx]
        const canSwitch = alivePeers.length > 1
        const showMenu = world.pvp.phase === 'none'
        const rawName = curPeer !== undefined && curPeer.name !== '' ? curPeer.name : '队友'
        const shortName = truncateDisplayName(rawName, 12)
        const idxTag = alivePeers.length > 1 ? ` (${targetIdx + 1}/${alivePeers.length})` : ''
        const keyTip = isMobile
          ? ''
          : isController
            ? canSwitch
              ? ' · 摇杆切/交互菜单'
              : ' · 按交互复活'
            : canSwitch
              ? ' · A/D切 F菜单'
              : ' · F复活/返回'
        const infoStr = `观战：${shortName}${idxTag}${keyTip}`
        const sSig = `${t.id}|${infoStr}|${canSwitch ? 1 : 0}|${showMenu ? 1 : 0}`
        if (sSig !== bottomUi.spectateSig) {
          bottomUi.spectateSig = sSig
          bottomUi.spectateFrame?.set(340, 574, 600, 54, t)
          if (bottomUi.spectateInfo) {
            bottomUi.spectateInfo.setRect(354, 578, 290, 46)
            bottomUi.spectateInfo.setText(infoStr)
            bottomUi.spectateInfo.setColor(t.text)
            bottomUi.spectateInfo.setOutline(themeTextOutline(t))
          }
          bottomUi.spectatePrevBtn?.setActive(canSwitch)
          bottomUi.spectateNextBtn?.setActive(canSwitch)
          bottomUi.spectateMenuBtn?.setActive(showMenu)
          if (canSwitch) {
            bottomUi.spectatePrevBtn?.style(t, 'secondary', 'idle', '< 上位', PX_FONT.CAPTION)
            bottomUi.spectateNextBtn?.style(t, 'secondary', 'idle', '下位 >', PX_FONT.CAPTION)
          }
          if (showMenu) {
            bottomUi.spectateMenuBtn?.style(t, 'gold', 'idle', '复活 / 返回', PX_FONT.CAPTION)
          }
        }
      }

      // 4f. 方案 A：左上角角色信息下方固定战斗播报标签（仅最新 1 条核心博弈词）
      const showCallout =
        world.combatCalloutTimer > 0 &&
        world.combatCalloutText !== '' &&
        !modalOpen &&
        !world.playerDead
      if (showCallout !== bottomUi.calloutVisible) {
        bottomUi.calloutVisible = showCallout
        bottomUi.calloutGroup?.setActive(showCallout)
        if (!showCallout) bottomUi.calloutSig = ''
      }
      if (showCallout) {
        const coY = showPartyRows ? 114 + Math.min(4, roster.length) * 34 + 6 : 116
        const coSig = `${coY}|${world.combatCalloutText}|${world.combatCalloutSub}|${world.combatCalloutTone}`
        if (coSig !== bottomUi.calloutSig) {
          bottomUi.calloutSig = coSig
          const coX = 12
          const coW = 248
          const coH = 34
          const tone = world.combatCalloutTone
          const rimCol: Rgba =
            tone === 'crimson'
              ? [244, 63, 94, 240]
              : tone === 'cyan'
                ? [56, 189, 248, 240]
                : tone === 'red'
                  ? [239, 68, 68, 240]
                  : [250, 204, 21, 240]
          const fillCol: Rgba =
            tone === 'red'
              ? [48, 16, 24, 226]
              : tone === 'crimson'
                ? [44, 18, 28, 226]
                : [16, 22, 36, 226]
          const titleCol: Rgba =
            tone === 'crimson'
              ? [255, 194, 206, 255]
              : tone === 'cyan'
                ? BRIGHT_CYAN
                : tone === 'red'
                  ? BRIGHT_RED
                  : BRIGHT_GOLD
          bottomUi.calloutOuter?.set(coX, coY, coW, coH, rimCol)
          bottomUi.calloutFill?.set(coX + 2, coY + 2, coW - 4, coH - 4, fillCol)
          bottomUi.calloutAccent?.set(coX + 2, coY + 2, 5, coH - 4, rimCol)
          if (bottomUi.calloutTitle) {
            bottomUi.calloutTitle.setRect(coX + 12, coY + 2, 106, coH - 4)
            bottomUi.calloutTitle.setText(world.combatCalloutText)
            bottomUi.calloutTitle.setColor(titleCol)
            bottomUi.calloutTitle.setOutline(PX_TEXT_SHADOW)
          }
          if (bottomUi.calloutSub) {
            bottomUi.calloutSub.setRect(coX + 114, coY + 2, coW - 124, coH - 4)
            bottomUi.calloutSub.setText(world.combatCalloutSub)
            bottomUi.calloutSub.setColor(PX_WHITE)
            bottomUi.calloutSub.setOutline(PX_TEXT_SHADOW)
          }
        }
      }

      // 4e. 场景交互提示框（PC 显示 [F] 按键 / 移动端显示 [点击] 按钮，点击均可触发交互）
      if (activeInteract === undefined) {
        if (interactUi.visible) {
          interactUi.visible = false
          interactUi.lastSig = ''
          interactUi.group?.setActive(false)
        }
        if (interactUi.click && interactUi.lastClickOn) {
          interactUi.lastClickOn = false
          interactUi.click.SetActive(false)
        }
      } else {
        const badgeStr = isMobile ? '点击' : getWorldActionHint(world, 'interact')
        const labelStr = activeInteract.label
        const badgeW = isMobile
          ? 48
          : Math.max(32, Math.ceil(measureTextDisplayUnits(badgeStr) * PX_FONT.CAPTION * 0.6) + 14)
        const labelW = Math.ceil(measureTextDisplayUnits(labelStr) * PX_FONT.SUB * 0.6) + 12
        const cardW = Math.max(176, Math.min(310, 12 + badgeW + 10 + labelW + 12))
        const cardH = 44
        const cardX = Math.round((CONFIG.SCREEN.WIDTH - cardW) * 0.5)
        const cardY = 556
        const sig = `${t.id}|${isMobile ? 1 : 0}|${badgeStr}|${labelStr}|${cardW}`
        if (!interactUi.visible || sig !== interactUi.lastSig) {
          interactUi.visible = true
          interactUi.lastSig = sig
          interactUi.group?.setActive(true)
          interactUi.frame?.set(cardX, cardY, cardW, cardH, t, t.header, t.headerShade)
          interactUi.badgeOuter?.set(cardX + 12, cardY + 8, badgeW, 28, BRIGHT_GOLD)
          interactUi.badgeFill?.set(
            cardX + 12 + PX_U,
            cardY + 8 + PX_U,
            badgeW - 2 * PX_U,
            28 - 2 * PX_U,
            [42, 34, 18, 245]
          )
          if (interactUi.badgeText) {
            interactUi.badgeText.setRect(cardX + 12, cardY + 8, badgeW, 28)
            interactUi.badgeText.setText(badgeStr)
            interactUi.badgeText.setColor(BRIGHT_GOLD)
            interactUi.badgeText.setOutline(PX_TEXT_SHADOW)
          }
          if (interactUi.labelText) {
            interactUi.labelText.setRect(
              cardX + 12 + badgeW + 10,
              cardY + 6,
              cardW - 12 - badgeW - 22,
              32
            )
            interactUi.labelText.setText(labelStr)
            interactUi.labelText.setColor(PX_WHITE)
            interactUi.labelText.setOutline(PX_TEXT_SHADOW)
          }
          if (interactUi.click) {
            setBoxRect(interactUi.click, cardX, cardY, cardW, cardH)
          }
        }
        if (interactUi.click && !interactUi.lastClickOn) {
          interactUi.lastClickOn = true
          interactUi.click.SetActive(true)
        }
      }

      // 5. 右下角 PC 统一快捷栏 [1][2][3][4][Q]
      const showPcSkills = !isMobile
      if (showPcSkills !== hotbarUi.visible) {
        hotbarUi.visible = showPcSkills
        hotbarUi.group?.setActive(showPcSkills)
        if (!showPcSkills) {
          for (let hi = 0; hi < hotbarUi.slots.length; hi++) {
            const sl = hotbarUi.slots[hi]
            sl.lastSig = ''
            if (sl.click && sl.lastClickOn) {
              sl.lastClickOn = false
              sl.click.SetActive(false)
            }
          }
        }
      }

      const safeHid: HeroId = isHeroId(p.heroId) ? p.heroId : 'tartaglia'
      const heroSkillCatalog = getHeroSkillCatalog(safeHid)
      let skillCatalogEntry: HeroSkillCatalogEntry | undefined
      let ultCatalogEntry: HeroSkillCatalogEntry | undefined
      for (let ci = 0; ci < heroSkillCatalog.length; ci++) {
        const kp = heroSkillCatalog[ci].keyPattern
        if (skillCatalogEntry === undefined && (kp === 'skill' || kp === 'skill_hold')) {
          skillCatalogEntry = heroSkillCatalog[ci]
        }
        if (ultCatalogEntry === undefined && kp === 'ult') {
          ultCatalogEntry = heroSkillCatalog[ci]
        }
      }
      const inUlt =
        p.actionState === 'ult' || p.actionState === 'burst_bow' || p.actionState === 'burst_melee'

      let localHeldOrb: SmashOrbKind | '' = ''
      let localBuffSec = 0
      if (inArenaBattle && localArenaFighter !== undefined) {
        localHeldOrb = localArenaFighter.heldOrb
        localBuffSec = Math.max(localArenaFighter.galeBuffTimer, localArenaFighter.nectarBuffTimer)
      }

      if (showPcSkills) {
        const showItemSlot = localHeldOrb !== ''
        for (let hi = 0; hi < hotbarUi.slots.length; hi++) {
          const sl = hotbarUi.slots[hi]
          const spec = sl.spec
          const actId = spec.id
          const slotVisible = actId !== 'item' || showItemSlot
          if (slotVisible !== sl.lastVisible) {
            sl.lastVisible = slotVisible
            sl.disc?.SetActive(slotVisible)
            sl.ring?.SetActive(slotVisible)
            sl.icon?.SetActive(slotVisible)
            sl.keyOut.setActive(slotVisible)
            sl.keyFill.setActive(slotVisible)
            sl.keyText.setActive(slotVisible)
            if (!slotVisible) {
              sl.glow?.SetActive(false)
              sl.chargeRing?.SetActive(false)
              sl.cdText.setActive(false)
              if (sl.click && sl.lastClickOn) {
                sl.lastClickOn = false
                sl.click.SetActive(false)
              }
              sl.lastSig = ''
              sl.lastChargeRatio = -1
            }
          }
          if (!slotVisible) continue

          const keyHint = getWorldActionHint(world, actId === 'item' ? 'interact' : actId)
          const canClick = !modalOpen
          if (sl.click && canClick !== sl.lastClickOn) {
            sl.lastClickOn = canClick
            sl.click.SetActive(canClick)
          }

          let iconId = 0
          let glyph = ''
          let active = false
          let highlighted = false
          let muted = false
          let badge = ''
          let badgeTint: Rgba = PX_WHITE

          if (actId === 'skill') {
            iconId = skillCatalogEntry?.iconId ?? HERO_HUD_ICON_IDS.WAVE
            glyph = skillCatalogEntry?.glyph ?? 'E'
            active = heroHud.inSkill
            highlighted = heroHud.skillHighlighted === true
            muted = heroHud.skillCd > 0.05 && !active
            if (heroHud.skillCd > 0.05) {
              badge = `${heroHud.skillCd.toFixed(1)}`
            }
          } else if (actId === 'ult') {
            iconId = ultCatalogEntry?.iconId ?? HERO_HUD_ICON_IDS.ULT
            glyph = ultCatalogEntry?.glyph ?? '爆'
            active = inUlt
            highlighted = !inUlt && spReady
            muted = !spReady && !inUlt
            if (sl.chargeRing) {
              const wantCharge = !spReady && !inUlt && spRatio > 0.01
              if (wantCharge) {
                if (Math.abs(spRatio - sl.lastChargeRatio) > 0.008) {
                  sl.lastChargeRatio = spRatio
                  sl.chargeRing.SetFillRadial360?.(spRatio)
                }
                sl.chargeRing.SetActive(true)
              } else if (sl.lastChargeRatio !== -1) {
                sl.lastChargeRatio = -1
                sl.chargeRing.SetActive(false)
              }
            }
          } else {
            active = false
            if (localHeldOrb !== '') {
              highlighted = true
              muted = false
              iconId =
                localHeldOrb === 'gale'
                  ? HERO_HUD_ICON_IDS.WAVE
                  : localHeldOrb === 'nectar'
                    ? HERO_HUD_ICON_IDS.SHIELD
                    : HERO_HUD_ICON_IDS.BOLT
              glyph =
                localHeldOrb === 'bomb'
                  ? '弹'
                  : localHeldOrb === 'lance'
                    ? '矛'
                    : localHeldOrb === 'gale'
                      ? '风'
                      : '泉'
              badge = getSmashOrbShortVerb(localHeldOrb)
              badgeTint = BRIGHT_GOLD
            } else {
              iconId = HERO_HUD_ICON_IDS.WAVE
              glyph = '效'
              active = true
              muted = false
              badge = `${localBuffSec.toFixed(1)}`
              badgeTint = BRIGHT_MINT
            }
          }

          const sig = `${actId}|${iconId}|${glyph}|${active ? 1 : 0}|${highlighted ? 1 : 0}|${muted ? 1 : 0}|${badge}|${keyHint}`
          if (sig === sl.lastSig) continue
          sl.lastSig = sig

          const showGlow = active || highlighted
          if (sl.glow) {
            sl.glow.SetActive(showGlow)
            if (showGlow) {
              const gCol = active ? hotbarUi.cGlowCyan : hotbarUi.cGlowGold
              if (gCol) sl.glow.SetTint(gCol)
            }
          }
          if (sl.disc) {
            const dCol =
              actId === 'ult' && highlighted
                ? hotbarUi.cDiscHighlight
                : !muted
                  ? hotbarUi.cDiscReady
                  : hotbarUi.cDiscMuted
            if (dCol) sl.disc.SetTint(dCol)
          }
          if (sl.ring) {
            const rCol = active
              ? hotbarUi.cRingActive
              : highlighted
                ? hotbarUi.cRingHighlight
                : !muted
                  ? hotbarUi.cRingReady
                  : hotbarUi.cRingMuted
            if (rCol) sl.ring.SetTint(rCol)
          }
          if (sl.icon) {
            const iCol = active
              ? hotbarUi.cIconActive
              : !muted
                ? hotbarUi.cIconReady
                : hotbarUi.cIconMuted
            if (iCol) {
              sl.icon.SetSprite(iconId, iCol, glyph)
              sl.icon.SetTint(iCol)
            }
          }

          const keyW = Math.max(26, estimateTextWidth(keyHint, PX_FONT.BADGE) + 12)
          const keyX = Math.round(spec.cx - keyW * 0.5)
          const keyY = Math.round(spec.cy + spec.size * 0.5 - 6)
          sl.keyOut.set(keyX - 1, keyY - 1, keyW + 2, 18, KEYCAP_RIM)
          sl.keyFill.set(keyX, keyY, keyW, 16, !muted ? KEYCAP_WHITE_BG : KEYCAP_WHITE_MUTED)
          sl.keyText.setRect(keyX, keyY - 2, keyW, 20)
          sl.keyText.setText(keyHint)
          sl.keyText.setColor(!muted ? KEYCAP_TXT_DARK : KEYCAP_TXT_MUTED)
          sl.keyText.setOutline(undefined)

          sl.cdText.setActive(badge !== '')
          if (badge !== '') {
            const cdY = spec.cy - 12
            sl.cdText.setRect(spec.cx - spec.size * 0.5, cdY, spec.size, 24)
            sl.cdText.setText(badge)
            sl.cdText.setColor(badgeTint)
            sl.cdText.setOutline(PX_TEXT_SHADOW)
          }
        }
      }

      // 5.3 右下角技能悬停详情 Popup
      let hoverEntry: HeroSkillCatalogEntry | undefined
      let hoverActionId: BindableActionId = 'ult'
      let itemHoverActive = false
      if (!showPcSkills || modalOpen || isController) {
        hotbarUi.hoveredSlot = ''
      } else if (hotbarUi.hoveredSlot !== '') {
        const hs = hotbarUi.hoveredSlot
        if (hs === 'item') {
          itemHoverActive = true
          hoverActionId = 'interact'
        } else {
          const matchPattern = hs
          for (let ci = 0; ci < heroSkillCatalog.length; ci++) {
            const kp = heroSkillCatalog[ci].keyPattern
            if (kp === matchPattern || (hs === 'skill' && kp === 'skill_hold')) {
              hoverEntry = heroSkillCatalog[ci]
              break
            }
          }
          hoverActionId = hs
        }
      }

      const showPopup = hoverEntry !== undefined || itemHoverActive
      if (showPopup !== hotbarUi.popupVisible) {
        hotbarUi.popupVisible = showPopup
        hotbarUi.popupGroup?.setActive(showPopup)
        if (!showPopup) hotbarUi.popupSig = ''
      }
      if (showPopup) {
        const keyHint = getWorldActionHint(world, hoverActionId)
        const titleTxt = itemHoverActive
          ? localHeldOrb !== ''
            ? `${getSmashOrbLabel(localHeldOrb)}  [${keyHint}]`
            : `主动道具 / 交互  [${keyHint}]`
          : `${hoverEntry!.name}  [${keyHint}]`
        const metaRaw = itemHoverActive
          ? localHeldOrb !== ''
            ? '已拾取并激活随身特效 · 点击或按键释放'
            : '战场主动道具槽 · 拾取炎弹/雷矛/狂风/圣泉后可用'
          : formatSkillMultiplier(safeHid, hoverEntry!).detailMult
        const descRaw = itemHoverActive
          ? localHeldOrb !== ''
            ? getSmashOrbDetailDesc(localHeldOrb)
            : '在乱斗/抢点地图中拾取刷新道具球，按 F 或点此槽可抛投炎弹、射雷矛、解放狂风或饮圣泉！'
          : hoverEntry!.detail
        const pSig = `${t.id}|${safeHid}|${itemHoverActive ? `item_${localHeldOrb}` : hoverEntry!.id}|${keyHint}`
        if (pSig !== hotbarUi.popupSig) {
          hotbarUi.popupSig = pSig
          const popupW = 380
          const popupInnerW = popupW - 28
          const popupX = HOTBAR_RIGHT_X - popupW
          const metaFit = fitWrappedText(
            metaRaw,
            popupInnerW,
            52,
            PX_FONT.CAPTION,
            PX_FONT.BADGE,
            2
          )
          const metaLines = metaFit.text.split('\n').length
          const metaH = Math.max(24, metaLines * Math.ceil(metaFit.fontSize * 1.38) + 6)
          const descFit = fitWrappedText(
            descRaw,
            popupInnerW,
            140,
            PX_FONT.CAPTION,
            PX_FONT.BADGE,
            2
          )
          const descLines = descFit.text.split('\n').length
          const descH = Math.max(28, descLines * Math.ceil(descFit.fontSize * 1.38) + 8)
          const titleYOff = 10
          const titleH = 26
          const metaYOff = titleYOff + titleH + 2
          const descYOff = metaYOff + metaH + 4
          const popupH = Math.ceil((descYOff + descH + 12) / 2) * 2
          const popupY = HOTBAR_TOP_Y - popupH - 10
          const ol = themeTextOutline(t)

          hotbarUi.popupFrame?.set(popupX, popupY, popupW, popupH, t)
          if (hotbarUi.popupTitle) {
            hotbarUi.popupTitle.setRect(popupX + 14, popupY + titleYOff, popupInnerW, titleH)
            hotbarUi.popupTitle.setText(titleTxt)
            hotbarUi.popupTitle.setColor(t.text)
            hotbarUi.popupTitle.setOutline(ol)
          }
          if (hotbarUi.popupMeta) {
            hotbarUi.popupMeta.setRect(popupX + 14, popupY + metaYOff, popupInnerW, metaH)
            hotbarUi.popupMeta.setFontSize(metaFit.fontSize)
            hotbarUi.popupMeta.setText(metaFit.text)
            hotbarUi.popupMeta.setColor(STATUS_COLOR.info)
            hotbarUi.popupMeta.setOutline(ol)
          }
          if (hotbarUi.popupDesc) {
            hotbarUi.popupDesc.setRect(popupX + 14, popupY + descYOff, popupInnerW, descH)
            hotbarUi.popupDesc.setFontSize(descFit.fontSize)
            hotbarUi.popupDesc.setText(descFit.text)
            hotbarUi.popupDesc.setColor(t.sub)
            hotbarUi.popupDesc.setOutline(ol)
          }
        }
      }

      // 5.5 ~ 9 子视图刷新
      mobileControls.render(world, isMobile, modalOpen, heroHud, inUlt, spReady, spRatio)
      charPanelView.render(world, isMobile, isController, isKb)
      heroPanelView.render(world, isMobile, isController)
      settingsView.render(world, isMobile, isController, isKb)
      smashView.render(world)
      pvpView.render(world)
      toastDialog.render(world)
    }
  }
}
