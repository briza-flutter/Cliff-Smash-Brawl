/**
 * 悬崖大乱斗 - 「备战教官 · 切换出战角色」面板视图（参考 2d_rpg 英雄小屋名录）
 * 展示 4 位可玩角色的像素头像、称号武器、定位标签与技能机制说明。
 */

import type { ClientUIBaseControl, CursorEventType } from 'genshin-ts/runtime/lua'

import { getHeroProto, PLAYABLE_HERO_IDS } from '../characters/index'
import type { Rgba } from '../maps/types'
import type { MapleWorld } from '../world'
import { clamp, fitWrappedText } from '../world/utils'
import { getWorldActionHint } from './keybindings'
import { getHeroPxPortrait } from './pixel_icons'
import {
  PX_U,
  type PixelKit,
  type PxBackdrop,
  type PxButton,
  type PxGroup,
  type PxItemSlot,
  type PxPanel,
  type PxRect,
  type PxRowCard,
  type PxTag,
  type PxText
} from './pixel_kit'
import {
  createModalOutsideCloser,
  setBoxRect,
  type ClickableControl,
  type HoverController,
  type ModalOutsideCloser
} from './ui_kit'
import {
  PX_FONT,
  PX_WHITE,
  resolveUiTheme,
  STATUS_COLOR,
  themeTextOutline
} from './ui_theme'

export interface HeroPanelViewCallbacks {
  onSelectIndex(this: void, idx: number): void
  onConfirm(this: void): void
  onClose(this: void): void
}

type HeroCursorBinder = (
  this: void,
  control: ClickableControl,
  event: CursorEventType,
  callback: (this: void) => void
) => void

export interface HeroPanelView {
  init(
    this: void,
    pk: PixelKit,
    modalLayer: ClientUIBaseControl,
    bindCursor: HeroCursorBinder,
    modalHover: HoverController | undefined,
    callbacks: HeroPanelViewCallbacks
  ): void
  render(
    this: void,
    world: MapleWorld,
    isMobile: boolean,
    isController: boolean
  ): void
}

const PANEL_X = 160
const PANEL_Y = 76
const PANEL_W = 960
const PANEL_H = 568
const CARD_W = 446
const CARD_H = 186
const CARD_GAP_X = 20
const CARD_GAP_Y = 16
const MAX_CARDS = 4

interface HeroCardHandle {
  readonly card: PxRowCard
  readonly portrait: PxItemSlot
  readonly roleTag: PxTag
  readonly summary: PxText
  readonly stateTag: PxTag
  readonly click?: ClickableControl
  clickOn: boolean
}

