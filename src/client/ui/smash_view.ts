/**
 * 悬崖击飞大乱斗（Cliff Smash Brawl）与「奇趣游艺大厅」独立像素 UI 视图
 *
 * 包含四部分：
 * 1. 城镇「奇趣游艺大厅」小游戏统一入口弹窗（hubUi）
 * 2. 乱斗大厅（对局配置 / 玩法与击飞规则 双页签）与局内 [规则] 暂停浮层（modalUi）
 * 3. 局内顶部全员 Smash 战况栏 + [规则]/[重开]/[大厅] 快捷按钮 + 倒计时/KO 横幅（hudUi）
 * 4. 对局结束结算战报弹窗（复用 modalUi）
 */

import type { ClientUIBaseControl, CursorEventType } from 'genshin-ts/runtime/lua'

import { getHeroProto, PLAYABLE_HERO_IDS } from '../characters/index'
import { MAPS } from '../maps'
import type { Rgba } from '../maps/types'
import { KOTH_MATCH, KOTH_RULE_SECTIONS, KOTH_ZONES } from '../world/smash/koth_rules'
import {
  ARENA_MAP_ROLL_SEC,
  formatMatchClock,
  formatSmashStocks,
  getMatchPaceStage,
  getSmashKnockTier,
  isArenaBattleMapId,
  KOTH_ARENA_MAP_ID,
  SMASH_ARENA_MAP_ID,
  SMASH_MATCH,
  SMASH_PREP_MAP_ID,
  SMASH_RULE_SECTIONS
} from '../world/smash/smash_rules'
import {
  getSmashControllerName,
  getSmashHumanPids,
  getSmashStartBlockReason,
  isSmashController
} from '../world/smash/smash_runtime'
import type { SmashPanelAction } from '../world/smash/smash_types'
import type { MapleWorld } from '../world/types'
import { fitWrappedText, truncateDisplayName } from '../world/utils'
import {
  createArenaLobbyRows,
  hideArenaLobbyRows,
  renderArenaLobbyRows,
  TEAM_BLUE_CARD_BG,
  TEAM_BLUE_FILL,
  TEAM_RED_CARD_BG,
  TEAM_RED_FILL,
  type ArenaLobbyRowHandle
} from './arena_lobby_ui'
import { getHeroPxPortrait } from './pixel_icons'
import {
  PX_U,
  type PixelKit,
  type PxBackdrop,
  type PxButton,
  type PxFrame,
  type PxGroup,
  type PxItemSlot,
  type PxPanel,
  type PxRect,
  type PxRowCard,
  type PxTab,
  type PxTag,
  type PxText
} from './pixel_kit'
import { setBoxRect, type ClickableControl, type HoverController } from './ui_kit'
import {
  PX_FONT,
  PX_TEXT_SHADOW,
  PX_WHITE,
  resolveUiTheme,
  STATUS_COLOR,
  themeTextOutline,
  type PxButtonTone,
  type UiTheme
} from './ui_theme'

export interface SmashViewCallbacks {
  onSmashAction(this: void, action: SmashPanelAction): void
}

type SmashCursorBinder = (
  this: void,
  control: ClickableControl,
  event: CursorEventType,
  callback: (this: void) => void
) => void

export interface SmashView {
  init(
    this: void,
    pk: PixelKit,
    topCenterRoot: ClientUIBaseControl,
    modalLayer: ClientUIBaseControl,
    bindCursor: SmashCursorBinder,
    topHover: HoverController | undefined,
    modalHover: HoverController | undefined,
    callbacks: SmashViewCallbacks
  ): void
  render(this: void, world: MapleWorld): void
}

const HUB_X = 250
const HUB_Y = 104
const HUB_W = 780
const HUB_H = 420

const MODAL_X = 210
const MODAL_Y = 74
const MODAL_W = 860
const MODAL_H = 548
const MODAL_CX = MODAL_X + 24
const MODAL_CW = MODAL_W - 48

const MAX_FIGHTERS = 4
const MAX_RULE_SECTIONS = 4
const MAX_THUMB_RECTS = 72
const ROLL_SETTLE_SEC = 2.4

const KNOCK_COLOR_SAFE: Rgba = [244, 248, 255, 255]
const KNOCK_COLOR_WARN: Rgba = [250, 204, 21, 255]
const KNOCK_COLOR_DANGER: Rgba = [251, 146, 60, 255]
const KNOCK_COLOR_LETHAL: Rgba = [248, 82, 82, 255]
const CYAN_SOFT: Rgba = [168, 236, 255, 255]
const CARD_BG_PLAYER: Rgba = [24, 42, 68, 236]
const CARD_BG_AI: Rgba = [28, 32, 48, 230]
const CARD_BG_DEAD: Rgba = [22, 22, 30, 180]

function knockColorByPct(pct: number): Rgba {
  const tier = getSmashKnockTier(pct)
  if (tier === 'lethal') return KNOCK_COLOR_LETHAL
  if (tier === 'danger') return KNOCK_COLOR_DANGER
  if (tier === 'warn') return KNOCK_COLOR_WARN
  return KNOCK_COLOR_SAFE
}

interface SmashBtnSlot {
  readonly btn: PxButton
  action: SmashPanelAction
  hasAction: boolean
  visible: boolean
}

interface HudFighterCard {
  readonly frame: PxFrame
  readonly nameText: PxText
  readonly pctText: PxText
  readonly hpTrack: PxRect
  readonly hpFill: PxRect
  readonly stockText: PxText
  readonly metaText: PxText
  visible: boolean
}

interface KothZoneSlotHandle {
  readonly border: PxRect
  readonly bg: PxRect
  readonly codeText: PxText
  readonly subText: PxText
}

interface RuleSectionHandle {
  readonly box: PxRect
  readonly title: PxText
  readonly body: PxText
  visible: boolean
}

interface MatchEndRowHandle {
  readonly card: PxRowCard
  readonly slot: PxItemSlot
  readonly tag: PxTag
  readonly statText: PxText
  visible: boolean
}

interface MapRollCardHandle {
  readonly mapId: string
  readonly modeLabel: string
  readonly descText: string
  readonly border: PxRect
  readonly bg: PxRect
  readonly vpFrame: PxRect
  readonly thumbRects: PxRect[]
  readonly title: PxText
  readonly modeTag: PxTag
  readonly desc: PxText
  readonly stateTag: PxTag
  readonly click?: ClickableControl
  clickOn: boolean
}

function renderMapThumbnail(
  rc: MapRollCardHandle,
  mData: NonNullable<(typeof MAPS)[string]>,
  vx: number,
  vy: number,
  vw: number,
  vh: number
): void {
  let cursor = 0
  const push = (x: number, y: number, w: number, h: number, col: Rgba): void => {
    if (cursor >= rc.thumbRects.length || w <= 0 || h <= 0) return
    const rect = rc.thumbRects[cursor]
    cursor += 1
    rect.setActive(true)
    rect.set(Math.round(x), Math.round(y), Math.round(w), Math.round(h), col)
  }

  const mt = mData.theme
  const isSmash = mData.id === SMASH_ARENA_MAP_ID
  const mw = Math.max(1, mData.width)
  const mh = Math.max(1, mData.height)

  // 1. 6 段平滑渐变天空
  let bandY = vy
  for (let sb = 0; sb < 6; sb++) {
    const nextY = sb === 5 ? vy + vh : vy + Math.round(((sb + 1) * vh) / 6)
    push(vx, bandY, vw, nextY - bandY, mt.sky[sb])
    bandY = nextY
  }

  // 2. 远景天象、山峦/洞窟剪影与氛围薄雾
  if (isSmash) {
    // 苍风星月光晕（右上角）
    const sunX = vx + vw - 70
    const sunY = vy + 24
    push(sunX - 20, sunY - 20, 40, 40, mt.sunHalo2)
    push(sunX - 12, sunY - 12, 24, 24, mt.sunHalo1)
    push(sunX - 6, sunY - 6, 12, 12, mt.sunCore)

    // 远景浮岛轮廓剪影
    push(vx + 24, vy + vh - 46, 56, 18, mt.farHill)
    push(vx + 24, vy + vh - 46, 56, 2, mt.farHillHi)
    push(vx + vw - 86, vy + vh - 52, 62, 22, mt.farHill)
    push(vx + vw - 86, vy + vh - 52, 62, 2, mt.farHillHi)

    // 高空云絮
    push(vx + 46, vy + 22, 42, 7, mt.cloud)
    push(vx + 54, vy + 18, 24, 5, mt.cloud)
    push(vx + 150, vy + 14, 54, 6, mt.cloudShadow)
    push(vx + 162, vy + 11, 28, 4, mt.cloud)

    // 底部深渊薄雾
    push(vx, vy + vh - 26, vw, 26, mt.mist)
    push(vx, vy + vh - 12, vw, 12, [153, 246, 228, 30])
  } else {
    // 矿洞顶部岩层与倒垂钟乳石
    push(vx, vy, vw, 9, mt.groundDark)
    const stalX = [34, 96, 168, 250, 318]
    const stalH = [16, 11, 20, 13, 17]
    for (let si = 0; si < stalX.length; si++) {
      push(vx + stalX[si], vy + 9, 10, stalH[si], mt.midHill)
      push(vx + stalX[si] + 2, vy + 9 + stalH[si], 6, 6, mt.farHill)
    }

    // 中上琥珀晶洞光晕
    const glowX = vx + Math.round(vw * 0.5)
    const glowY = vy + 28
    push(glowX - 38, glowY - 14, 76, 28, mt.sunHalo2)
    push(glowX - 20, glowY - 9, 40, 18, mt.sunHalo1)
    push(glowX - 5, glowY - 5, 10, 10, mt.sunCore)

    // 远景晶簇柱影
    push(vx + 54, vy + vh - 58, 12, 34, mt.farHill)
    push(vx + 58, vy + vh - 64, 4, 10, [167, 139, 250, 150])
    push(vx + vw - 68, vy + vh - 62, 14, 38, mt.farHill)
    push(vx + vw - 63, vy + vh - 70, 5, 12, [167, 139, 250, 150])

    // 底部晶雾
    push(vx, vy + vh - 26, vw, 26, mt.mist)

    // A/B/C 三大矿点金柱光束
    for (let mc = 0; mc < 3; mc++) {
      const kz = KOTH_ZONES[mc]
      const zx = vx + Math.round((kz.x / mw) * vw)
      const zy = vy + Math.round((kz.y / mh) * vh)
      const zw = Math.max(12, Math.round((kz.w / mw) * vw))
      const zh = Math.max(10, Math.round((kz.h / mh) * vh))
      push(zx + 4, zy - 6, zw - 8, zh + 6, [250, 204, 21, 36])
      push(zx + Math.floor(zw * 0.5) - 1, zy - 10, 2, zh + 10, [253, 224, 132, 160])
      push(zx, zy + zh - 3, zw, 3, [250, 204, 21, 220])
    }
  }

  // 3. 立体像素地形与浮空跳台
  for (let pl = 0; pl < mData.platforms.length; pl++) {
    const plat = mData.platforms[pl]
    const px = vx + Math.round((plat.x / mw) * vw)
    const py = vy + Math.round((plat.y / mh) * vh)
    const pw = Math.max(10, Math.round((plat.w / mw) * vw))
    const maxH = Math.max(4, vy + vh - py)
    if (!plat.oneWay) {
      if (isSmash) {
        // 主浮岛：表面草/石顶面 + 倒锥浮空岩底 + 嵌合符文晶核
        const rockH = Math.min(maxH, 24)
        push(px + 2, py + 4, pw - 4, Math.min(10, Math.max(2, rockH - 4)), mt.groundBody)
        push(px + Math.round(pw * 0.14), py + 11, Math.round(pw * 0.72), 8, mt.groundDark)
        push(px + Math.round(pw * 0.3), py + 17, Math.round(pw * 0.4), 6, mt.groundDark)
        push(px + Math.round(pw * 0.5) - 4, py + 7, 8, 8, [94, 248, 218, 195])
        push(px, py + 2, pw, 4, mt.groundTop)
        push(px + 1, py, pw - 2, 2, mt.groundTopHi)
      } else {
        // 矿坑主底盘：岩层主体 + 深色基岩 + 闪烁金晶矿脉
        const floorH = Math.max(12, maxH)
        push(px, py + 4, pw, floorH - 4, mt.groundBody)
        push(px, py + Math.round(floorH * 0.55), pw, Math.ceil(floorH * 0.45), mt.groundDark)
        push(px + 42, py + 10, 5, 3, mt.particle)
        push(px + Math.round(pw * 0.5) - 3, py + 12, 6, 3, mt.particle)
        push(px + pw - 56, py + 9, 5, 3, mt.particle)
        push(px, py + 2, pw, 4, mt.groundTop)
        push(px + 1, py, pw - 2, 2, mt.groundTopHi)
      }
    } else {
      // 浮空跳台：底阴影 + 平台主体 + 顶边高光
      push(px + 1, py + 3, pw - 2, Math.min(3, maxH), mt.platDark)
      push(px, py + 1, pw, Math.min(3, maxH), mt.platTop)
      push(px + 1, py, pw - 2, 1, mt.platHi)
    }
  }

  // 4. 前景点缀（弹簧垫 / 危险角落标 / 共振晶簇与光尘）
  if (isSmash) {
    // 4 个四角深渊警戒折线（轻盈替代大红边）
    const warnCol: Rgba = [248, 82, 82, 175]
    push(vx + 4, vy + 4, 14, 2, warnCol)
    push(vx + 4, vy + 4, 2, 12, warnCol)
    push(vx + vw - 18, vy + 4, 14, 2, warnCol)
    push(vx + vw - 6, vy + 4, 2, 12, warnCol)
    push(vx + 4, vy + vh - 6, 14, 2, warnCol)
    push(vx + 4, vy + vh - 16, 2, 10, warnCol)
    push(vx + vw - 18, vy + vh - 6, 14, 2, warnCol)
    push(vx + vw - 6, vy + vh - 16, 2, 10, warnCol)

    // 弹簧垫金点与流风微粒
    const mainY = vy + Math.round((630 / mh) * vh) - 2
    const sideY = vy + Math.round((550 / mh) * vh) - 2
    push(vx + Math.round((890 / mw) * vw), mainY, 6, 2, [250, 204, 21, 240])
    push(vx + Math.round((1670 / mw) * vw) - 6, mainY, 6, 2, [250, 204, 21, 240])
    push(vx + Math.round((560 / mw) * vw) - 3, sideY, 6, 2, [250, 204, 21, 240])
    push(vx + Math.round((2000 / mw) * vw) - 3, sideY, 6, 2, [250, 204, 21, 240])
    push(vx + 92, vy + 48, 2, 2, mt.particle)
    push(vx + 244, vy + 36, 2, 2, mt.particle)
  } else {
    // 中央矿点晶柱亮芯与漂浮晶尘
    const midX = vx + Math.round((1200 / mw) * vw)
    const midY = vy + Math.round((480 / mh) * vh)
    push(midX - 3, midY - 12, 6, 12, [192, 132, 252, 235])
    push(midX - 1, midY - 14, 2, 10, [253, 224, 132, 245])
    push(vx + 72, vy + 52, 2, 2, mt.particle)
    push(vx + 286, vy + 44, 2, 2, mt.particle)
  }

  for (let r = cursor; r < rc.thumbRects.length; r++) {
    rc.thumbRects[r].setActive(false)
  }
}

