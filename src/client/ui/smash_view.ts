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

import { getHeroProto } from '../characters/index'
import type { Rgba } from '../maps/types'
import { getPvpMatchTypeLabel } from '../world/pvp_rules'
import {
  formatSmashStocks,
  getSmashKnockTier,
  SMASH_ARENA_MAP_ID,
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
import { truncateDisplayName } from '../world/utils'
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
import type { ClickableControl, HoverController } from './ui_kit'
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
  readonly stockText: PxText
  readonly metaText: PxText
  visible: boolean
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

  // 2. 局内顶部 Smash 战况栏 + [规则]/[重开]/[大厅] 按钮 + 倒计时/KO 横幅
  const hudUi: {
    group?: PxGroup
    topFrame?: PxFrame
    titleText?: PxText
    cards: HudFighterCard[]
    btns: SmashBtnSlot[]
    koTag?: PxTag
    koVisible: boolean
    cdGroup?: PxGroup
    cdFrame?: PxFrame
    cdTitle?: PxText
    cdSub?: PxText
    cdVisible: boolean
    visible: boolean
    lastSig: string
  } = {
    cards: [],
    btns: [],
    koVisible: false,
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
      hudUi.titleText = pk.text(topP, 'PxSmashHudTitle', PX_FONT.CAPTION, 'left', 'middle')
      hudUi.titleText.setActive(true)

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
        slot.btn.layout(676 + i * 68, 10, 62, 26)
        hudUi.btns.push(slot)
      }

      for (let i = 0; i < MAX_FIGHTERS; i++) {
        const frame = pk.frame(topP, `PxSmashCardFrame${i}`)
        const nameText = pk.text(topP, `PxSmashCardName${i}`, PX_FONT.BADGE, 'left', 'middle')
        const pctText = pk.text(topP, `PxSmashCardPct${i}`, PX_FONT.SUB, 'right', 'middle')
        const stockText = pk.text(topP, `PxSmashCardStock${i}`, PX_FONT.BADGE, 'left', 'middle')
        const metaText = pk.text(topP, `PxSmashCardMeta${i}`, PX_FONT.BADGE, 'right', 'middle')
        frame.setActive(false)
        nameText.setActive(false)
        pctText.setActive(false)
        stockText.setActive(false)
        metaText.setActive(false)
        hudUi.cards.push({
          frame,
          nameText,
          pctText,
          stockText,
          metaText,
          visible: false
        })
      }

      hudUi.koTag = pk.tag(topP, 'PxSmashKoBanner')
      hudUi.koTag.setActive(false)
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
      modalUi.panel = pk.panel(mP, 'PxSmashModalPanel', bindCursor, modalHover, undefined)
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
      const inArena = world.currentMap.id === SMASH_ARENA_MAP_ID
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
            '1~4 人混战 / 红蓝组队 · 累积击飞值轰出四向悬崖 KO\n支持 3命/5命、双难度 AI、苍风弹簧垫与乱斗道具球'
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
          r1.card.set(rowX, r1Y, rowW, 118, t, false, false)
          r1.card.title.setRect(rowX + 20, r1Y + 16, 420, 30)
          r1.card.title.setText('◇ 矿脉抢点（山丘之王 King of the Hill）')
          r1.card.title.setColor(t.sub)
          r1.card.title.setOutline(ol)
          r1.card.desc.setRect(rowX + 20, r1Y + 50, 480, 52)
          r1.card.desc.setText(
            '2v2 阵地拉扯 · A/B/C 三座矿点每 30 秒轮换激活\n把对手踹出矿圈抢占积分，率先达到 100 分获胜'
          )
          r1.card.desc.setColor(t.sub)
          r1.card.desc.setOutline(ol)
          r1.tag.set(
            rowX + rowW - 156,
            r1Y + 42,
            136,
            32,
            '敬请期待',
            t.headerShade,
            t.sub,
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
          hudUi.cdVisible = false
          hudUi.cdGroup?.setActive(false)
        }
      }
      if (showHud) {
        const secLeft = inPrepHud
          ? Math.max(0, Math.ceil(smash.prepCountdownTimer))
          : Math.max(0, Math.ceil(smash.matchTimer))
        let fSig = ''
        for (let i = 0; i < smash.fighters.length; i++) {
          const f = smash.fighters[i]
          fSig += `${f.slot}:${f.team}:${f.heroId}:${f.stocks}:${Math.round(f.knockPct)}:${f.kos}:${f.alive ? 1 : 0}:${f.galeBuffTimer > 0 ? 1 : 0};`
        }
        const koActive = smash.koBannerTimer > 0 && smash.koBannerText !== ''
        const cdActive = inArena && smash.phase === 'countdown'
        const cdNum = Math.max(1, Math.ceil(smash.countdownTimer))
        const hSig = `${t.id}|${inPrepHud ? 'prep' : smash.phase}|${smash.onlineMode ? 1 : 0}|${smash.matchType}|${secLeft}|${cdNum}|${canControl ? 1 : 0}|${world.player.heroId}|${koActive ? smash.koBannerText : ''}|${fSig}`

        if (hSig !== hudUi.lastSig) {
          hudUi.lastSig = hSig
          hudUi.topFrame?.set(390, 6, 500, 34, t, t.header, t.headerShade)
          if (hudUi.titleText) {
            hudUi.titleText.setRect(404, 8, 260, 30)
            hudUi.titleText.setText(
              inPrepHud
                ? smash.onlineMode
                  ? `★ 备战倒计时 · ${secLeft}s`
                  : '★ 备战大厅 · 自由热身'
                : smash.phase === 'countdown'
                  ? `★ 悬崖大乱斗 · 准备 ${cdNum}s`
                  : `★ 悬崖大乱斗 · 剩余 ${secLeft}s`
            )
            hudUi.titleText.setColor(t.title)
            hudUi.titleText.setOutline(t.titleOutline)
          }

          if (inPrepHud) {
            setBtnSlot(hudUi.btns[0], t, true, 'secondary', '切角色', { type: 'switch_hero' })
            setBtnSlot(hudUi.btns[1], t, true, 'gold', '规则', { type: 'toggle_rules', open: true })
            if (smash.onlineMode) {
              setBtnSlot(
                hudUi.btns[2],
                t,
                canControl,
                canControl ? 'primary' : 'secondary',
                canControl ? '开战' : '备战',
                { type: 'start_match' }
              )
            } else {
              setBtnSlot(hudUi.btns[2], t, true, 'primary', '开战', { type: 'open_lobby' })
            }
          } else {
            setBtnSlot(hudUi.btns[0], t, true, 'gold', '规则', { type: 'toggle_rules', open: true })
            setBtnSlot(hudUi.btns[1], t, canControl, 'secondary', '重开', { type: 'restart_match' })
            setBtnSlot(hudUi.btns[2], t, canControl, 'danger', '准备图', { type: 'open_lobby' })
          }

          const count = Math.min(MAX_FIGHTERS, smash.fighters.length)
          const cardW = 160
          const gap = 8
          const totalW = count * cardW + Math.max(0, count - 1) * gap
          const startX = Math.round(640 - totalW * 0.5)
          const cardY = 44

          for (let i = 0; i < MAX_FIGHTERS; i++) {
            const c = hudUi.cards[i]
            if (i < count) {
              const f = smash.fighters[i]
              if (!c.visible) {
                c.visible = true
                c.frame.setActive(true)
                c.nameText.setActive(true)
                c.pctText.setActive(true)
                c.stockText.setActive(true)
                c.metaText.setActive(true)
              }
              const cx = startX + i * (cardW + gap)
              const bg =
                f.stocks <= 0
                  ? CARD_BG_DEAD
                  : smash.matchType === 'team'
                    ? f.team === 'red'
                      ? TEAM_RED_CARD_BG
                      : TEAM_BLUE_CARD_BG
                    : f.isPlayer
                      ? CARD_BG_PLAYER
                      : CARD_BG_AI
              c.frame.set(cx, cardY, cardW, 52, t, bg, bg)

              c.nameText.setRect(cx + 8, cardY + 5, 92, 22)
              const teamMark =
                smash.matchType === 'team' ? (f.team === 'red' ? '[红]' : '[蓝]') : ''
              c.nameText.setText(
                teamMark !== ''
                  ? `${teamMark}${truncateDisplayName(f.name, 5)}`
                  : truncateDisplayName(f.name, 7)
              )
              c.nameText.setColor(f.isPlayer ? CYAN_SOFT : t.text)
              c.nameText.setOutline(ol)

              const pctVal = Math.round(f.knockPct)
              c.pctText.setRect(cx + 98, cardY + 3, 54, 24)
              c.pctText.setText(f.stocks > 0 ? `${pctVal}%` : '淘汰')
              c.pctText.setColor(f.stocks > 0 ? knockColorByPct(pctVal) : t.sub)
              c.pctText.setOutline(PX_TEXT_SHADOW)

              c.stockText.setRect(cx + 8, cardY + 28, 78, 20)
              c.stockText.setText(inPrepHud ? '热身对打' : formatSmashStocks(f.stocks, f.maxStocks))
              c.stockText.setColor(
                inPrepHud ? STATUS_COLOR.info : f.stocks > 0 ? STATUS_COLOR.warn : t.sub
              )
              c.stockText.setOutline(ol)

              c.metaText.setRect(cx + 84, cardY + 28, 68, 20)
              c.metaText.setText(
                inPrepHud
                  ? truncateDisplayName(getHeroProto(f.heroId).name, 5)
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
              c.stockText.setActive(false)
              c.metaText.setActive(false)
            }
          }

          if (koActive !== hudUi.koVisible) {
            hudUi.koVisible = koActive
            hudUi.koTag?.setActive(koActive)
          }
          if (koActive) {
            hudUi.koTag?.set(
              460,
              100,
              360,
              26,
              smash.koBannerText,
              STATUS_COLOR.danger,
              PX_WHITE,
              t.outline,
              PX_FONT.CAPTION
            )
          }

          if (cdActive !== hudUi.cdVisible) {
            hudUi.cdVisible = cdActive
            hudUi.cdGroup?.setActive(cdActive)
          }
          if (cdActive) {
            hudUi.cdFrame?.set(380, 240, 520, 120, t, t.header, t.headerShade)
            hudUi.cdTitle?.setRect(400, 254, 480, 42)
            hudUi.cdTitle?.setText('悬崖击飞大乱斗 · 准备开战')
            hudUi.cdTitle?.setColor(t.title)
            hudUi.cdTitle?.setOutline(t.titleOutline)
            hudUi.cdSub?.setRect(400, 302, 480, 42)
            hudUi.cdSub?.setText(`【 ${cdNum} 】`)
            hudUi.cdSub?.setColor(KNOCK_COLOR_WARN)
            hudUi.cdSub?.setOutline(PX_TEXT_SHADOW)
          }
        }
      }

      // ---- 3. 乱斗大厅 / 规则 / 结算战报 模态窗 ----
      const showModal =
        inArenaOrPrep &&
        !world.dialog.open &&
        (smash.phase === 'lobby' || smash.phase === 'match_end' || smash.rulesOpen)
      if (showModal !== modalUi.visible) {
        modalUi.visible = showModal
        modalUi.group?.setActive(showModal)
        if (!showModal) modalUi.lastSig = ''
      }
      if (!showModal) return

      const isMatchEnd = smash.phase === 'match_end' && !smash.rulesOpen
      const activeTab = smash.rulesOpen ? 'rules' : smash.lobbyTab
      const retSec =
        isMatchEnd && smash.onlineMode ? Math.max(0, Math.ceil(smash.returnLobbyTimer)) : 0
      let lobbySig = ''
      for (let i = 0; i < smash.lobbyMembers.length; i++) {
        const m = smash.lobbyMembers[i]
        lobbySig += `${m.pid}:${m.name}:${m.heroId}:${m.slot}:${m.ready ? 1 : 0};`
      }
      const mSig =
        `${t.id}|${smash.phase}|${smash.rulesOpen ? 1 : 0}|${activeTab}|${smash.onlineMode ? 1 : 0}|` +
        `${smash.matchType}|${smash.winnerTeam}|${world.player.heroId}|` +
        `${canControl ? 1 : 0}|${humanCount}|${smash.totalSlots}|${smash.aiCount}|${smash.maxStocks}|` +
        `${smash.difficulty}|${smash.winnerSlot}|${smash.fighters.length}|${controllerName}|${retSec}|${lobbySig}`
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

      if (isMatchEnd) {
        const won =
          smash.matchType === 'team'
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
          smash.matchType === 'team'
            ? smash.winnerTeam === 'red'
              ? '★ 红队获胜!'
              : smash.winnerTeam === 'blue'
                ? '★ 蓝队获胜!'
                : '◈ 双方平局!'
            : won
              ? '★ 悬崖乱斗胜利!'
              : '● 乱斗结算战报'
        const subLine = smash.onlineMode
          ? smash.matchType === 'team'
            ? `${retSec}s 后自动返回等待区`
            : `胜者：${winName} · ${retSec}s 后自动返回等待区`
          : smash.matchType === 'team'
            ? `参战人数 ${smash.fighters.length} 人 · 红蓝组队`
            : `胜者：${winName} · 参战人数 ${smash.fighters.length} 人`
        modalUi.panel?.set(MODAL_X, MODAL_Y, MODAL_W, MODAL_H, t, titleLine, subLine, undefined)
      } else {
        modalUi.panel?.set(
          MODAL_X,
          MODAL_Y,
          MODAL_W,
          MODAL_H,
          t,
          smash.rulesOpen
            ? '● 悬崖击飞大乱斗 · 玩法规则'
            : smash.onlineMode
              ? '★ 裂空浮岛 · 悬崖乱斗等待区'
              : '★ 裂空浮岛 · 悬崖击飞大乱斗',
          smash.onlineMode && !smash.rulesOpen
            ? `${getPvpMatchTypeLabel(smash.matchType)}模式 · ${smash.maxStocks}命制 · 发起人：${controllerName}`
            : '击飞值越高飞得越远，轰出四向悬崖即可拿分 KO',
          undefined
        )
      }

      // 页签显隐（对局大厅时可切换配置与规则；局内按规则时隐藏切页直接看规则）
      const showTabs = !isMatchEnd && !smash.rulesOpen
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
            i === 0 ? (smash.onlineMode ? '等待区与分队' : '对局配置') : '玩法与击飞规则',
            PX_FONT.CAPTION
          )
        }
      }

      const showConfig = !isMatchEnd && activeTab === 'config'
      const showOnlineLobby = showConfig && smash.onlineMode
      const showSoloConfig = showConfig && !smash.onlineMode
      const showRules = !isMatchEnd && activeTab === 'rules'

      // 联机等待区成员列表
      if (showOnlineLobby !== modalUi.lobbyVisible) {
        modalUi.lobbyVisible = showOnlineLobby
        modalUi.lobbySubBg?.setActive(showOnlineLobby)
        modalUi.lobbySubText?.setActive(showOnlineLobby)
        if (!showOnlineLobby) {
          hideArenaLobbyRows(modalUi.lobbyRows)
        }
      }
      if (showOnlineLobby) {
        modalUi.lobbySubBg?.set(MODAL_X + 3 * PX_U, MODAL_Y + 116, MODAL_W - 6 * PX_U, 34, t.footer)
        let redCount = 0
        let blueCount = 0
        for (let i = 0; i < smash.lobbyMembers.length; i++) {
          const m = smash.lobbyMembers[i]
          if (m.slot === 'red') redCount += 1
          else if (m.slot === 'blue') blueCount += 1
        }
        const blockReason = getSmashStartBlockReason(world)
        const unevenTag =
          smash.matchType === 'team' && redCount > 0 && blueCount > 0 && redCount !== blueCount
            ? `▲ 人数不均 (${redCount}v${blueCount})  |  `
            : ''
        if (modalUi.lobbySubText) {
          modalUi.lobbySubText.setRect(MODAL_CX, MODAL_Y + 116, MODAL_CW, 34)
          modalUi.lobbySubText.setText(
            blockReason !== ''
              ? `${unevenTag}${blockReason}`
              : `${unevenTag}全员已就绪，即将进入倒计时...`
          )
          modalUi.lobbySubText.setColor(
            blockReason === '' ? STATUS_COLOR.success : STATUS_COLOR.info
          )
          modalUi.lobbySubText.setOutline(ol)
        }
        renderArenaLobbyRows(
          modalUi.lobbyRows,
          smash.lobbyMembers,
          world.mp.localPid,
          MODAL_CX,
          MODAL_Y + 158,
          MODAL_CW,
          53,
          t,
          ol
        )
      }

      // 单人配置项说明文本
      if (showSoloConfig !== modalUi.configVisible) {
        modalUi.configVisible = showSoloConfig
        for (let i = 0; i < modalUi.configLabels.length; i++) {
          modalUi.configLabels[i].setActive(showSoloConfig)
        }
      }
      if (showSoloConfig) {
        const cfgTexts = ['参战人数：', '生命数量：', 'AI 强度：', '对战赛制：']
        const cfgYs = [MODAL_Y + 194, MODAL_Y + 250, MODAL_Y + 306, MODAL_Y + 362]
        for (let i = 0; i < modalUi.configLabels.length; i++) {
          const lbl = modalUi.configLabels[i]
          lbl.setActive(true)
          lbl.setRect(MODAL_CX, cfgYs[i], 140, 28)
          lbl.setText(cfgTexts[i])
          lbl.setColor(t.text)
          lbl.setOutline(ol)
        }
      }

      // 规则页签卡片
      for (let i = 0; i < MAX_RULE_SECTIONS; i++) {
        const rs = modalUi.ruleSections[i]
        if (showRules && i < SMASH_RULE_SECTIONS.length) {
          const sec = SMASH_RULE_SECTIONS[i]
          if (!rs.visible) {
            rs.visible = true
            rs.box.setActive(true)
            rs.title.setActive(true)
            rs.body.setActive(true)
          }
          const sy = (smash.rulesOpen ? MODAL_Y + 86 : MODAL_Y + 120) + i * 86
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

      // 结算榜单行
      const sortedEnd = isMatchEnd
        ? [...smash.fighters].sort((a, b) => {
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
            `剩余生命 ${formatSmashStocks(f.stocks, f.maxStocks)}  ·  最高受击 ${Math.round(f.maxKnockPct)}%`
          )
          er.card.desc.setColor(t.sub)
          er.card.desc.setOutline(ol)
          const endTagLabel =
            smash.matchType === 'team'
              ? `${f.team === 'red' ? '红队' : '蓝队'}·${f.slot === smash.winnerSlot ? 'MVP' : f.stocks > 0 ? '存活' : '出局'}`
              : f.slot === smash.winnerSlot
                ? '★ 本场冠军'
                : f.stocks > 0
                  ? '存活'
                  : '出局'
          const endTagColor =
            smash.matchType === 'team'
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
          er.statText.setText(`KO ${f.kos}   |   阵亡 ${f.deaths}`)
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

      // 配置 / 等待区按钮布局与显隐
      const heroName = getHeroProto(world.player.heroId).name
      if (showOnlineLobby) {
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
        const isTeam = smash.matchType === 'team'
        setBtnSlot(
          modalUi.btns[0],
          t,
          isTeam,
          localLobbySlot === 'red' ? 'danger' : 'secondary',
          localLobbySlot === 'red' ? '✓ 已在红队' : '加入红队',
          { type: 'join_red' },
          localLobbySlot === 'red'
        )
        setBtnSlot(
          modalUi.btns[1],
          t,
          isTeam,
          localLobbySlot === 'blue' ? 'primary' : 'secondary',
          localLobbySlot === 'blue' ? '✓ 已在蓝队' : '加入蓝队',
          { type: 'join_blue' },
          localLobbySlot === 'blue'
        )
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
        setBtnSlot(
          modalUi.btns[4],
          t,
          canControl,
          'secondary',
          smash.matchType === 'team' ? '赛制:组队(切换)' : '赛制:混战(切换)',
          { type: 'toggle_match_type' }
        )
        setBtnSlot(modalUi.btns[5], t, canControl, 'secondary', `生命:${smash.maxStocks}命(切换)`, {
          type: 'set_stocks',
          stocks: smash.maxStocks === 3 ? 5 : 3
        })
        setBtnSlot(modalUi.btns[6], t, true, 'primary', '查看击飞规则', {
          type: 'set_lobby_tab',
          tab: 'rules'
        })
        setBtnSlot(modalUi.btns[7], t, true, 'danger', '返回城镇', { type: 'leave_smash' })
        for (let i = 8; i < 12; i++) {
          setBtnSlot(modalUi.btns[i], t, false, 'secondary', '', { type: 'close_hub' })
        }
      } else {
        for (let i = 0; i < 3; i++) {
          modalUi.btns[i].btn.layout(MODAL_CX + 148 + i * 164, MODAL_Y + 188, 150, 38)
        }
        for (let i = 0; i < 2; i++) {
          modalUi.btns[3 + i].btn.layout(MODAL_CX + 148 + i * 164, MODAL_Y + 244, 150, 38)
          modalUi.btns[5 + i].btn.layout(MODAL_CX + 148 + i * 164, MODAL_Y + 300, 150, 38)
        }
        modalUi.btns[7].btn.layout(MODAL_CX + 148, MODAL_Y + 356, 174, 38)
        modalUi.btns[11].btn.layout(MODAL_CX + 148 + 188, MODAL_Y + 356, 174, 38)
        for (let i = 0; i < 3; i++) {
          modalUi.btns[8 + i].btn.layout(MODAL_CX + i * 276, MODAL_Y + 478, 256, 44)
        }

        setBtnSlot(
          modalUi.btns[0],
          t,
          showSoloConfig,
          canControl && smash.totalSlots === 2 ? 'primary' : 'secondary',
          '2人单挑',
          { type: 'set_total_slots', total: 2 },
          smash.totalSlots === 2
        )
        setBtnSlot(
          modalUi.btns[1],
          t,
          showSoloConfig,
          canControl && smash.totalSlots === 3 ? 'primary' : 'secondary',
          '3人混战',
          { type: 'set_total_slots', total: 3 },
          smash.totalSlots === 3
        )
        setBtnSlot(
          modalUi.btns[2],
          t,
          showSoloConfig,
          canControl && smash.totalSlots === 4 ? 'primary' : 'secondary',
          '4人混战',
          { type: 'set_total_slots', total: 4 },
          smash.totalSlots === 4
        )
        setBtnSlot(
          modalUi.btns[3],
          t,
          showSoloConfig,
          canControl && smash.maxStocks === 3 ? 'primary' : 'secondary',
          '3 命制',
          { type: 'set_stocks', stocks: 3 },
          smash.maxStocks === 3
        )
        setBtnSlot(
          modalUi.btns[4],
          t,
          showSoloConfig,
          canControl && smash.maxStocks === 5 ? 'primary' : 'secondary',
          '5 命制',
          { type: 'set_stocks', stocks: 5 },
          smash.maxStocks === 5
        )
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
        setBtnSlot(
          modalUi.btns[7],
          t,
          showSoloConfig,
          smash.matchType === 'team' ? 'primary' : 'secondary',
          smash.matchType === 'team' ? '赛制:红蓝组队' : '赛制:自由混战',
          { type: 'toggle_match_type' },
          smash.matchType === 'team'
        )
        setBtnSlot(modalUi.btns[11], t, showSoloConfig, 'secondary', `换英雄 (${heroName})`, {
          type: 'switch_hero'
        })

        // 底部主操作按钮（8..10）
        if (smash.rulesOpen) {
          setBtnSlot(
            modalUi.btns[8],
            t,
            true,
            'gold',
            '继续战斗',
            { type: 'toggle_rules', open: false },
            false,
            PX_FONT.CAPTION
          )
          setBtnSlot(
            modalUi.btns[9],
            t,
            canControl,
            'secondary',
            '返回等待区',
            { type: 'open_lobby' },
            false,
            PX_FONT.CAPTION
          )
          setBtnSlot(
            modalUi.btns[10],
            t,
            true,
            'danger',
            inPrep ? '热身大厅' : '返回准备图',
            inPrep ? { type: 'open_lobby' } : { type: 'leave_smash' },
            false,
            PX_FONT.CAPTION
          )
        } else if (isMatchEnd) {
          setBtnSlot(
            modalUi.btns[8],
            t,
            canControl,
            'gold',
            '再来一局',
            { type: 'restart_match' },
            false,
            PX_FONT.CAPTION
          )
          setBtnSlot(
            modalUi.btns[9],
            t,
            true,
            'primary',
            '回到等待区',
            { type: 'open_lobby' },
            false,
            PX_FONT.CAPTION
          )
          setBtnSlot(
            modalUi.btns[10],
            t,
            true,
            'danger',
            inPrep ? '热身大厅' : '返回准备图',
            inPrep ? { type: 'open_lobby' } : { type: 'leave_smash' },
            false,
            PX_FONT.CAPTION
          )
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
            inPrep ? '热身大厅' : '返回准备图',
            inPrep ? { type: 'open_lobby' } : { type: 'leave_smash' },
            false,
            PX_FONT.CAPTION
          )
        } else {
          setBtnSlot(
            modalUi.btns[8],
            t,
            true,
            'gold',
            '★ 立即开战',
            { type: 'start_match' },
            false,
            PX_FONT.CAPTION
          )
          setBtnSlot(
            modalUi.btns[9],
            t,
            true,
            activeTab === 'config' ? 'primary' : 'secondary',
            activeTab === 'config' ? '查看击飞规则' : '回到对局配置',
            { type: 'set_lobby_tab', tab: activeTab === 'config' ? 'rules' : 'config' },
            false,
            PX_FONT.CAPTION
          )
          setBtnSlot(
            modalUi.btns[10],
            t,
            true,
            'danger',
            inPrep ? '热身大厅' : '返回准备图',
            inPrep ? { type: 'open_lobby' } : { type: 'leave_smash' },
            false,
            PX_FONT.CAPTION
          )
        }
      }
    }
  }
}