export function createHeroPanelView(): HeroPanelView {
  let worldRef: MapleWorld | undefined
  let root: PxGroup | undefined
  let backdrop: PxBackdrop | undefined
  let outsideCloser: ModalOutsideCloser | undefined
  let panel: PxPanel | undefined
  const cards: HeroCardHandle[] = []
  let actionLine: PxRect | undefined
  let hintText: PxText | undefined
  let confirmBtn: PxButton | undefined

  let lastOpen = false
  let lastSig = ''

  const canAct = (): boolean => worldRef === undefined || !worldRef.dialog.open

  return {
    init(
      pk: PixelKit,
      modalLayer: ClientUIBaseControl,
      bindCursor: HeroCursorBinder,
      modalHover: HoverController | undefined,
      callbacks: HeroPanelViewCallbacks
    ): void {
      const lua = pk.lua
      root = pk.group(modalLayer, 'PxHeroSwitchRoot')
      const rp = root.ctrl ?? modalLayer

      backdrop = pk.backdrop(rp, 'PxHeroSwitchBackdrop')
      backdrop.setActive(true)
      outsideCloser = createModalOutsideCloser(
        lua,
        pk.ui,
        rp,
        pk.prefabs.btn,
        'PxHeroSwitchModal',
        bindCursor,
        () => {
          if (canAct()) callbacks.onClose()
        }
      )
      panel = pk.panel(rp, 'PxHeroSwitchPanel', bindCursor, modalHover, () => {
        if (canAct()) callbacks.onClose()
      })
      panel.setActive(true)

      for (let i = 0; i < MAX_CARDS; i++) {
        const cardIdx = i
        const col = i % 2
        const row = Math.floor(i / 2)
        const cx = PANEL_X + 24 + col * (CARD_W + CARD_GAP_X)
        const cy = PANEL_Y + 72 + row * (CARD_H + CARD_GAP_Y)

        const card = pk.rowCard(rp, `PxHeroSwitchCard_${i}`)
        const portrait = pk.slot(rp, `PxHeroSwitchPortrait_${i}`)
        const roleTag = pk.tag(rp, `PxHeroSwitchRole_${i}`)
        const summary = pk.text(rp, `PxHeroSwitchSummary_${i}`, PX_FONT.CAPTION, 'left', 'top')
        const stateTag = pk.tag(rp, `PxHeroSwitchState_${i}`)
        card.setActive(true)
        card.desc.setActive(true)
        portrait.setActive(true)
        roleTag.setActive(true)
        summary.setActive(true)
        stateTag.setActive(true)

        const click = pk.ui.findOrSpawnClickable(
          rp,
          pk.prefabs.btn,
          `PxHeroSwitchClick_${i}`,
          cx,
          cy,
          CARD_W,
          CARD_H
        )
        if (click !== undefined) {
          bindCursor(click, lua.Enum.CursorEventType.CursorClick, () => {
            if (!canAct()) return
            if (worldRef !== undefined && worldRef.selectedHeroIdx === cardIdx) {
              callbacks.onConfirm()
            } else {
              callbacks.onSelectIndex(cardIdx)
            }
          })
          click.SetActive(false)
        }

        cards.push({
          card,
          portrait,
          roleTag,
          summary,
          stateTag,
          clickOn: false,
          ...(click !== undefined ? { click } : {})
        })
      }

      actionLine = pk.rect(rp, 'PxHeroSwitchLine')
      actionLine.setActive(true)
      hintText = pk.text(rp, 'PxHeroSwitchHint', PX_FONT.CAPTION, 'left', 'middle')
      hintText.setActive(true)
      confirmBtn = pk.button(rp, 'PxHeroSwitchConfirm', bindCursor, modalHover, () => {
        if (canAct()) callbacks.onConfirm()
      })
      confirmBtn.layout(PANEL_X + PANEL_W - 24 - 220, PANEL_Y + PANEL_H - 64, 220, 42)
      confirmBtn.setActive(true)

      root.setActive(false)
    },

    render(world: MapleWorld, isMobile: boolean, isController: boolean): void {
      worldRef = world
      const open = world.heroPanelOpen && !world.dialog.open
      if (!open) {
        if (lastOpen) {
          lastOpen = false
          lastSig = ''
          root?.setActive(false)
          outsideCloser?.sync(false, world.viewW, world.viewH, PANEL_X, PANEL_Y, PANEL_W, PANEL_H)
          for (let i = 0; i < cards.length; i++) {
            const c = cards[i]
            if (c.click && c.clickOn) {
              c.clickOn = false
              c.click.SetActive(false)
            }
          }
        }
        return
      }

      const heroCount = Math.min(MAX_CARDS, PLAYABLE_HERO_IDS.length)
      const selIdx = clamp(world.selectedHeroIdx, 0, Math.max(0, heroCount - 1))
      const t = resolveUiTheme(world)
      const interactKey = getWorldActionHint(world, 'interact')
      const sig = `${t.id}|${world.player.heroId}|${selIdx}|${isMobile ? 1 : 0}|${isController ? 1 : 0}|${interactKey}`
      if (lastOpen && sig === lastSig) return
      lastOpen = true
      lastSig = sig

      root?.setActive(true)
      const ol = themeTextOutline(t)
      backdrop?.set(1280, 720, t.backdrop)
      outsideCloser?.sync(true, world.viewW, world.viewH, PANEL_X, PANEL_Y, PANEL_W, PANEL_H)
      panel?.set(
        PANEL_X,
        PANEL_Y,
        PANEL_W,
        PANEL_H,
        t,
        '★ 备战教官 · 切换出战角色',
        '选择任意角色立即切换，并在备战大厅热身试招',
        '× 关闭'
      )

      const curHeroId = world.player.heroId
      const selectedHeroId = PLAYABLE_HERO_IDS[selIdx]

      for (let i = 0; i < MAX_CARDS; i++) {
        const ch = cards[i]
        if (i < heroCount) {
          const hid = PLAYABLE_HERO_IDS[i]
          const hp = getHeroProto(hid)
          const isCurrent = hid === curHeroId
          const isSelected = i === selIdx
          const col = i % 2
          const row = Math.floor(i / 2)
          const cx = PANEL_X + 24 + col * (CARD_W + CARD_GAP_X)
          const cy = PANEL_Y + 72 + row * (CARD_H + CARD_GAP_Y)

          ch.card.setActive(true)
          ch.card.set(cx, cy, CARD_W, CARD_H, t, isSelected, false)
          ch.portrait.setActive(true)
          ch.portrait.set(
            cx + 14,
            cy + 16,
            76,
            t,
            getHeroPxPortrait(hid),
            isCurrent ? 'legend' : 'rare',
            isSelected
          )

          const textX = cx + 104
          const textW = CARD_W - 118
          ch.card.title.setRect(textX, cy + 14, 168, 28)
          ch.card.title.setFontSize(PX_FONT.HEAD)
          ch.card.title.setText(hp.name)
          ch.card.title.setColor(isSelected ? t.title : t.text)
          ch.card.title.setOutline(ol)

          const roleBg: Rgba = [
            Math.max(24, Math.min(180, Math.round(hp.themeColor[0] * 0.68))),
            Math.max(24, Math.min(180, Math.round(hp.themeColor[1] * 0.68))),
            Math.max(24, Math.min(180, Math.round(hp.themeColor[2] * 0.68))),
            245
          ]
          ch.roleTag.setActive(true)
          ch.roleTag.set(
            cx + CARD_W - 168,
            cy + 16,
            154,
            24,
            hp.roleTag,
            roleBg,
            PX_WHITE,
            t.outline,
            PX_FONT.BADGE
          )

          ch.card.desc.setActive(true)
          ch.card.desc.setRect(textX, cy + 44, textW, 22)
          ch.card.desc.setFontSize(PX_FONT.BADGE)
          ch.card.desc.setText(`${hp.title} · ${hp.weaponName}`)
          ch.card.desc.setColor(t.sub)
          ch.card.desc.setOutline(ol)

          const sumFit = fitWrappedText(hp.summary, textW, 64, PX_FONT.CAPTION, PX_FONT.BADGE, 3)
          ch.summary.setActive(true)
          ch.summary.setRect(textX, cy + 72, textW, 64)
          ch.summary.setFontSize(sumFit.fontSize)
          ch.summary.setText(sumFit.text)
          ch.summary.setColor(t.text)
          ch.summary.setOutline(ol)

          const stateLabel =
            isCurrent && isSelected
              ? '✓ 当前出战 · 已选中'
              : isCurrent
                ? '✓ 当前出战'
                : isSelected
                  ? '▲ 已选中（再次点击切换）'
                  : '· 点击选择此角色'
          const stateBg = isCurrent
            ? STATUS_COLOR.success
            : isSelected
              ? STATUS_COLOR.warn
              : t.footer
          ch.stateTag.setActive(true)
          ch.stateTag.set(
            textX,
            cy + 146,
            188,
            24,
            stateLabel,
            stateBg,
            PX_WHITE,
            t.outline,
            PX_FONT.BADGE
          )

          if (ch.click) {
            if (!ch.clickOn) {
              ch.clickOn = true
              ch.click.SetActive(true)
            }
            setBoxRect(ch.click, cx, cy, CARD_W, CARD_H)
          }
        } else {
          ch.card.setActive(false)
          ch.portrait.setActive(false)
          ch.roleTag.setActive(false)
          ch.summary.setActive(false)
          ch.stateTag.setActive(false)
          if (ch.click && ch.clickOn) {
            ch.clickOn = false
            ch.click.SetActive(false)
          }
        }
      }

      const footY = PANEL_Y + PANEL_H - 64
      actionLine?.set(PANEL_X + 24, footY - 12, PANEL_W - 48, PX_U, t.trim)
      if (hintText) {
        hintText.setRect(PANEL_X + 24, footY, PANEL_W - 280, 42)
        hintText.setText(
          isMobile
            ? '点击角色卡片选择 · 再次点击或点右侧确认切换'
            : isController
              ? '摇杆切换角色 · 按交互键确认出战 · 返回键关闭'
              : `[A / D] 切换角色  |  [${interactKey}] 确认出战  |  [ESC / ×] 关闭`
        )
        hintText.setColor(t.sub)
        hintText.setOutline(ol)
      }
      if (confirmBtn) {
        const isSameHero = selectedHeroId === curHeroId
        confirmBtn.style(
          t,
          isSameHero ? 'secondary' : 'gold',
          'idle',
          isSameHero ? '✓ 保持当前角色' : '★ 确认切换出战',
          PX_FONT.CAPTION
        )
      }
    }
  }
}