export function createSmashView(): SmashView {
  // 1. 城镇「奇趣游艺大厅」弹窗
  const hubUi: {
    group?: PxGroup
    backdrop?: PxBackdrop
    panel?: PxPanel
    rows: Array<{
      readonly card: PxRowCard
      readonly tag: PxTag
      readonly btn: PxButton
      visible: boolean
    }>
    visible: boolean
    lastSig: string
  } = {
    rows: [],
    visible: false,
    lastSig: ''
  }

  // 2. 局内顶部 Smash 战况栏 + 对称红蓝比分进度条 + A/B/C 三点状态 + 阶段大横幅
  const hudUi: {
    group?: PxGroup
    topFrame?: PxFrame
    titleText?: PxText
    scoreGroup?: PxGroup
    redBadgeBg?: PxRect
    redScoreText?: PxText
    redBarOut?: PxRect
    redBarTrack?: PxRect
    redBarFill?: PxRect
    redBarHi?: PxRect
    clockBg?: PxRect
    clockText?: PxText
    paceBadgeText?: PxText
    blueBarOut?: PxRect
    blueBarTrack?: PxRect
    blueBarFill?: PxRect
    blueBarHi?: PxRect
    blueBadgeBg?: PxRect
    blueScoreText?: PxText
    scoreVisible: boolean
    zoneGroup?: PxGroup
    zoneSlots: KothZoneSlotHandle[]
    zoneVisible: boolean
    cards: HudFighterCard[]
    btns: SmashBtnSlot[]
    koTag?: PxTag
    koVisible: boolean
    phaseBannerGroup?: PxGroup
    phaseBannerFrame?: PxFrame
    phaseBannerTitle?: PxText
    phaseBannerSub?: PxText
    phaseBannerVisible: boolean
    cdGroup?: PxGroup
    cdFrame?: PxFrame
    cdTitle?: PxText
    cdSub?: PxText
    cdVisible: boolean
    visible: boolean
    lastSig: string
  } = {
    scoreVisible: false,
    zoneSlots: [],
    zoneVisible: false,
    cards: [],
    btns: [],
    koVisible: false,
    phaseBannerVisible: false,
    cdVisible: false,
    visible: false,
    lastSig: ''
  }

  // 3. 乱斗大厅 / 规则 / 结算战报 统一模态弹窗
  const modalUi: {
    group?: PxGroup
    backdrop?: PxBackdrop
    panel?: PxPanel
    tabs: Array<{ readonly tab: PxTab; action: SmashPanelAction; visible: boolean }>
    configLabels: PxText[]
    configVisible: boolean
    lobbySubBg?: PxRect
    lobbySubText?: PxText
    lobbyRows: ArenaLobbyRowHandle[]
    lobbyVisible: boolean
    ruleSections: RuleSectionHandle[]
    rollGroup?: PxGroup
    rollStatusBg?: PxRect
    rollStatusText?: PxText
    rollCards: MapRollCardHandle[]
    rollVisible: boolean
    lastRollIdx: number
    lastRollSettled: boolean
    endRows: MatchEndRowHandle[]
    btns: SmashBtnSlot[]
    visible: boolean
    lastSig: string
  } = {
    tabs: [],
    configLabels: [],
    configVisible: false,
    lobbyRows: [],
    lobbyVisible: false,
    ruleSections: [],
    rollCards: [],
    rollVisible: false,
    lastRollIdx: -1,
    lastRollSettled: false,
    endRows: [],
    btns: [],
    visible: false,
    lastSig: ''
  }

  function setBtnSlot(
    slot: SmashBtnSlot,
    t: UiTheme,
    show: boolean,
    tone: PxButtonTone,
    label: string,
    action: SmashPanelAction,
    selected = false,
    fontSize: number = PX_FONT.BADGE
  ): void {
    slot.action = action
    slot.hasAction = show
    if (show !== slot.visible) {
      slot.visible = show
      slot.btn.setActive(show)
    }
    if (show) {
      slot.btn.style(t, tone, selected ? 'selected' : 'idle', label, fontSize)
    }
  }

  return {
    init(
      pk: PixelKit,
      topCenterRoot: ClientUIBaseControl,
      modalLayer: ClientUIBaseControl,
      bindCursor: SmashCursorBinder,
      topHover: HoverController | undefined,
      modalHover: HoverController | undefined,
      callbacks: SmashViewCallbacks
    ): void {
      // ---- 1. 奇趣游艺大厅弹窗 ----
      const hG = pk.group(modalLayer, 'PxSmashHubRoot')
      const hP = hG.ctrl ?? modalLayer
      hubUi.group = hG
      hubUi.backdrop = pk.backdrop(hP, 'PxSmashHubBackdrop')
      hubUi.backdrop.setActive(true)
      hubUi.panel = pk.panel(hP, 'PxSmashHubPanel', bindCursor, modalHover, () => {
        callbacks.onSmashAction({ type: 'close_hub' })
      })
      hubUi.panel.setActive(true)

      for (let i = 0; i < 2; i++) {
        const rowIdx = i
        const card = pk.rowCard(hP, `PxSmashHubRow${rowIdx}`)
        const tag = pk.tag(hP, `PxSmashHubTag${rowIdx}`)
        const btn = pk.button(hP, `PxSmashHubBtn${rowIdx}`, bindCursor, modalHover, () => {
          if (rowIdx === 0) callbacks.onSmashAction({ type: 'enter_smash' })
        })
        card.setActive(false)
        tag.setActive(false)
        btn.setActive(false)
        hubUi.rows.push({ card, tag, btn, visible: false })
      }
      hG.setActive(false)

      // ---- 2. 局内顶部 Smash 战况栏 ----
      const topG = pk.group(topCenterRoot, 'PxSmashHudRoot')
      const topP = topG.ctrl ?? topCenterRoot
      hudUi.group = topG
      hudUi.topFrame = pk.frame(topP, 'PxSmashHudTopFrame')
      hudUi.topFrame.setActive(true)
      hudUi.titleText = pk.text(topP, 'PxSmashHudTitle', PX_FONT.CAPTION, 'center', 'middle')
      hudUi.titleText.setActive(true)

      const scG = pk.group(topP, 'PxSmashScoreRoot')
      const scP = scG.ctrl ?? topP
      hudUi.scoreGroup = scG
      hudUi.redBadgeBg = pk.rect(scP, 'PxSmashRedBadge')
      hudUi.redScoreText = pk.text(scP, 'PxSmashRedScore', PX_FONT.SUB, 'center', 'middle')
      hudUi.redBarOut = pk.rect(scP, 'PxSmashRedBarO')
      hudUi.redBarTrack = pk.rect(scP, 'PxSmashRedBarTr')
      hudUi.redBarFill = pk.rect(scP, 'PxSmashRedBarF')
      hudUi.redBarHi = pk.rect(scP, 'PxSmashRedBarH')
      hudUi.clockBg = pk.rect(scP, 'PxSmashClockBg')
      hudUi.clockText = pk.text(scP, 'PxSmashClockTxt', PX_FONT.HEAD, 'center', 'middle')
      hudUi.paceBadgeText = pk.text(scP, 'PxSmashPaceBadge', PX_FONT.BADGE, 'center', 'middle')
      hudUi.blueBarOut = pk.rect(scP, 'PxSmashBlueBarO')
      hudUi.blueBarTrack = pk.rect(scP, 'PxSmashBlueBarTr')
      hudUi.blueBarFill = pk.rect(scP, 'PxSmashBlueBarF')
      hudUi.blueBarHi = pk.rect(scP, 'PxSmashBlueBarH')
      hudUi.blueBadgeBg = pk.rect(scP, 'PxSmashBlueBadge')
      hudUi.blueScoreText = pk.text(scP, 'PxSmashBlueScore', PX_FONT.SUB, 'center', 'middle')
      hudUi.redBadgeBg.setActive(true)
      hudUi.redScoreText.setActive(true)
      hudUi.redBarOut.setActive(true)
      hudUi.redBarTrack.setActive(true)
      hudUi.redBarFill.setActive(true)
      hudUi.redBarHi.setActive(true)
      hudUi.clockBg.setActive(true)
      hudUi.clockText.setActive(true)
      hudUi.paceBadgeText.setActive(true)
      hudUi.blueBarOut.setActive(true)
      hudUi.blueBarTrack.setActive(true)
      hudUi.blueBarFill.setActive(true)
      hudUi.blueBarHi.setActive(true)
      hudUi.blueBadgeBg.setActive(true)
      hudUi.blueScoreText.setActive(true)
      scG.setActive(false)

      const zG = pk.group(topP, 'PxKothZonesRoot')
      const zP = zG.ctrl ?? topP
      hudUi.zoneGroup = zG
      for (let zi = 0; zi < 3; zi++) {
        const border = pk.rect(zP, `PxKothZoneB_${zi}`)
        const bg = pk.rect(zP, `PxKothZoneBg_${zi}`)
        const codeText = pk.text(zP, `PxKothZoneCd_${zi}`, PX_FONT.CAPTION, 'center', 'middle')
        const subText = pk.text(zP, `PxKothZoneSb_${zi}`, PX_FONT.BADGE, 'center', 'middle')
        border.setActive(true)
        bg.setActive(true)
        codeText.setActive(true)
        subText.setActive(true)
        hudUi.zoneSlots.push({ border, bg, codeText, subText })
      }
      zG.setActive(false)

      const hudBtnLabels: readonly SmashPanelAction[] = [
        { type: 'toggle_rules', open: true },
        { type: 'restart_match' },
        { type: 'open_lobby' }
      ]
      for (let i = 0; i < 3; i++) {
        const action = hudBtnLabels[i]
        const slot: SmashBtnSlot = {
          btn: pk.button(topP, `PxSmashHudBtn${i}`, bindCursor, topHover, () => {
            if (slot.hasAction) callbacks.onSmashAction(slot.action)
          }),
          action,
          hasAction: false,
          visible: false
        }
        slot.btn.layout(796 + i * 64, 102, 60, 24)
        hudUi.btns.push(slot)
      }

      for (let i = 0; i < MAX_FIGHTERS; i++) {
        const frame = pk.frame(topP, `PxSmashCardFrame${i}`)
        const nameText = pk.text(topP, `PxSmashCardName${i}`, PX_FONT.BADGE, 'left', 'middle')
        const pctText = pk.text(topP, `PxSmashCardPct${i}`, PX_FONT.CAPTION, 'right', 'middle')
        const hpTrack = pk.rect(topP, `PxSmashCardHpTr${i}`)
        const hpFill = pk.rect(topP, `PxSmashCardHpF${i}`)
        const stockText = pk.text(topP, `PxSmashCardStock${i}`, PX_FONT.BADGE, 'left', 'middle')
        const metaText = pk.text(topP, `PxSmashCardMeta${i}`, PX_FONT.BADGE, 'right', 'middle')
        frame.setActive(false)
        nameText.setActive(false)
        pctText.setActive(false)
        hpTrack.setActive(false)
        hpFill.setActive(false)
        stockText.setActive(false)
        metaText.setActive(false)
        hudUi.cards.push({
          frame,
          nameText,
          pctText,
          hpTrack,
          hpFill,
          stockText,
          metaText,
          visible: false
        })
      }

      hudUi.koTag = pk.tag(topP, 'PxSmashKoBanner')
      hudUi.koTag.setActive(false)

      const pbG = pk.group(topP, 'PxSmashPhaseBannerRoot')
      const pbP = pbG.ctrl ?? topP
      hudUi.phaseBannerGroup = pbG
      hudUi.phaseBannerFrame = pk.frame(pbP, 'PxSmashPhaseBannerFr')
      hudUi.phaseBannerTitle = pk.text(pbP, 'PxSmashPhaseBannerTi', PX_FONT.HEAD, 'center', 'middle')
      hudUi.phaseBannerSub = pk.text(pbP, 'PxSmashPhaseBannerSub', PX_FONT.CAPTION, 'center', 'middle')
      hudUi.phaseBannerFrame.setActive(true)
      hudUi.phaseBannerTitle.setActive(true)
      hudUi.phaseBannerSub.setActive(true)
      pbG.setActive(false)

      topG.setActive(false)

      // 局内开局倒计时框
      const cdG = pk.group(modalLayer, 'PxSmashCdRoot')
      const cdP = cdG.ctrl ?? modalLayer
      hudUi.cdGroup = cdG
      hudUi.cdFrame = pk.frame(cdP, 'PxSmashCdFrame')
      hudUi.cdFrame.setActive(true)
      hudUi.cdTitle = pk.text(cdP, 'PxSmashCdTitle', PX_FONT.TITLE, 'center', 'middle')
      hudUi.cdTitle.setActive(true)
      hudUi.cdSub = pk.text(cdP, 'PxSmashCdSub', PX_FONT.HEAD, 'center', 'middle')
      hudUi.cdSub.setActive(true)
      cdG.setActive(false)

      // ---- 3. 乱斗大厅 / 规则 / 结算战报 模态窗 ----
      const mG = pk.group(modalLayer, 'PxSmashModalRoot')
      const mP = mG.ctrl ?? modalLayer
      modalUi.group = mG
      modalUi.backdrop = pk.backdrop(mP, 'PxSmashModalBackdrop')
      modalUi.backdrop.setActive(true)
      modalUi.panel = pk.panel(mP, 'PxSmashModalPanel', bindCursor, modalHover, () => {
        callbacks.onSmashAction({ type: 'close_hub' })
      })
      modalUi.panel.setActive(true)

      const tabConfigs: readonly { readonly label: string; readonly action: SmashPanelAction }[] = [
        { label: '对局配置', action: { type: 'set_lobby_tab', tab: 'config' } },
        { label: '玩法与击飞规则', action: { type: 'set_lobby_tab', tab: 'rules' } }
      ]
      for (let i = 0; i < tabConfigs.length; i++) {
        const tc = tabConfigs[i]
        const tab = pk.tab(mP, `PxSmashTab${i}`, bindCursor, modalHover, () => {
          callbacks.onSmashAction(tc.action)
        })
        tab.layout(MODAL_CX + i * 198, MODAL_Y + 74, 188, 34)
        tab.setActive(false)
        modalUi.tabs.push({ tab, action: tc.action, visible: false })
      }

      for (let i = 0; i < 4; i++) {
        const lbl = pk.text(mP, `PxSmashCfgLbl${i}`, PX_FONT.CAPTION, 'left', 'middle')
        lbl.setActive(false)
        modalUi.configLabels.push(lbl)
      }

      modalUi.lobbySubBg = pk.rect(mP, 'PxSmashLobbySubBg')
      modalUi.lobbySubBg.setActive(false)
      modalUi.lobbySubText = pk.text(mP, 'PxSmashLobbySubTxt', PX_FONT.CAPTION, 'center', 'middle')
      modalUi.lobbySubText.setRect(MODAL_CX, MODAL_Y + 116, MODAL_CW, 34)
      modalUi.lobbySubText.setActive(false)
      modalUi.lobbyRows = createArenaLobbyRows(pk, mP, 'PxSmashLobby', MAX_FIGHTERS)

      for (let i = 0; i < MAX_RULE_SECTIONS; i++) {
        const box = pk.rect(mP, `PxSmashRuleBox${i}`)
        const title = pk.text(mP, `PxSmashRuleTitle${i}`, PX_FONT.CAPTION, 'left', 'middle')
        const body = pk.text(mP, `PxSmashRuleBody${i}`, PX_FONT.BADGE, 'left', 'top')
        box.setActive(false)
        title.setActive(false)
        body.setActive(false)
        modalUi.ruleSections.push({ box, title, body, visible: false })
      }

      const rG = pk.group(mP, 'PxSmashRollGroup')
      const rP = rG.ctrl ?? mP
      modalUi.rollGroup = rG
      modalUi.rollStatusBg = pk.rect(rP, 'PxSmashRollStatusBg')
      modalUi.rollStatusBg.setActive(true)
      modalUi.rollStatusText = pk.text(rP, 'PxSmashRollStatusTxt', PX_FONT.CAPTION, 'center', 'middle')
      modalUi.rollStatusText.setActive(true)
      const rollCardDefs: ReadonlyArray<{
        readonly mapId: string
        readonly modeLabel: string
        readonly descText: string
      }> = [
        {
          mapId: SMASH_ARENA_MAP_ID,
          modeLabel: '2v2 悬崖推崖',
          descText: `主浮岛 + 左右战略副岛与弹簧垫，将对手击出四向深渊边界 KO（${SMASH_MATCH.DEFAULT_STOCKS} 命决胜）。`
        },
        {
          mapId: KOTH_ARENA_MAP_ID,
          modeLabel: '2v2 矿脉抢点',
          descText: 'A/B/C 三座高低矿台每 30s 轮换，抢占高台阵地与共振晶柱率先达到 100 分获胜。'
        }
      ]
      for (let i = 0; i < rollCardDefs.length; i++) {
        const def = rollCardDefs[i]
        const border = pk.rect(rP, `PxSmashRollBorder${i}`)
        const bg = pk.rect(rP, `PxSmashRollBg${i}`)
        const vpFrame = pk.rect(rP, `PxSmashRollVpFrame${i}`)
        border.setActive(true)
        bg.setActive(true)
        vpFrame.setActive(true)
        const thumbRects: PxRect[] = []
        for (let tr = 0; tr < MAX_THUMB_RECTS; tr++) {
          thumbRects.push(pk.rect(rP, `PxSmashRollThumb${i}_${tr}`))
        }
        const title = pk.text(rP, `PxSmashRollTitle${i}`, PX_FONT.HEAD, 'left', 'middle')
        const modeTag = pk.tag(rP, `PxSmashRollTag${i}`)
        const desc = pk.text(rP, `PxSmashRollDesc${i}`, PX_FONT.BADGE, 'left', 'top')
        const stateTag = pk.tag(rP, `PxSmashRollState${i}`)
        title.setActive(true)
        modeTag.setActive(true)
        desc.setActive(true)
        stateTag.setActive(true)
        const cardClick = pk.ui.findOrSpawnClickable(
          rP,
          pk.prefabs.btn,
          `PxSmashRollClick_${i}`,
          MODAL_CX + i * 420,
          MODAL_Y + 168,
          392,
          292
        )
        if (cardClick !== undefined) {
          bindCursor(cardClick, pk.lua.Enum.CursorEventType.CursorClick, () => {
            callbacks.onSmashAction({ type: 'select_map', mapId: def.mapId })
          })
          cardClick.SetActive(false)
        }
        const cardHandle: MapRollCardHandle = {
          mapId: def.mapId,
          modeLabel: def.modeLabel,
          descText: def.descText,
          border,
          bg,
          vpFrame,
          thumbRects,
          title,
          modeTag,
          desc,
          stateTag,
          clickOn: false,
          ...(cardClick !== undefined ? { click: cardClick } : {})
        }
        modalUi.rollCards.push(cardHandle)
      }
      rG.setActive(false)

      for (let i = 0; i < MAX_FIGHTERS; i++) {
        const card = pk.rowCard(mP, `PxSmashEndRow${i}`)
        card.desc.setActive(false)
        const slot = pk.slot(mP, `PxSmashEndSlot${i}`)
        const tag = pk.tag(mP, `PxSmashEndTag${i}`)
        const statText = pk.text(mP, `PxSmashEndStat${i}`, PX_FONT.CAPTION, 'right', 'middle')
        card.setActive(false)
        slot.setActive(false)
        tag.setActive(false)
        statText.setActive(false)
        modalUi.endRows.push({ card, slot, tag, statText, visible: false })
      }

      // 12 个按钮槽位：0..7 为配置/等待区选项，8..10 为底部主操作按钮，11 为单人换英雄按钮
      for (let i = 0; i < 12; i++) {
        const slot: SmashBtnSlot = {
          btn: pk.button(mP, `PxSmashModalBtn${i}`, bindCursor, modalHover, () => {
            if (slot.hasAction) callbacks.onSmashAction(slot.action)
          }),
          action: { type: 'close_hub' },
          hasAction: false,
          visible: false
        }
        modalUi.btns.push(slot)
      }
      // 保留槽 7..11 初始坐标（render 内按模式动态布局，PxButton.layout 会缓存跳过未变化写）
      modalUi.btns[7].btn.layout(MODAL_CX + 148, MODAL_Y + 356, 174, 38)
      modalUi.btns[11].btn.layout(MODAL_CX + 148 + 188, MODAL_Y + 356, 174, 38)
      for (let i = 0; i < 3; i++) {
        modalUi.btns[8 + i].btn.layout(MODAL_CX + i * 276, MODAL_Y + 478, 256, 44)
      }

      mG.setActive(false)
    },

    render(world: MapleWorld): void {
      const t = resolveUiTheme(world)
      const ol = themeTextOutline(t)
      const smash = world.smash
      const inArena = isArenaBattleMapId(world.currentMap.id)
      const inKothMap = world.currentMap.id === KOTH_ARENA_MAP_ID
      const inPrep = world.currentMap.id === SMASH_PREP_MAP_ID
      const inArenaOrPrep = inArena || inPrep

      // ---- 1. 城镇「奇趣游艺大厅」弹窗 ----
      const showHub = smash.hubOpen && !inArena && !world.dialog.open
      if (showHub !== hubUi.visible) {
        hubUi.visible = showHub
        hubUi.group?.setActive(showHub)
        if (!showHub) hubUi.lastSig = ''
      }
      if (showHub) {
        const hSig = `${t.id}|hub`
        if (hSig !== hubUi.lastSig) {
          hubUi.lastSig = hSig
          hubUi.backdrop?.set(1280, 720, t.backdrop)
          hubUi.panel?.set(
            HUB_X,
            HUB_Y,
            HUB_W,
            HUB_H,
            t,
            '★ 奇趣游艺大厅',
            '单人 0 秒开局 · AI 自动补位 · 未来小游戏统一入口',
            '关闭'
          )
          const rowTop = HUB_Y + 86
          const rowW = HUB_W - 48
          const rowX = HUB_X + 24

          // Row 0: 悬崖击飞大乱斗
          const r0 = hubUi.rows[0]
          if (!r0.visible) {
            r0.visible = true
            r0.card.setActive(true)
            r0.tag.setActive(true)
            r0.btn.setActive(true)
          }
          r0.card.set(rowX, rowTop, rowW, 118, t, true, false)
          r0.card.title.setRect(rowX + 20, rowTop + 16, 340, 30)
          r0.card.title.setText('★ 悬崖击飞大乱斗（Cliff Smash）')
          r0.card.title.setColor(t.title)
          r0.card.title.setOutline(t.titleOutline)
          r0.tag.set(
            rowX + 360,
            rowTop + 17,
            136,
            24,
            '● 已开放 · 1~4人',
            STATUS_COLOR.success,
            PX_WHITE,
            t.outline,
            PX_FONT.BADGE
          )
          r0.card.desc.setRect(rowX + 20, rowTop + 52, 480, 52)
          r0.card.desc.setText(
            '2v2 红蓝对抗 · 累积击飞值轰出四向悬崖 KO\n支持元素反应、拼刀极限闪避、气象事件与道具球'
          )
          r0.card.desc.setColor(t.text)
          r0.card.desc.setOutline(ol)
          r0.btn.layout(rowX + rowW - 166, rowTop + 36, 148, 44)
          r0.btn.style(t, 'gold', 'idle', '进入擂台', PX_FONT.CAPTION)

          // Row 1: 矿脉抢点预告
          const r1 = hubUi.rows[1]
          const r1Y = rowTop + 134
          if (!r1.visible) {
            r1.visible = true
            r1.card.setActive(true)
            r1.tag.setActive(true)
            r1.btn.setActive(false)
          }
          r1.card.set(rowX, r1Y, rowW, 118, t, true, false)
          r1.card.title.setRect(rowX + 20, r1Y + 16, 420, 30)
          r1.card.title.setText('◈ 矿脉抢点（山丘之王 2v2）')
          r1.card.title.setColor(t.title)
          r1.card.title.setOutline(t.titleOutline)
          r1.card.desc.setRect(rowX + 20, r1Y + 50, 480, 52)
          r1.card.desc.setText(
            '2v2 阵地拉扯 · A/B/C 三座矿点每 30 秒轮换激活\n把对手踹出矿圈抢占积分，率先达到 100 分获胜'
          )
          r1.card.desc.setColor(t.text)
          r1.card.desc.setOutline(ol)
          r1.tag.set(
            rowX + rowW - 156,
            r1Y + 42,
            136,
            32,
            '● 已开放 · 随机池',
            STATUS_COLOR.success,
            PX_WHITE,
            t.outline,
            PX_FONT.BADGE
          )
        }
      }

      // ---- 2. 局内顶部 Smash 战况栏 / 备战大厅倒计时栏 ----
      const inPrepHud = inPrep && smash.phase === 'none'
      const showHud =
        ((inArena && (smash.phase === 'countdown' || smash.phase === 'fighting')) || inPrepHud) &&
        !world.dialog.open
      const canControl = isSmashController(world)
      const humanPids = getSmashHumanPids(world)
      const humanCount = humanPids.length
      const controllerName = getSmashControllerName(world)
      if (showHud !== hudUi.visible) {
        hudUi.visible = showHud
        hudUi.group?.setActive(showHud)
        if (!showHud) {
          hudUi.lastSig = ''
          hudUi.koVisible = false
          hudUi.scoreVisible = false
          hudUi.zoneVisible = false
          hudUi.phaseBannerVisible = false
          hudUi.cdVisible = false
          hudUi.scoreGroup?.setActive(false)
          hudUi.zoneGroup?.setActive(false)
          hudUi.phaseBannerGroup?.setActive(false)
          hudUi.cdGroup?.setActive(false)
        }
      }
      if (showHud) {
        const secLeft = inPrepHud
          ? Math.max(0, Math.ceil(smash.prepCountdownTimer))
          : Math.max(0, Math.ceil(smash.matchTimer))
        const paceStage = inPrepHud ? 0 : getMatchPaceStage(smash.matchTimer)
        let fSig = ''
        let redStocksSum = 0
        let blueStocksSum = 0
        let redMaxStocksSum = 0
        let blueMaxStocksSum = 0
        for (let i = 0; i < smash.fighters.length; i++) {
          const f = smash.fighters[i]
          if (f.team === 'red') {
            redStocksSum += f.stocks
            redMaxStocksSum += f.maxStocks
          } else if (f.team === 'blue') {
            blueStocksSum += f.stocks
            blueMaxStocksSum += f.maxStocks
          }
          const fa = f.isPlayer ? world.player : f.actor
          const hpP = fa !== undefined && fa.maxHp > 0 ? Math.round((fa.hp / fa.maxHp) * 100) : 0
          fSig += `${f.slot}:${f.team}:${f.heroId}:${f.stocks}:${Math.round(f.knockPct)}:${f.kos}:${f.kills}:${Math.round(f.capPoints)}:${hpP}:${f.alive ? 1 : 0}:${Math.ceil(f.respawnTimer)}:${f.galeBuffTimer > 0 ? 1 : 0};`
        }
        const k = smash.koth
        const kRed = Math.floor(k.redScore)
        const kBlue = Math.floor(k.blueScore)
        const kZoneSec = Math.max(0, Math.ceil(k.zoneTimer))
        const evSec = Math.max(0, Math.ceil(smash.eventTimer))
        const evWarnSec = Math.max(0, Math.ceil(smash.eventWarnTimer))
        const cannonSec = Math.max(0, Math.ceil(k.cannonTimer * 10))
        const phaseBannerActive =
          !inPrepHud &&
          smash.phase === 'fighting' &&
          smash.phaseBannerTimer > 0 &&
          smash.phaseBannerTitle !== ''
        const koActive =
          !inPrepHud &&
          ((smash.koBannerTimer > 0 && smash.koBannerText !== '') ||
            (inKothMap && k.cannonActive) ||
            (!inKothMap && smash.phase === 'fighting' && (smash.eventTimer > 0 || smash.eventWarnTimer > 0)))
        const cdActive = inArena && smash.phase === 'countdown'
        const cdNum = Math.max(1, Math.ceil(smash.countdownTimer))
        const hSig =
          `${t.id}|${inPrepHud ? 'prep' : smash.phase}|${inKothMap ? 'koth' : 'smash'}|${smash.selectedMapId}|${smash.onlineMode ? 1 : 0}|` +
          `${smash.matchType}|${secLeft}|${paceStage}|${cdNum}|${canControl ? 1 : 0}|${world.player.heroId}|` +
          `${kRed}:${kBlue}:${k.activeZoneIdx}:${k.nextZoneIdx}:${kZoneSec}:${k.zoneState}|` +
          `${k.pillarActive ? 1 : 0}:${k.pillarZoneIdx}:${k.cannonActive ? 1 : 0}:${k.cannonTeam}:${k.cannonTargetZoneIdx}:${cannonSec}|` +
          `${smash.eventKind}:${evSec}:${evWarnSec}:${smash.leadSlot}|` +
          `${phaseBannerActive ? `${smash.phaseBannerTone}:${smash.phaseBannerTitle}:${smash.phaseBannerSub}` : ''}|` +
          `${koActive ? smash.koBannerText : ''}|${fSig}`

        if (hSig !== hudUi.lastSig) {
          hudUi.lastSig = hSig
          const showScoreHud = !inPrepHud
          if (showScoreHud !== hudUi.scoreVisible) {
            hudUi.scoreVisible = showScoreHud
            hudUi.scoreGroup?.setActive(showScoreHud)
            hudUi.titleText?.setActive(!showScoreHud)
          }
          const showZones = showScoreHud && inKothMap
          if (showZones !== hudUi.zoneVisible) {
            hudUi.zoneVisible = showZones
            hudUi.zoneGroup?.setActive(showZones)
          }

          if (inPrepHud) {
            hudUi.topFrame?.set(430, 6, 420, 34, t, t.header, t.headerShade)
            if (hudUi.titleText) {
              hudUi.titleText.setRect(440, 8, 400, 30)
              hudUi.titleText.setText(
                smash.onlineMode
                  ? smash.prepCountdownTimer > 0
                    ? `★ ${smash.selectedMapId === KOTH_ARENA_MAP_ID ? '矿脉抢点' : '悬崖乱斗'} · 备战倒计时 ${secLeft}s`
                    : '★ 联机备战大厅'
                  : '★ 备战大厅 · 自由热身'
              )
              hudUi.titleText.setColor(t.title)
              hudUi.titleText.setOutline(t.titleOutline)
            }
            setBtnSlot(hudUi.btns[0], t, false, 'secondary', '', { type: 'close_hub' })
            setBtnSlot(hudUi.btns[1], t, false, 'secondary', '', { type: 'close_hub' })
            setBtnSlot(hudUi.btns[2], t, false, 'secondary', '', { type: 'close_hub' })
          } else {
            // 1. 对称红蓝顶部计分板 + 中央 MM:SS 大时钟与阶段标记
            hudUi.topFrame?.set(290, 6, 700, 44, t, t.header, t.headerShade)
            const redVal = inKothMap ? kRed : redStocksSum
            const blueVal = inKothMap ? kBlue : blueStocksSum
            const redMax = inKothMap ? KOTH_MATCH.TARGET_SCORE : Math.max(1, redMaxStocksSum)
            const blueMax = inKothMap ? KOTH_MATCH.TARGET_SCORE : Math.max(1, blueMaxStocksSum)
            const redRatio = Math.max(0, Math.min(1, redVal / redMax))
            const blueRatio = Math.max(0, Math.min(1, blueVal / blueMax))
            const U = PX_U

            hudUi.redBadgeBg?.set(296, 10, 82, 36, TEAM_RED_FILL)
            if (hudUi.redScoreText) {
              hudUi.redScoreText.setRect(296, 10, 82, 36)
              hudUi.redScoreText.setText(inKothMap ? `红 ${redVal}` : `红 ${redVal}命`)
              hudUi.redScoreText.setColor(PX_WHITE)
              hudUi.redScoreText.setOutline(PX_TEXT_SHADOW)
            }
            const barW = 174
            const barH = 24
            const redInnerW = barW - 2 * U
            const redFw = Math.floor(redInnerW * redRatio)
            hudUi.redBarOut?.set(382, 16, barW, barH, t.outline)
            hudUi.redBarTrack?.set(382 + U, 16 + U, redInnerW, barH - 2 * U, t.fillShade)
            hudUi.redBarFill?.set(382 + U, 16 + U, redFw, barH - 2 * U, TEAM_RED_FILL)
            hudUi.redBarHi?.set(382 + U, 16 + U, redFw, U, [252, 165, 165, 255])

            const clockCol: Rgba =
              paceStage === 2
                ? [110, 22, 26, 245]
                : paceStage === 1
                  ? [96, 62, 18, 245]
                  : [20, 28, 44, 245]
            hudUi.clockBg?.set(562, 8, 156, 40, clockCol)
            if (hudUi.clockText) {
              hudUi.clockText.setRect(564, 7, 152, 24)
              hudUi.clockText.setText(
                smash.phase === 'countdown'
                  ? `准备 ${cdNum}s`
                  : paceStage === 2
                    ? '00:00'
                    : formatMatchClock(secLeft)
              )
              hudUi.clockText.setColor(
                paceStage === 2 ? KNOCK_COLOR_LETHAL : paceStage === 1 ? KNOCK_COLOR_WARN : PX_WHITE
              )
              hudUi.clockText.setOutline(PX_TEXT_SHADOW)
            }
            if (hudUi.paceBadgeText) {
              hudUi.paceBadgeText.setRect(564, 30, 152, 16)
              hudUi.paceBadgeText.setText(
                smash.phase === 'countdown'
                  ? inKothMap
                    ? '矿脉抢点 2v2'
                    : '悬崖推崖 2v2'
                  : paceStage === 2
                    ? '★ 终局一击必杀'
                    : paceStage === 1
                      ? '▲ ×1.5 狂暴加速'
                      : inKothMap
                        ? '先达 100 分胜'
                        : '清空敌命获胜'
              )
              hudUi.paceBadgeText.setColor(
                paceStage === 2
                  ? KNOCK_COLOR_LETHAL
                  : paceStage === 1
                    ? KNOCK_COLOR_WARN
                    : CYAN_SOFT
              )
              hudUi.paceBadgeText.setOutline(PX_TEXT_SHADOW)
            }

            const blueInnerW = barW - 2 * U
            const blueFw = Math.floor(blueInnerW * blueRatio)
            const blueFx = 724 + U + (blueInnerW - blueFw)
            hudUi.blueBarOut?.set(724, 16, barW, barH, t.outline)
            hudUi.blueBarTrack?.set(724 + U, 16 + U, blueInnerW, barH - 2 * U, t.fillShade)
            hudUi.blueBarFill?.set(blueFx, 16 + U, blueFw, barH - 2 * U, TEAM_BLUE_FILL)
            hudUi.blueBarHi?.set(blueFx, 16 + U, blueFw, U, [147, 197, 253, 255])

            hudUi.blueBadgeBg?.set(902, 10, 82, 36, TEAM_BLUE_FILL)
            if (hudUi.blueScoreText) {
              hudUi.blueScoreText.setRect(902, 10, 82, 36)
              hudUi.blueScoreText.setText(inKothMap ? `${blueVal} 蓝` : `${blueVal}命 蓝`)
              hudUi.blueScoreText.setColor(PX_WHITE)
              hudUi.blueScoreText.setOutline(PX_TEXT_SHADOW)
            }

            // 2. 矿脉抢点正中 [A][B][C] 三点图标槽
            if (showZones) {
              for (let zi = 0; zi < 3; zi++) {
                const zs = hudUi.zoneSlots[zi]
                const zDef = KOTH_ZONES[zi]
                const zx = 562 + zi * 54
                const zy = 54
                const isAct = k.activeZoneIdx === zi
                const isNext = !isAct && k.nextZoneIdx === zi && kZoneSec <= KOTH_MATCH.ZONE_PREVIEW_SEC
                const isPillar = k.pillarActive && k.pillarZoneIdx === zi
                const isCannonTarget = k.cannonActive && k.cannonTargetZoneIdx === zi
                const bCol: Rgba = isCannonTarget
                  ? KNOCK_COLOR_LETHAL
                  : isAct
                    ? k.zoneState === 'contested'
                      ? KNOCK_COLOR_WARN
                      : k.zoneState === 'red'
                        ? [252, 165, 165, 255]
                        : k.zoneState === 'blue'
                          ? [147, 197, 253, 255]
                          : KNOCK_COLOR_WARN
                    : isPillar
                      ? [192, 132, 252, 255]
                      : isNext
                        ? CYAN_SOFT
                        : t.outline
                const fillCol: Rgba = isAct
                  ? k.zoneState === 'red'
                    ? TEAM_RED_FILL
                    : k.zoneState === 'blue'
                      ? TEAM_BLUE_FILL
                      : k.zoneState === 'contested'
                        ? [154, 96, 18, 245]
                        : [48, 56, 76, 245]
                  : isPillar
                    ? [72, 36, 108, 240]
                    : t.headerShade
                zs.border.set(zx, zy, 50, 44, bCol)
                zs.bg.set(zx + 2, zy + 2, 46, 40, fillCol)
                zs.codeText.setRect(zx + 2, zy + 4, 46, 20)
                zs.codeText.setText(
                  isAct
                    ? `★${zDef.code}`
                    : isPillar
                      ? `◆${zDef.code}`
                      : isNext
                        ? `→${zDef.code}`
                        : zDef.code
                )
                zs.codeText.setColor(isAct || isPillar || isNext ? PX_WHITE : t.sub)
                zs.codeText.setOutline(PX_TEXT_SHADOW)
                zs.subText.setRect(zx + 2, zy + 24, 46, 16)
                zs.subText.setText(
                  isCannonTarget
                    ? '炮锁!'
                    : isAct
                      ? k.zoneState === 'contested'
                        ? `争${kZoneSec}`
                        : `${kZoneSec}s`
                      : isPillar
                        ? '破阵炮'
                        : isNext
                          ? '即将'
                          : '休眠'
                )
                zs.subText.setColor(
                  isCannonTarget
                    ? KNOCK_COLOR_LETHAL
                    : isAct
                      ? KNOCK_COLOR_WARN
                      : isPillar
                        ? [233, 213, 255, 255]
                        : isNext
                          ? CYAN_SOFT
                          : t.sub
                )
                zs.subText.setOutline(PX_TEXT_SHADOW)
              }
            }

            // 3. 右侧紧凑功能按钮（不与计分板/小地图重叠）
            setBtnSlot(hudUi.btns[0], t, true, 'gold', '规则', { type: 'toggle_rules', open: true })
            setBtnSlot(hudUi.btns[1], t, canControl && !smash.onlineMode, 'secondary', '重开', {
              type: 'restart_match'
            })
            setBtnSlot(hudUi.btns[2], t, canControl && !smash.onlineMode, 'danger', '大厅', {
              type: 'open_lobby'
            })
          }

          // 4. 阵营左右分列角色状态卡（左红右蓝，含实心血条）
          const orderedFighters: typeof smash.fighters = []
          if (inPrepHud) {
            for (let i = 0; i < smash.fighters.length; i++) orderedFighters.push(smash.fighters[i])
          } else {
            const redList: typeof smash.fighters = []
            const blueList: typeof smash.fighters = []
            for (let i = 0; i < smash.fighters.length; i++) {
              const f = smash.fighters[i]
              if (f.team === 'blue') blueList.push(f)
              else redList.push(f)
            }
            for (let i = 0; i < redList.length && i < 2; i++) orderedFighters.push(redList[i])
            for (let i = 0; i < blueList.length && i < 2; i++) orderedFighters.push(blueList[i])
          }

          const count = Math.min(MAX_FIGHTERS, orderedFighters.length)
          const prepW = 152
          const prepGap = 8
          const prepStartX = Math.round(640 - (count * prepW + Math.max(0, count - 1) * prepGap) * 0.5)

          for (let i = 0; i < MAX_FIGHTERS; i++) {
            const c = hudUi.cards[i]
            if (i < count) {
              const f = orderedFighters[i]
              if (!c.visible) {
                c.visible = true
                c.frame.setActive(true)
                c.nameText.setActive(true)
                c.pctText.setActive(true)
                c.hpTrack.setActive(true)
                c.hpFill.setActive(true)
                c.stockText.setActive(true)
                c.metaText.setActive(true)
              }
              const cx = inPrepHud
                ? prepStartX + i * (prepW + prepGap)
                : inKothMap
                  ? i < 2
                    ? 290 + i * 134
                    : 726 + (i - 2) * 134
                  : i < 2
                    ? 304 + i * 152
                    : 676 + (i - 2) * 152
              const cardY = inPrepHud ? 46 : 54
              const cardW = inPrepHud ? prepW : inKothMap ? 130 : 148
              const bg =
                (!inKothMap && f.stocks <= 0) || (inKothMap && !f.alive)
                  ? CARD_BG_DEAD
                  : smash.matchType === 'team'
                    ? f.team === 'red'
                      ? TEAM_RED_CARD_BG
                      : TEAM_BLUE_CARD_BG
                    : f.isPlayer
                      ? CARD_BG_PLAYER
                      : CARD_BG_AI
              c.frame.set(cx, cardY, cardW, 44, t, bg, bg)

              c.nameText.setRect(cx + 7, cardY + 3, cardW - 58, 18)
              c.nameText.setText(truncateDisplayName(f.name, inKothMap ? 5 : 6))
              c.nameText.setColor(f.isPlayer ? CYAN_SOFT : t.text)
              c.nameText.setOutline(ol)

              const pctVal = Math.round(f.knockPct)
              const fa = f.isPlayer ? world.player : f.actor
              const hpRatio =
                fa !== undefined && fa.maxHp > 0 ? Math.max(0, Math.min(1, fa.hp / fa.maxHp)) : 0
              const hpPct = Math.round(hpRatio * 100)
              c.pctText.setRect(cx + cardW - 52, cardY + 3, 45, 18)
              if (inKothMap) {
                c.pctText.setText(f.alive ? `${hpPct}%` : `${Math.ceil(f.respawnTimer)}s`)
                c.pctText.setColor(
                  !f.alive ? KNOCK_COLOR_WARN : hpPct <= 30 ? KNOCK_COLOR_LETHAL : STATUS_COLOR.success
                )
              } else {
                c.pctText.setText(f.stocks > 0 ? `${pctVal}%` : '淘汰')
                c.pctText.setColor(f.stocks > 0 ? knockColorByPct(pctVal) : t.sub)
              }
              c.pctText.setOutline(PX_TEXT_SHADOW)

              const hpBarW = cardW - 14
              const hpFillW = f.alive ? Math.max(0, Math.round(hpBarW * hpRatio)) : 0
              const hpCol: Rgba =
                hpPct <= 25
                  ? KNOCK_COLOR_LETHAL
                  : hpPct <= 55
                    ? KNOCK_COLOR_WARN
                    : f.team === 'blue'
                      ? [74, 178, 255, 255]
                      : [82, 224, 138, 255]
              c.hpTrack.set(cx + 7, cardY + 22, hpBarW, 4, [16, 20, 30, 225])
              c.hpFill.set(cx + 7, cardY + 22, hpFillW, 4, hpCol)

              c.stockText.setRect(cx + 7, cardY + 27, 74, 15)
              c.stockText.setText(
                inPrepHud
                  ? '热身对打'
                  : inKothMap
                    ? f.alive
                      ? `击倒:${f.kills}`
                      : '复活中'
                    : formatSmashStocks(f.stocks, f.maxStocks)
              )
              c.stockText.setColor(
                inPrepHud
                  ? STATUS_COLOR.info
                  : inKothMap
                    ? f.alive
                      ? t.text
                      : KNOCK_COLOR_WARN
                    : f.stocks > 0
                      ? STATUS_COLOR.warn
                      : t.sub
              )
              c.stockText.setOutline(ol)

              c.metaText.setRect(cx + cardW - 66, cardY + 27, 59, 15)
              c.metaText.setText(
                inPrepHud
                  ? truncateDisplayName(getHeroProto(f.heroId).name, 4)
                  : inKothMap
                    ? `占:${Math.round(f.capPoints)}`
                    : f.galeBuffTimer > 0
                      ? `★KO:${f.kos}`
                      : `KO:${f.kos}`
              )
              c.metaText.setColor(f.galeBuffTimer > 0 ? KNOCK_COLOR_WARN : t.sub)
              c.metaText.setOutline(ol)
            } else if (c.visible) {
              c.visible = false
              c.frame.setActive(false)
              c.nameText.setActive(false)
              c.pctText.setActive(false)
              c.hpTrack.setActive(false)
              c.hpFill.setActive(false)
              c.stockText.setActive(false)
              c.metaText.setActive(false)
            }
          }

          if (koActive !== hudUi.koVisible) {
            hudUi.koVisible = koActive
            hudUi.koTag?.setActive(koActive)
          }
          if (koActive) {
            const smashEventMsg =
              smash.eventWarnTimer > 0
                ? `★ 气象预警 ${evWarnSec}s...`
                : smash.eventKind === 'wind_right'
                  ? `★ 强西风 ${evSec}s · 向右击飞×1.3`
                  : smash.eventKind === 'wind_left'
                    ? `★ 强东风 ${evSec}s · 向左击飞×1.3`
                    : ''
            const cannonMsg = k.cannonActive
              ? `▲ ${k.cannonTeam === 'red' ? '红队' : '蓝队'}破阵炮锁定 ${KOTH_ZONES[k.cannonTargetZoneIdx].label} (${k.cannonTimer.toFixed(1)}s)`
              : ''
            const bannerMsg =
              smash.koBannerTimer > 0 && smash.koBannerText !== ''
                ? smash.koBannerText
                : inKothMap
                  ? cannonMsg
                  : smashEventMsg
            const bannerBg =
              smash.koBannerTimer > 0 && smash.koBannerText !== ''
                ? STATUS_COLOR.danger
                : inKothMap
                  ? STATUS_COLOR.warn
                  : STATUS_COLOR.info
            hudUi.koTag?.set(
              380,
              102,
              404,
              24,
              bannerMsg,
              bannerBg,
              PX_WHITE,
              t.outline,
              PX_FONT.CAPTION
            )
          }

          if (phaseBannerActive !== hudUi.phaseBannerVisible) {
            hudUi.phaseBannerVisible = phaseBannerActive
            hudUi.phaseBannerGroup?.setActive(phaseBannerActive)
          }
          if (phaseBannerActive) {
            const pbFill: Rgba =
              smash.phaseBannerTone === 'danger'
                ? [116, 22, 26, 240]
                : smash.phaseBannerTone === 'warn'
                  ? [102, 62, 16, 240]
                  : t.header
            const pbShade: Rgba =
              smash.phaseBannerTone === 'danger'
                ? [72, 14, 18, 240]
                : smash.phaseBannerTone === 'warn'
                  ? [64, 38, 12, 240]
                  : t.headerShade
            hudUi.phaseBannerFrame?.set(390, 134, 500, 62, t, pbFill, pbShade)
            if (hudUi.phaseBannerTitle) {
              hudUi.phaseBannerTitle.setRect(404, 140, 472, 28)
              hudUi.phaseBannerTitle.setText(smash.phaseBannerTitle)
              hudUi.phaseBannerTitle.setColor(
                smash.phaseBannerTone === 'danger' ? KNOCK_COLOR_LETHAL : KNOCK_COLOR_WARN
              )
              hudUi.phaseBannerTitle.setOutline(PX_TEXT_SHADOW)
            }
            if (hudUi.phaseBannerSub) {
              hudUi.phaseBannerSub.setRect(404, 169, 472, 22)
              hudUi.phaseBannerSub.setText(smash.phaseBannerSub)
              hudUi.phaseBannerSub.setColor(PX_WHITE)
              hudUi.phaseBannerSub.setOutline(PX_TEXT_SHADOW)
            }
          }

          if (cdActive !== hudUi.cdVisible) {
            hudUi.cdVisible = cdActive
            hudUi.cdGroup?.setActive(cdActive)
          }
          if (cdActive) {
            hudUi.cdFrame?.set(380, 240, 520, 120, t, t.header, t.headerShade)
            hudUi.cdTitle?.setRect(400, 254, 480, 42)
            hudUi.cdTitle?.setText(
              inKothMap ? '晶簇矿坑 · 矿脉抢点 2v2' : '裂空浮岛 · 悬崖推崖 2v2'
            )
            hudUi.cdTitle?.setColor(t.title)
            hudUi.cdTitle?.setOutline(t.titleOutline)
            hudUi.cdSub?.setRect(400, 302, 480, 42)
            hudUi.cdSub?.setText(`【 ${cdNum} 】`)
            hudUi.cdSub?.setColor(KNOCK_COLOR_WARN)
            hudUi.cdSub?.setOutline(PX_TEXT_SHADOW)
          }
        }
      }

      // ---- 3. 乱斗大厅 / 抽图 / 选角 / 规则 / 结算战报 模态窗 ----
      const showModal =
        inArenaOrPrep &&
        !world.dialog.open &&
        (smash.phase === 'lobby' ||
          smash.phase === 'map_roll' ||
          smash.phase === 'hero_pick' ||
          smash.phase === 'match_end' ||
          smash.rulesOpen)
      if (showModal !== modalUi.visible) {
        modalUi.visible = showModal
        modalUi.group?.setActive(showModal)
        if (!showModal) {
          modalUi.lastSig = ''
          modalUi.lastRollIdx = -1
          modalUi.lastRollSettled = false
          for (let i = 0; i < modalUi.rollCards.length; i++) {
            const rc = modalUi.rollCards[i]
            if (rc.click && rc.clickOn) {
              rc.clickOn = false
              rc.click.SetActive(false)
            }
          }
        }
      }
      if (!showModal) return

      const isMapRoll = smash.phase === 'map_roll' && !smash.rulesOpen
      const isHeroPick = smash.phase === 'hero_pick' && !smash.rulesOpen
      const isMatchEnd = smash.phase === 'match_end' && !smash.rulesOpen
      const activeTab = smash.rulesOpen ? 'rules' : smash.lobbyTab
      const flowSec = isMapRoll || isHeroPick ? Math.max(0, Math.ceil(smash.flowTimer)) : 0
      const isKothSelected = smash.arenaMode === 'koth'
      let rollHighlightIdx = isKothSelected ? 1 : 0
      let rollSettled = true
      if (isMapRoll) {
        const elapsed = Math.max(0, ARENA_MAP_ROLL_SEC - smash.flowTimer)
        const targetIdx = isKothSelected ? 1 : 0
        rollSettled = elapsed >= ROLL_SETTLE_SEC
        if (!rollSettled) {
          const prog = elapsed / ROLL_SETTLE_SEC
          const totalFlips = targetIdx === 0 ? 12 : 13
          const step = Math.floor(totalFlips * (1 - (1 - prog) * (1 - prog)))
          rollHighlightIdx = step % 2
        } else {
          rollHighlightIdx = targetIdx
        }
        if (!rollSettled && modalUi.lastRollIdx !== -1 && modalUi.lastRollIdx !== rollHighlightIdx) {
          world.playSfx('uiClick')
        }
        if (!modalUi.lastRollSettled && rollSettled) {
          world.playSfx('stageClear')
        }
        modalUi.lastRollIdx = rollHighlightIdx
        modalUi.lastRollSettled = rollSettled
      } else {
        modalUi.lastRollIdx = -1
        modalUi.lastRollSettled = false
      }
      let lobbySig = ''
      for (let i = 0; i < smash.lobbyMembers.length; i++) {
        const m = smash.lobbyMembers[i]
        lobbySig += `${m.pid}:${m.name}:${m.heroId}:${m.slot}:${m.ready ? 1 : 0};`
      }
      const mSig =
        `${t.id}|${smash.phase}|${smash.arenaMode}|${smash.selectedMapId}|${smash.rulesOpen ? 1 : 0}|` +
        `${activeTab}|${smash.onlineMode ? 1 : 0}|${smash.matchType}|${smash.winnerTeam}|${world.player.heroId}|` +
        `${canControl ? 1 : 0}|${humanCount}|${smash.totalSlots}|${smash.aiCount}|${smash.maxStocks}|` +
        `${smash.difficulty}|${smash.winnerSlot}|${smash.fighters.length}|${controllerName}|${flowSec}|` +
        `${isMapRoll ? rollHighlightIdx : -1}|${isMapRoll && rollSettled ? 1 : 0}|${lobbySig}`
      if (mSig === modalUi.lastSig) return
      modalUi.lastSig = mSig

      modalUi.backdrop?.set(1280, 720, t.backdrop)

      let localSlot = 0
      let localTeam: 'red' | 'blue' | 'ffa' = 'ffa'
      for (let i = 0; i < smash.fighters.length; i++) {
        if (smash.fighters[i].isPlayer) {
          localSlot = smash.fighters[i].slot
          localTeam = smash.fighters[i].team
          break
        }
      }

      if (isMapRoll) {
        const rolledName = isKothSelected ? '晶簇矿坑·三台争夺' : '裂空浮岛·乱斗擂台'
        modalUi.panel?.set(
          MODAL_X,
          MODAL_Y,
          MODAL_W,
          MODAL_H,
          t,
          rollSettled ? `★ 抽图结果：${rolledName}` : '★ 正在抽取对战地图...',
          rollSettled
            ? isKothSelected
              ? `模式：矿脉抢点 2v2 · ${flowSec}s 后开始备战倒计时...`
              : `模式：悬崖击飞 2v2 红蓝对抗 · ${flowSec}s 后开始备战倒计时...`
            : '正在从竞技地图池中滚动抽取本局战场...',
          undefined
        )
      } else if (isHeroPick) {
        modalUi.panel?.set(
          MODAL_X,
          MODAL_Y,
          MODAL_W,
          MODAL_H,
          t,
          isKothSelected
            ? '◈ 看图选角色 · 晶簇矿坑 (2v2抢点)'
            : '★ 看图选角色 · 裂空浮岛 (2v2推崖)',
          isKothSelected
            ? `A/B/C 三矿点 30s 轮换 · 2v1 压制 · 共振晶柱 · 选角 ${flowSec}s`
            : `2v2 红蓝推崖 KO (3命) · 元素反应 & 拼刀弹反 · 选角 ${flowSec}s`,
          undefined
        )
      } else if (isMatchEnd) {
        const won =
          smash.matchType === 'team' || isKothSelected
            ? smash.winnerTeam !== '' && localTeam === smash.winnerTeam
            : smash.winnerSlot === localSlot
        let winName = '未知参战者'
        for (let i = 0; i < smash.fighters.length; i++) {
          if (smash.fighters[i].slot === smash.winnerSlot) {
            winName = smash.fighters[i].name
            break
          }
        }
        const titleLine =
          smash.matchType === 'team' || isKothSelected
            ? smash.winnerTeam === 'red'
              ? '★ 红队获胜!'
              : smash.winnerTeam === 'blue'
                ? '★ 蓝队获胜!'
                : '◈ 双方平局!'
            : won
              ? '★ 悬崖乱斗胜利!'
              : '● 乱斗结算战报'
        const subLine = isKothSelected
          ? `矿脉抢点 · 红队 ${Math.floor(smash.koth.redScore)} : ${Math.floor(smash.koth.blueScore)} 蓝队 · MVP：${winName}`
          : smash.onlineMode
            ? `联机本局已结算 · 胜者：${winName}`
            : `胜者：${winName} · 参战人数 ${smash.fighters.length} 人`
        modalUi.panel?.set(MODAL_X, MODAL_Y, MODAL_W, MODAL_H, t, titleLine, subLine, undefined)
      } else {
        const canCloseModal = smash.rulesOpen || (!smash.onlineMode && smash.phase === 'lobby')
        modalUi.panel?.set(
          MODAL_X,
          MODAL_Y,
          MODAL_W,
          MODAL_H,
          t,
          smash.rulesOpen
            ? isKothSelected
              ? '● 矿脉抢点（2v2）· 玩法规则'
              : '● 悬崖击飞大乱斗 · 玩法规则'
            : smash.onlineMode
              ? '★ 四人竞技大厅 · 随机抽图'
              : '★ 裂空竞技场 · 选图开战',
          smash.onlineMode && !smash.rulesOpen
            ? `联机纯真人 (无AI) · 发起人：${controllerName}`
            : '选择 AI 强度与对战地图，上方页签可切换查看玩法规则',
          canCloseModal ? '× 关闭' : undefined
        )
      }

      const showTabs = !isMatchEnd && !isMapRoll && !isHeroPick && !smash.rulesOpen
      for (let i = 0; i < modalUi.tabs.length; i++) {
        const tb = modalUi.tabs[i]
        if (showTabs !== tb.visible) {
          tb.visible = showTabs
          tb.tab.setActive(showTabs)
        }
        if (showTabs) {
          const on = (i === 0 && activeTab === 'config') || (i === 1 && activeTab === 'rules')
          tb.tab.style(
            t,
            on,
            i === 0 ? (smash.onlineMode ? '等待区列表' : '对局配置') : '玩法规则',
            PX_FONT.CAPTION
          )
        }
      }

      const showConfig = !isMatchEnd && !isMapRoll && !isHeroPick && activeTab === 'config'
      const showOnlineLobby = showConfig && smash.onlineMode
      const showSoloConfig = showConfig && !smash.onlineMode
      const showRules = !isMatchEnd && !isHeroPick && !isMapRoll && activeTab === 'rules'
      const showRosterList = showOnlineLobby || isHeroPick
      const showMapCards = isMapRoll || showSoloConfig

      if (showMapCards !== modalUi.rollVisible) {
        modalUi.rollVisible = showMapCards
        modalUi.rollGroup?.setActive(showMapCards)
      }
      if (showMapCards) {
        if (isMapRoll) {
          const rolledName = isKothSelected ? '晶簇矿坑·三台争夺' : '裂空浮岛·乱斗擂台'
          modalUi.rollStatusBg?.setActive(true)
          modalUi.rollStatusText?.setActive(true)
          modalUi.rollStatusBg?.set(MODAL_CX, MODAL_Y + 82, MODAL_CW, 32, t.footer)
          if (modalUi.rollStatusText) {
            modalUi.rollStatusText.setRect(MODAL_CX, MODAL_Y + 82, MODAL_CW, 32)
            modalUi.rollStatusText.setText(
              rollSettled ? `★ 已锁定本局地图：${rolledName}` : '▼ 正在随机滚动抽图...'
            )
            modalUi.rollStatusText.setColor(rollSettled ? KNOCK_COLOR_WARN : CYAN_SOFT)
            modalUi.rollStatusText.setOutline(ol)
          }
        } else {
          modalUi.rollStatusBg?.setActive(false)
          modalUi.rollStatusText?.setActive(false)
        }

        const cardTopY = isMapRoll ? MODAL_Y + 124 : MODAL_Y + 168
        const cardH = isMapRoll ? 322 : 292
        const vpH = isMapRoll ? 166 : 140
        for (let i = 0; i < modalUi.rollCards.length; i++) {
          const rc = modalUi.rollCards[i]
          const mData = MAPS[rc.mapId]
          const isActive = isMapRoll
            ? rollHighlightIdx === i
            : smash.selectedMapId === rc.mapId ||
              (!isArenaBattleMapId(smash.selectedMapId) && rc.mapId === SMASH_ARENA_MAP_ID)
          const isLocked = isMapRoll && rollSettled && isActive
          const cx = MODAL_CX + i * 420
          const cy = cardTopY
          const borderCol: Rgba = isActive ? KNOCK_COLOR_WARN : t.outline
          const bgCol: Rgba =
            isLocked || (!isMapRoll && isActive)
              ? [42, 38, 22, 245]
              : isActive
                ? [32, 46, 72, 242]
                : t.headerShade
          rc.border.set(cx, cy, 392, cardH, borderCol)
          rc.bg.set(cx + 4, cy + 4, 384, cardH - 8, bgCol)
          const vx = cx + 14
          const vy = cy + 14
          const vw = 364
          const vh = vpH
          rc.vpFrame.set(vx - 2, vy - 2, vw + 4, vh + 4, isActive ? KNOCK_COLOR_WARN : t.outline)
          if (mData !== undefined) {
            renderMapThumbnail(rc, mData, vx, vy, vw, vh)
          }
          const ty = vy + vh + 10
          rc.title.setRect(cx + 14, ty, 240, 28)
          rc.title.setText(mData !== undefined ? mData.name : rc.mapId)
          rc.title.setColor(isActive ? KNOCK_COLOR_WARN : t.title)
          rc.title.setOutline(ol)
          rc.modeTag.set(
            cx + 262,
            ty + 2,
            116,
            24,
            rc.modeLabel,
            rc.mapId === KOTH_ARENA_MAP_ID ? TEAM_BLUE_FILL : TEAM_RED_FILL,
            PX_WHITE,
            t.outline,
            PX_FONT.BADGE
          )
          const descH = isMapRoll ? 48 : 42
          const descFit = fitWrappedText(rc.descText, 360, descH, PX_FONT.BADGE, 12, 2)
          rc.desc.setRect(cx + 14, ty + 32, 364, descH)
          rc.desc.setFontSize(descFit.fontSize)
          rc.desc.setText(descFit.text)
          rc.desc.setColor(t.text)
          rc.desc.setOutline(ol)
          rc.stateTag.set(
            cx + 14,
            cy + cardH - 36,
            364,
            26,
            isMapRoll
              ? isLocked
                ? '★ 本局锁定战场'
                : isActive
                  ? '▲ 指针选中'
                  : '· 候选战场'
              : isActive
                ? '★ 当前选中战场'
                : '· 点击选择此图',
            isMapRoll
              ? isLocked
                ? STATUS_COLOR.warn
                : isActive
                  ? STATUS_COLOR.info
                  : t.footer
              : isActive
                ? STATUS_COLOR.warn
                : t.footer,
            PX_WHITE,
            t.outline,
            PX_FONT.BADGE
          )
          if (rc.click) {
            const wantClick = showSoloConfig
            if (wantClick !== rc.clickOn) {
              rc.clickOn = wantClick
              rc.click.SetActive(wantClick)
            }
            if (wantClick) {
              setBoxRect(rc.click, cx, cy, 392, cardH)
            }
          }
        }
      } else {
        for (let i = 0; i < modalUi.rollCards.length; i++) {
          const rc = modalUi.rollCards[i]
          if (rc.click && rc.clickOn) {
            rc.clickOn = false
            rc.click.SetActive(false)
          }
        }
      }

      if (showRosterList !== modalUi.lobbyVisible) {
        modalUi.lobbyVisible = showRosterList
        modalUi.lobbySubBg?.setActive(showRosterList)
        modalUi.lobbySubText?.setActive(showRosterList)
        if (!showRosterList) {
          hideArenaLobbyRows(modalUi.lobbyRows)
        }
      }
      if (showRosterList) {
        const listY = isHeroPick ? MODAL_Y + 194 : MODAL_Y + 116
        modalUi.lobbySubBg?.set(MODAL_X + 3 * PX_U, listY, MODAL_W - 6 * PX_U, 34, t.footer)
        if (modalUi.lobbySubText) {
          modalUi.lobbySubText.setRect(MODAL_CX, listY, MODAL_CW, 34)
          if (isHeroPick) {
            modalUi.lobbySubText.setText(
              smash.onlineMode
                ? `点击上方角色头像选角后，点击「锁定出战」 (${flowSec}s)`
                : `单人 + 3 AI 自动补位 · 点击上方选角后点击「锁定出战」`
            )
            modalUi.lobbySubText.setColor(STATUS_COLOR.info)
          } else {
            const blockReason = getSmashStartBlockReason(world)
            modalUi.lobbySubText.setText(
              blockReason !== '' ? blockReason : '全员已就绪，发起人可点击「开始随机抽图」'
            )
            modalUi.lobbySubText.setColor(
              blockReason === '' ? STATUS_COLOR.success : STATUS_COLOR.info
            )
          }
          modalUi.lobbySubText.setOutline(ol)
        }
        const pickMembers = smash.onlineMode
          ? smash.lobbyMembers
          : [
              {
                pid: 1,
                name: '玩家 (你)',
                heroId: world.player.heroId as 'tartaglia',
                slot: 'red' as const,
                ready: false
              },
              {
                pid: 2,
                name: 'AI1 (蓝队对手)',
                heroId: 'noelle' as const,
                slot: 'blue' as const,
                ready: true
              },
              {
                pid: 3,
                name: 'AI2 (红队队友)',
                heroId: 'diluc' as const,
                slot: 'red' as const,
                ready: true
              },
              {
                pid: 4,
                name: 'AI3 (蓝队对手)',
                heroId: 'jean' as const,
                slot: 'blue' as const,
                ready: true
              }
            ]
        renderArenaLobbyRows(
          modalUi.lobbyRows,
          pickMembers,
          smash.onlineMode ? world.mp.localPid : 1,
          MODAL_CX,
          listY + 42,
          MODAL_CW,
          isHeroPick ? 52 : 53,
          t,
          ol
        )
      }

      const showConfigLabels = showSoloConfig || isHeroPick
      if (showConfigLabels !== modalUi.configVisible) {
        modalUi.configVisible = showConfigLabels
        for (let i = 0; i < modalUi.configLabels.length; i++) {
          modalUi.configLabels[i].setActive(showConfigLabels)
        }
      }
      if (isHeroPick) {
        const curHero = getHeroProto(world.player.heroId)
        modalUi.configLabels[0].setActive(true)
        modalUi.configLabels[0].setRect(MODAL_CX, MODAL_Y + 148, MODAL_CW, 34)
        modalUi.configLabels[0].setText(
          `【${curHero.name} · ${curHero.roleTag}】${curHero.summary}`
        )
        modalUi.configLabels[0].setColor(KNOCK_COLOR_WARN)
        modalUi.configLabels[0].setOutline(ol)
        for (let i = 1; i < modalUi.configLabels.length; i++) {
          modalUi.configLabels[i].setActive(false)
        }
      } else if (showSoloConfig) {
        modalUi.configLabels[0].setActive(true)
        modalUi.configLabels[0].setRect(MODAL_CX, MODAL_Y + 122, 110, 32)
        modalUi.configLabels[0].setText('AI 强度：')
        modalUi.configLabels[0].setColor(t.text)
        modalUi.configLabels[0].setOutline(ol)
        for (let i = 1; i < modalUi.configLabels.length; i++) {
          modalUi.configLabels[i].setActive(false)
        }
      }

      const activeRuleList = isMapRoll
        ? isKothSelected
          ? KOTH_RULE_SECTIONS.slice(0, 3)
          : SMASH_RULE_SECTIONS.slice(0, 3)
        : isKothSelected
          ? KOTH_RULE_SECTIONS
          : SMASH_RULE_SECTIONS
      for (let i = 0; i < MAX_RULE_SECTIONS; i++) {
        const rs = modalUi.ruleSections[i]
        if (showRules && i < activeRuleList.length) {
          const sec = activeRuleList[i]
          if (!rs.visible) {
            rs.visible = true
            rs.box.setActive(true)
            rs.title.setActive(true)
            rs.body.setActive(true)
          }
          const sy = (smash.rulesOpen || isMapRoll ? MODAL_Y + 86 : MODAL_Y + 120) + i * 86
          rs.box.set(MODAL_CX, sy, MODAL_CW, 78, t.headerShade)
          rs.title.setRect(MODAL_CX + 12, sy + 6, MODAL_CW - 24, 24)
          rs.title.setText(sec.title)
          rs.title.setColor(KNOCK_COLOR_WARN)
          rs.title.setOutline(ol)
          rs.body.setRect(MODAL_CX + 12, sy + 30, MODAL_CW - 24, 46)
          rs.body.setText(sec.lines.join('\n'))
          rs.body.setColor(t.text)
          rs.body.setOutline(ol)
        } else if (rs.visible) {
          rs.visible = false
          rs.box.setActive(false)
          rs.title.setActive(false)
          rs.body.setActive(false)
        }
      }

      const sortedEnd = isMatchEnd
        ? [...smash.fighters].sort((a, b) => {
            if (isKothSelected) {
              if (Math.round(a.capPoints) !== Math.round(b.capPoints)) {
                return b.capPoints - a.capPoints
              }
              if (a.kills !== b.kills) return b.kills - a.kills
              return a.deaths - b.deaths
            }
            if (a.stocks !== b.stocks) return b.stocks - a.stocks
            if (a.eliminatedOrder !== b.eliminatedOrder) {
              if (a.eliminatedOrder === 0) return -1
              if (b.eliminatedOrder === 0) return 1
              return b.eliminatedOrder - a.eliminatedOrder
            }
            if (a.kos !== b.kos) return b.kos - a.kos
            return a.knockPct - b.knockPct
          })
        : []

      for (let i = 0; i < MAX_FIGHTERS; i++) {
        const er = modalUi.endRows[i]
        if (isMatchEnd && i < sortedEnd.length) {
          const f = sortedEnd[i]
          if (!er.visible) {
            er.visible = true
            er.card.setActive(true)
            er.slot.setActive(true)
            er.tag.setActive(true)
            er.statText.setActive(true)
          }
          const ry = MODAL_Y + 96 + i * 88
          er.card.set(MODAL_CX, ry, MODAL_CW, 78, t, f.slot === smash.winnerSlot, false)
          er.slot.set(MODAL_CX + 14, ry + 13, 52, t, getHeroPxPortrait(f.heroId), 'starter', true)
          er.card.title.setRect(MODAL_CX + 80, ry + 14, 300, 26)
          er.card.title.setText(`#${i + 1} ${f.name}`)
          er.card.title.setColor(f.isPlayer ? CYAN_SOFT : t.text)
          er.card.title.setOutline(ol)
          er.card.desc.setActive(true)
          er.card.desc.setRect(MODAL_CX + 80, ry + 42, 340, 22)
          er.card.desc.setText(
            isKothSelected
              ? `占点贡献 ${Math.round(f.capPoints)} 分  ·  输出击倒 ${f.kills}`
              : `剩余生命 ${formatSmashStocks(f.stocks, f.maxStocks)}  ·  最高受击 ${Math.round(f.maxKnockPct)}%`
          )
          er.card.desc.setColor(t.sub)
          er.card.desc.setOutline(ol)
          const endTagLabel =
            smash.matchType === 'team' || isKothSelected
              ? `${f.team === 'red' ? '红队' : '蓝队'}·${f.slot === smash.winnerSlot ? 'MVP' : isKothSelected ? '参战' : f.stocks > 0 ? '存活' : '出局'}`
              : f.slot === smash.winnerSlot
                ? '★ 本场冠军'
                : f.stocks > 0
                  ? '存活'
                  : '出局'
          const endTagColor =
            smash.matchType === 'team' || isKothSelected
              ? f.team === 'red'
                ? TEAM_RED_FILL
                : TEAM_BLUE_FILL
              : f.slot === smash.winnerSlot
                ? STATUS_COLOR.warn
                : t.headerShade
          er.tag.set(
            MODAL_CX + 460,
            ry + 24,
            106,
            26,
            endTagLabel,
            endTagColor,
            PX_WHITE,
            t.outline,
            PX_FONT.BADGE
          )
          er.statText.setRect(MODAL_CX + 580, ry + 20, MODAL_CW - 596, 36)
          er.statText.setText(
            isKothSelected
              ? `击倒 ${f.kills}   |   阵亡 ${f.deaths}`
              : `KO ${f.kos}   |   阵亡 ${f.deaths}`
          )
          er.statText.setColor(t.title)
          er.statText.setOutline(ol)
        } else if (er.visible) {
          er.visible = false
          er.card.setActive(false)
          er.slot.setActive(false)
          er.tag.setActive(false)
          er.statText.setActive(false)
        }
      }

      // 配置 / 等待区 / 抽图 / 选角 按钮布局与显隐
      const heroName = getHeroProto(world.player.heroId).name
      if (isMapRoll) {
        for (let i = 0; i < 12; i++) {
          if (i !== 8) setBtnSlot(modalUi.btns[i], t, false, 'secondary', '', { type: 'close_hub' })
        }
        modalUi.btns[8].btn.layout(MODAL_CX + 276, MODAL_Y + 478, 256, 44)
        setBtnSlot(
          modalUi.btns[8],
          t,
          canControl,
          'gold',
          '跳过抽图开始备战',
          { type: 'skip_map_roll' },
          false,
          PX_FONT.CAPTION
        )
      } else if (isHeroPick) {
        let localReady = false
        let localSlot = 'red'
        for (let i = 0; i < smash.lobbyMembers.length; i++) {
          const m = smash.lobbyMembers[i]
          if (m.pid === world.mp.localPid) {
            localReady = m.ready
            localSlot = m.slot
            break
          }
        }
        for (let i = 0; i < 4; i++) {
          modalUi.btns[i].btn.layout(MODAL_CX + i * 206, MODAL_Y + 90, 194, 44)
          const hid = PLAYABLE_HERO_IDS[i]
          const hp = getHeroProto(hid)
          const selected = world.player.heroId === hid
          setBtnSlot(
            modalUi.btns[i],
            t,
            true,
            selected ? 'gold' : 'secondary',
            selected ? `✓ ${hp.name}` : hp.name,
            { type: 'select_hero', heroId: hid },
            selected,
            PX_FONT.CAPTION
          )
        }
        for (let i = 4; i < 8; i++) {
          setBtnSlot(modalUi.btns[i], t, false, 'secondary', '', { type: 'close_hub' })
        }
        setBtnSlot(modalUi.btns[11], t, false, 'secondary', '', { type: 'close_hub' })
        for (let i = 0; i < 3; i++) {
          modalUi.btns[8 + i].btn.layout(MODAL_CX + i * 276, MODAL_Y + 478, 256, 44)
        }
        setBtnSlot(
          modalUi.btns[8],
          t,
          true,
          smash.onlineMode && localReady ? 'danger' : 'gold',
          smash.onlineMode && localReady ? '✓ 已锁定 (取消)' : '★ 锁定出战',
          { type: 'toggle_ready' },
          smash.onlineMode && localReady,
          PX_FONT.CAPTION
        )
        setBtnSlot(
          modalUi.btns[9],
          t,
          smash.onlineMode,
          localSlot === 'red' ? 'danger' : 'primary',
          localSlot === 'red' ? '红队 (点此切蓝队)' : '蓝队 (点此切红队)',
          { type: localSlot === 'red' ? 'join_blue' : 'join_red' },
          false,
          PX_FONT.CAPTION
        )
        setBtnSlot(
          modalUi.btns[10],
          t,
          true,
          'secondary',
          '查看本图规则',
          { type: 'toggle_rules', open: true },
          false,
          PX_FONT.CAPTION
        )
      } else if (showOnlineLobby) {
        let localLobbySlot = smash.matchType === 'team' ? 'red' : 'ffa'
        let localReady = false
        for (let i = 0; i < smash.lobbyMembers.length; i++) {
          const m = smash.lobbyMembers[i]
          if (m.pid === world.mp.localPid) {
            localLobbySlot = m.slot
            localReady = m.ready
            break
          }
        }
        for (let i = 0; i < 4; i++) {
          modalUi.btns[i].btn.layout(MODAL_CX + i * 206, MODAL_Y + 382, 194, 40)
          modalUi.btns[4 + i].btn.layout(MODAL_CX + i * 206, MODAL_Y + 432, 194, 40)
        }
        setBtnSlot(modalUi.btns[0], t, false, 'secondary', '', { type: 'close_hub' })
        setBtnSlot(modalUi.btns[1], t, false, 'secondary', '', { type: 'close_hub' })
        setBtnSlot(
          modalUi.btns[2],
          t,
          true,
          localReady ? 'danger' : 'primary',
          localReady ? '取消准备' : '★ 点击准备',
          { type: 'toggle_ready' },
          localReady
        )
        setBtnSlot(modalUi.btns[3], t, true, 'secondary', `换英雄 (${heroName})`, {
          type: 'switch_hero'
        })
        setBtnSlot(modalUi.btns[4], t, canControl, 'gold', '★ 开始随机抽图', {
          type: 'roll_random_map'
        })
        setBtnSlot(modalUi.btns[5], t, canControl, 'secondary', `生命:${smash.maxStocks}命(切换)`, {
          type: 'set_stocks',
          stocks: smash.maxStocks === 3 ? 5 : 3
        })
        setBtnSlot(modalUi.btns[6], t, true, 'primary', '查看玩法规则', {
          type: 'set_lobby_tab',
          tab: 'rules'
        })
        setBtnSlot(modalUi.btns[7], t, true, 'danger', '退出关卡', { type: 'exit_game' })
        for (let i = 8; i < 12; i++) {
          setBtnSlot(modalUi.btns[i], t, false, 'secondary', '', { type: 'close_hub' })
        }
      } else {
        modalUi.btns[5].btn.layout(MODAL_CX + 114, MODAL_Y + 120, 150, 36)
        modalUi.btns[6].btn.layout(MODAL_CX + 278, MODAL_Y + 120, 150, 36)
        for (let i = 0; i < 3; i++) {
          modalUi.btns[8 + i].btn.layout(MODAL_CX + i * 276, MODAL_Y + 478, 256, 44)
        }

        setBtnSlot(modalUi.btns[0], t, false, 'secondary', '', { type: 'close_hub' })
        setBtnSlot(modalUi.btns[1], t, false, 'secondary', '', { type: 'close_hub' })
        setBtnSlot(modalUi.btns[2], t, false, 'secondary', '', { type: 'close_hub' })
        setBtnSlot(modalUi.btns[3], t, false, 'secondary', '', { type: 'close_hub' })
        setBtnSlot(modalUi.btns[4], t, false, 'secondary', '', { type: 'close_hub' })
        setBtnSlot(
          modalUi.btns[5],
          t,
          showSoloConfig,
          canControl && smash.difficulty === 'entry' ? 'primary' : 'secondary',
          '入门 AI',
          { type: 'set_difficulty', difficulty: 'entry' },
          smash.difficulty === 'entry'
        )
        setBtnSlot(
          modalUi.btns[6],
          t,
          showSoloConfig,
          canControl && smash.difficulty === 'master' ? 'danger' : 'secondary',
          '精通 AI',
          { type: 'set_difficulty', difficulty: 'master' },
          smash.difficulty === 'master'
        )
        setBtnSlot(modalUi.btns[7], t, false, 'secondary', '', { type: 'close_hub' })
        setBtnSlot(modalUi.btns[11], t, false, 'secondary', '', { type: 'close_hub' })

        // 底部主操作按钮（8..10）
        if (smash.rulesOpen) {
          setBtnSlot(
            modalUi.btns[8],
            t,
            true,
            'gold',
            '继续对局',
            { type: 'toggle_rules', open: false },
            false,
            PX_FONT.CAPTION
          )
          setBtnSlot(
            modalUi.btns[9],
            t,
            canControl && !smash.onlineMode,
            'secondary',
            '返回大厅',
            { type: 'open_lobby' },
            false,
            PX_FONT.CAPTION
          )
          setBtnSlot(
            modalUi.btns[10],
            t,
            !smash.onlineMode,
            'danger',
            inPrep ? '关闭' : '返回准备图',
            inPrep ? { type: 'close_hub' } : { type: 'leave_smash' },
            false,
            PX_FONT.CAPTION
          )
        } else if (isMatchEnd) {
          if (smash.onlineMode) {
            setBtnSlot(
              modalUi.btns[8],
              t,
              true,
              'gold',
              '★ 结算退出',
              { type: 'exit_game' },
              false,
              PX_FONT.CAPTION
            )
            setBtnSlot(modalUi.btns[9], t, false, 'secondary', '', { type: 'close_hub' })
            setBtnSlot(modalUi.btns[10], t, false, 'secondary', '', { type: 'close_hub' })
          } else {
            setBtnSlot(
              modalUi.btns[8],
              t,
              true,
              'gold',
              '★ 下一局（重选地图）',
              { type: 'next_match' },
              false,
              PX_FONT.CAPTION
            )
            setBtnSlot(
              modalUi.btns[9],
              t,
              true,
              'primary',
              '重开本图',
              { type: 'restart_match' },
              false,
              PX_FONT.CAPTION
            )
            setBtnSlot(
              modalUi.btns[10],
              t,
              true,
              'danger',
              '返回备战大厅',
              { type: 'leave_smash' },
              false,
              PX_FONT.CAPTION
            )
          }
        } else if (smash.onlineMode) {
          setBtnSlot(modalUi.btns[8], t, false, 'secondary', '', { type: 'close_hub' })
          setBtnSlot(
            modalUi.btns[9],
            t,
            true,
            'primary',
            '回到等待区',
            { type: 'set_lobby_tab', tab: 'config' },
            false,
            PX_FONT.CAPTION
          )
          setBtnSlot(
            modalUi.btns[10],
            t,
            true,
            'danger',
            '退出关卡',
            { type: 'exit_game' },
            false,
            PX_FONT.CAPTION
          )
        } else {
          modalUi.btns[8].btn.layout(MODAL_CX + 276, MODAL_Y + 478, 260, 44)
          setBtnSlot(
            modalUi.btns[8],
            t,
            showSoloConfig,
            'gold',
            '★ 开始对局',
            { type: 'start_match' },
            false,
            PX_FONT.CAPTION
          )
          setBtnSlot(modalUi.btns[9], t, false, 'secondary', '', { type: 'close_hub' })
          setBtnSlot(modalUi.btns[10], t, false, 'secondary', '', { type: 'close_hub' })
        }
      }
    }
  }
}
