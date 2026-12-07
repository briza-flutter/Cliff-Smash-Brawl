/**
 * 悬浮乱斗 - 「角色档案」弹窗视图（像素风，参考 2d_rpg）
 * 展示当前出战角色：
 * - 左栏：像素头像 + 角色名 / 职业称号 / 简介、2×4 实时属性、当前模式与切角说明
 * - 右栏：角色技能（全部分类 / 连招派生 / 绝技大招 / 被动觉醒 + 技能详情）
 */

import type { ClientUIBaseControl, CursorEventType } from 'genshin-ts/runtime/lua'

import {
  formatSkillKeyCombo,
  formatSkillMultiplier,
  getFilteredSortedHeroSkills,
  getHeroProto,
  type HeroSkillCatalogEntry,
  type HeroSkillCategory,
  type SkillKeyHints
} from '../characters/index'
import type { Rgba } from '../maps/types'
import type { MapleWorld } from '../world'
import { resolveSafeHeroId } from '../world/hero_profiles'
import { fitWrappedText } from '../world/utils'
import { formatCombatBindingSummary, getWorldActionHint } from './keybindings'
import { getHeroPxPortrait } from './pixel_icons'
import {
  PX_U,
  type PixelKit,
  type PxBackdrop,
  type PxButton,
  type PxGroup,
  type PxImage,
  type PxItemSlot,
  type PxPanel,
  type PxRect,
  type PxRowCard,
  type PxText
} from './pixel_kit'
import {
  createModalOutsideCloser,
  type ClickableControl,
  type HoverController,
  type ModalOutsideCloser
} from './ui_kit'
import { PX_FONT, resolveUiTheme, themeTextOutline } from './ui_theme'

export interface CharPanelViewCallbacks {
  onClose(this: void): void
}

type CharCursorBinder = (
  this: void,
  control: ClickableControl,
  event: CursorEventType,
  callback: (this: void) => void
) => void

export interface CharPanelView {
  init(
    this: void,
    pk: PixelKit,
    modalLayer: ClientUIBaseControl,
    bindCursor: CharCursorBinder,
    modalHover: HoverController | undefined,
    callbacks: CharPanelViewCallbacks
  ): void
  render(
    this: void,
    world: MapleWorld,
    isMobile: boolean,
    isController: boolean,
    isKb: boolean
  ): void
}

const PANEL_X = 40
const PANEL_Y = 30
const PANEL_W = 1200
const PANEL_H = 660
const CX = PANEL_X + 24
const CW = PANEL_W - 48
const TOP = PANEL_Y + 78
const ACTION_Y = PANEL_Y + PANEL_H - 24 - 48
const BOTTOM = ACTION_Y - 14

const LEFT_W = 320
const RX = CX + LEFT_W + 24
const RW = CX + CW - RX

const STAT_COUNT = 8
const SKILL_PAGE_SIZE = 6
const SKILL_CARD_H = 104

const SKILL_CATEGORIES: ReadonlyArray<{ readonly id: HeroSkillCategory; readonly label: string }> =
  [
    { id: 'all', label: '全部' },
    { id: 'combo', label: '连招派生' },
    { id: 'special', label: '绝技大招' },
    { id: 'passive', label: '被动觉醒' }
  ]

const STAT_LABELS: readonly string[] = [
  '攻击力',
  '防御力',
  '生命',
  'SP',
  '暴击 / 暴抗',
  '暴击伤害',
  '攻击速度',
  '移动速度'
]

function formatAtkSpeedPct(atkSpeed: number): number {
  const safe = atkSpeed > 0.05 ? atkSpeed : 1
  return Math.round(safe * 100)
}

export function createCharPanelView(): CharPanelView {
  let worldRef: MapleWorld | undefined
  let root: PxGroup | undefined
  let backdrop: PxBackdrop | undefined
  let outsideCloser: ModalOutsideCloser | undefined
  let panel: PxPanel | undefined

  // 左栏
  let profileCard: PxRowCard | undefined
  let portrait: PxItemSlot | undefined
  let roleTagText: PxText | undefined
  let summaryText: PxText | undefined
  let statsCard: PxRowCard | undefined
  const statLabels: PxText[] = []
  const statValues: PxText[] = []
  const statLines: PxRect[] = []
  let modeCard: PxRowCard | undefined

  // 右栏：角色技能
  const catBtns: PxButton[] = []
  let skillPager: PxButton | undefined
  const skillCards: PxRowCard[] = []
  const skillFrames: PxItemSlot[] = []
  const skillIcons: PxImage[] = []
  const skillMults: PxText[] = []
  const skillClicks: Array<ClickableControl | undefined> = []
  let skillDetail: PxRowCard | undefined
  let skillDetailFrame: PxItemSlot | undefined
  let skillDetailIcon: PxImage | undefined
  let skillDetailMult: PxText | undefined
  let skillDetailDesc: PxText | undefined

  // 底部
  let actionLine: PxRect | undefined
  let hintText: PxText | undefined
  let closeBtn: PxButton | undefined

  let skillCategory: HeroSkillCategory = 'all'
  let skillPage = 0
  let selectedSkillId = ''
  let lastSkillsHeroId = ''
  let curHeroId = ''
  let lastOpen = false
  let lastSig = ''

  /** 弹窗（Dialog）打开时屏蔽档案内的点击 */
  const canAct = (): boolean => worldRef === undefined || !worldRef.dialog.open
  const refresh = (): void => {
    lastSig = ''
  }

  return {
    init(
      pk: PixelKit,
      modalLayer: ClientUIBaseControl,
      bindCursor: CharCursorBinder,
      modalHover: HoverController | undefined,
      callbacks: CharPanelViewCallbacks
    ): void {
      const lua = pk.lua
      const click = (parent: ClientUIBaseControl, name: string, fn: (this: void) => void) => {
        const c = pk.ui.findOrSpawnClickable(parent, pk.prefabs.btn, name, 0, 0, 10, 10)
        if (c) {
          bindCursor(c, lua.Enum.CursorEventType.CursorClick, () => {
            if (canAct()) fn()
          })
          c.SetActive(false)
        }
        return c
      }
      const btn = (parent: ClientUIBaseControl, name: string, fn: (this: void) => void): PxButton =>
        pk.button(parent, name, bindCursor, modalHover, () => {
          if (canAct()) fn()
        })

      root = pk.group(modalLayer, 'PxCharRoot')
      const rp = root.ctrl ?? modalLayer
      backdrop = pk.backdrop(rp, 'PxCharBackdrop')
      backdrop.setActive(true)
      outsideCloser = createModalOutsideCloser(
        lua,
        pk.ui,
        rp,
        pk.prefabs.btn,
        'PxCharModal',
        bindCursor,
        () => {
          if (canAct()) callbacks.onClose()
        }
      )
      panel = pk.panel(rp, 'PxCharPanel', bindCursor, modalHover, () => {
        if (canAct()) callbacks.onClose()
      })
      panel.setActive(true)

      // ---------- 左栏 ----------
      profileCard = pk.rowCard(rp, 'PxCharProfile')
      profileCard.setActive(true)
      portrait = pk.slot(rp, 'PxCharPortrait')
      portrait.setActive(true)
      roleTagText = pk.text(rp, 'PxCharRoleTag', PX_FONT.CAPTION, 'left', 'middle')
      roleTagText.setActive(true)
      summaryText = pk.text(rp, 'PxCharSummary', PX_FONT.BADGE, 'left', 'top')
      summaryText.setActive(true)

      statsCard = pk.rowCard(rp, 'PxCharStats')
      statsCard.setActive(true)
      for (let i = 0; i < STAT_COUNT; i++) {
        const lb = pk.text(rp, `PxCharStatLb${i}`, PX_FONT.BADGE, 'left', 'middle')
        const va = pk.text(rp, `PxCharStatVa${i}`, PX_FONT.SUB, 'left', 'middle')
        lb.setActive(true)
        va.setActive(true)
        statLabels.push(lb)
        statValues.push(va)
        if (i % 2 === 0 && i < STAT_COUNT - 2) {
          const ln = pk.rect(rp, `PxCharStatLn${i}`)
          ln.setActive(true)
          statLines.push(ln)
        }
      }
      modeCard = pk.rowCard(rp, 'PxCharMode')
      modeCard.setActive(true)

      // ---------- 右栏：角色技能 ----------
      for (let ci = 0; ci < SKILL_CATEGORIES.length; ci++) {
        const cat = SKILL_CATEGORIES[ci].id
        const b = btn(rp, `PxCharCat${ci}`, () => {
          if (skillCategory === cat) return
          skillCategory = cat
          skillPage = 0
          selectedSkillId = ''
          refresh()
        })
        b.layout(RX + ci * 112, TOP, 104, 32)
        b.setActive(true)
        catBtns.push(b)
      }
      skillPager = btn(rp, 'PxCharSkillPager', () => {
        const list = getFilteredSortedHeroSkills(resolveSafeHeroId(curHeroId), 1, skillCategory)
        const pages = Math.max(1, Math.ceil(list.length / SKILL_PAGE_SIZE))
        skillPage = skillPage + 1 < pages ? skillPage + 1 : 0
        refresh()
      })
      skillPager.layout(RX + RW - 108, TOP, 108, 32)

      const skW = Math.floor((RW - 24) / 3)
      for (let si = 0; si < SKILL_PAGE_SIZE; si++) {
        const idx = si
        skillCards.push(pk.rowCard(rp, `PxCharSkill${si}`))
        skillFrames.push(pk.slot(rp, `PxCharSkillFr${si}`))
        skillIcons.push(pk.image(rp, `PxCharSkillIc${si}`))
        skillMults.push(pk.text(rp, `PxCharSkillMult${si}`, PX_FONT.CAPTION, 'left', 'middle'))
        const sx = RX + (si % 3) * (skW + 12)
        const sy = TOP + 44 + Math.floor(si / 3) * (SKILL_CARD_H + 10)
        const c = click(rp, `PxCharSkillClick${si}`, () => {
          const list = getFilteredSortedHeroSkills(resolveSafeHeroId(curHeroId), 1, skillCategory)
          const picked = list[skillPage * SKILL_PAGE_SIZE + idx]
          if (picked !== undefined) {
            selectedSkillId = picked.id
            refresh()
          }
        })
        if (c) {
          c.SetAnchoredPosition(sx, -sy)
          c.SetSizeDelta(skW, SKILL_CARD_H)
        }
        skillClicks.push(c)
      }

      skillDetail = pk.rowCard(rp, 'PxCharSkillDet')
      skillDetail.setActive(true)
      skillDetailFrame = pk.slot(rp, 'PxCharSkillDetFr')
      skillDetailFrame.setActive(true)
      skillDetailIcon = pk.image(rp, 'PxCharSkillDetIc')
      skillDetailMult = pk.text(rp, 'PxCharSkillDetMult', PX_FONT.BODY, 'left', 'middle')
      skillDetailMult.setActive(true)
      skillDetailDesc = pk.text(rp, 'PxCharSkillDetDesc', PX_FONT.BODY, 'left', 'top')
      skillDetailDesc.setActive(true)

      // ---------- 底部 ----------
      actionLine = pk.rect(rp, 'PxCharActLine')
      actionLine.setActive(true)
      hintText = pk.text(rp, 'PxCharHint', PX_FONT.CAPTION, 'left', 'middle')
      hintText.setRect(CX, ACTION_Y, CW - 220, 48)
      hintText.setActive(true)
      closeBtn = btn(rp, 'PxCharCloseBtn', () => {
        callbacks.onClose()
      })
      closeBtn.layout(CX + CW - 200, ACTION_Y, 200, 48)
      closeBtn.setActive(true)

      root.setActive(false)
    },

    render(world: MapleWorld, isMobile: boolean, _isController: boolean, isKb: boolean): void {
      worldRef = world
      const open = world.charPanelOpen
      outsideCloser?.sync(
        open && !world.dialog.open,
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
      const p = world.player
      const heroId = resolveSafeHeroId(p.heroId)
      curHeroId = heroId
      const hero = getHeroProto(heroId)

      const sig = `${t.id}|${heroId}|${p.atk}|${p.def}|${p.hp}|${p.maxHp}|${Math.floor(p.sp)}|${p.maxSp}|${p.crit}|${p.critResist}|${p.critMult}|${p.atkSpeed}|${p.moveSpeed}|${world.smash.phase}|${world.smash.arenaMode}|${skillCategory}|${skillPage}|${selectedSkillId}|${world.inputDevice}|${world.controlMode}|${world.viewW}x${world.viewH}`
      if (sig === lastSig) return
      lastSig = sig

      const ol = themeTextOutline(t)
      backdrop?.set(world.viewW, world.viewH, t.backdrop)
      panel?.set(
        PANEL_X,
        PANEL_Y,
        PANEL_W,
        PANEL_H,
        t,
        '角色档案',
        `${hero.name} · ${hero.title}`,
        '✕ 关闭'
      )

      // ---------- 左栏 ----------
      if (profileCard) {
        profileCard.set(CX, TOP, LEFT_W, 146, t, false, false)
        profileCard.title.setRect(CX + 118, TOP + 8, LEFT_W - 128, 32)
        profileCard.title.setText(hero.name)
        profileCard.title.setFontSize(PX_FONT.HEAD)
        profileCard.desc.setText('')
      }
      portrait?.set(CX + 12, TOP + 16, 96, t, getHeroPxPortrait(heroId), 'legend', false)
      if (roleTagText) {
        roleTagText.setRect(CX + 118, TOP + 40, LEFT_W - 128, 26)
        roleTagText.setText(hero.roleTag)
        roleTagText.setColor(t.trim)
        roleTagText.setOutline(t.outline)
      }
      if (summaryText) {
        const sumFit = fitWrappedText(
          hero.summary,
          LEFT_W - 130,
          68,
          PX_FONT.BADGE,
          PX_FONT.BADGE,
          3
        )
        summaryText.setRect(CX + 118, TOP + 68, LEFT_W - 130, 68)
        summaryText.setText(sumFit.text)
        summaryText.setFontSize(sumFit.fontSize)
        summaryText.setColor(t.sub)
        summaryText.setOutline(ol)
      }

      const statY = TOP + 158
      statsCard?.set(CX, statY, LEFT_W, 216, t, false, false)
      statsCard?.title.setText('')
      statsCard?.desc.setText('')
      const statText: readonly string[] = [
        `${p.atk}`,
        `${p.def}`,
        `${p.hp} / ${p.maxHp}`,
        `${Math.floor(p.sp)} / ${p.maxSp}`,
        `${Math.floor(p.crit * 100)}% / ${Math.floor(p.critResist * 100)}%`,
        `${Math.round(p.critMult * 100)}%`,
        `${formatAtkSpeedPct(p.atkSpeed)}%`,
        `${p.moveSpeed}`
      ]
      const colW = Math.floor((LEFT_W - 24) / 2)
      for (let i = 0; i < STAT_COUNT; i++) {
        const cx = CX + 14 + (i % 2) * colW
        const cy = statY + 8 + Math.floor(i / 2) * 52
        statLabels[i].setRect(cx, cy, colW - 4, 22)
        statLabels[i].setText(STAT_LABELS[i])
        statLabels[i].setColor(t.sub)
        statLabels[i].setOutline(ol)
        statValues[i].setRect(cx, cy + 20, colW - 4, 30)
        statValues[i].setText(statText[i])
        statValues[i].setColor(t.text)
        statValues[i].setOutline(ol)
      }
      for (let i = 0; i < statLines.length; i++) {
        statLines[i].set(CX + 12, statY + 8 + (i + 1) * 52 - 3, LEFT_W - 24, PX_U, t.rowLine)
      }

      if (modeCard) {
        const my = statY + 216 + 12
        const mh = BOTTOM - my
        const modeLabel =
          world.smash.arenaMode === 'koth' ? '晶簇矿坑 · 2v2 抢点' : '裂空浮岛 · 4人悬崖乱斗'
        modeCard.set(CX, my, LEFT_W, mh, t, false, true)
        modeCard.title.setRect(CX + 32, my + 8, LEFT_W - 40, 28)
        modeCard.title.setText(modeLabel)
        modeCard.title.setFontSize(PX_FONT.BODY)
        modeCard.desc.setRect(CX + 32, my + 38, LEFT_W - 40, Math.max(28, mh - 46))
        modeCard.desc.setText('在备战大厅点「切角色」或抽图选角更换出战英雄')
      }

      // ---------- 右栏：角色技能 ----------
      if (lastSkillsHeroId !== heroId) {
        lastSkillsHeroId = heroId
        skillPage = 0
        selectedSkillId = ''
      }
      for (let ci = 0; ci < catBtns.length; ci++) {
        const on = SKILL_CATEGORIES[ci].id === skillCategory
        catBtns[ci].style(
          t,
          on ? 'primary' : 'secondary',
          'idle',
          SKILL_CATEGORIES[ci].label,
          PX_FONT.CAPTION
        )
      }
      const list = getFilteredSortedHeroSkills(heroId, 1, skillCategory)
      const pages = Math.max(1, Math.ceil(list.length / SKILL_PAGE_SIZE))
      if (skillPage >= pages) skillPage = 0
      skillPager?.setActive(pages > 1)
      if (pages > 1)
        skillPager?.style(t, 'secondary', 'idle', `${skillPage + 1}/${pages} ▶`, PX_FONT.BADGE)

      let selected: HeroSkillCatalogEntry | undefined
      for (let i = 0; i < list.length; i++) {
        if (list[i].id === selectedSkillId) {
          selected = list[i]
          break
        }
      }
      if (selected === undefined && list.length > 0) {
        selected = list[0]
        selectedSkillId = selected.id
      }

      const skW = Math.floor((RW - 24) / 3)
      const off = skillPage * SKILL_PAGE_SIZE
      for (let si = 0; si < SKILL_PAGE_SIZE; si++) {
        const e = list[off + si]
        const vis = e !== undefined
        skillCards[si].setActive(vis)
        skillFrames[si].setActive(vis)
        skillIcons[si].setActive(vis)
        skillMults[si].setActive(vis)
        skillClicks[si]?.SetActive(vis)
        if (e === undefined) continue
        const isSel = selected !== undefined && selected.id === e.id
        const x = RX + (si % 3) * (skW + 12)
        const y = TOP + 44 + Math.floor(si / 3) * (SKILL_CARD_H + 10)
        const card = skillCards[si]
        card.set(x, y, skW, SKILL_CARD_H, t, isSel, false)
        card.title.setRect(x + 60, y + 6, skW - 68, 30)
        card.title.setText(e.name)
        card.title.setFontSize(PX_FONT.BODY)
        card.title.setColor(t.text)
        card.desc.setRect(x + 10, y + 64, skW - 20, 32)
        card.desc.setText(e.summary)
        card.desc.setFontSize(PX_FONT.BADGE)
        skillFrames[si].set(x + 10, y + 12, 44, t, undefined, 'none', false)
        skillIcons[si].set(e.iconId, e.glyph, x + 14, y + 16, 36, e.accentRgba)
        const m = formatSkillMultiplier(heroId, e)
        skillMults[si].setRect(x + 60, y + 34, skW - 68, 26)
        skillMults[si].setText(m.shortMult)
        skillMults[si].setColor(t.trim)
        skillMults[si].setOutline(t.outline)
      }

      const dy = TOP + 44 + 2 * (SKILL_CARD_H + 10)
      const dh = BOTTOM - dy
      skillDetail?.set(RX, dy, RW, dh, t, false, false)
      if (selected !== undefined && skillDetail) {
        const hints: SkillKeyHints = {
          attack: getWorldActionHint(world, 'attack', '普攻'),
          skill: getWorldActionHint(world, 'skill', '战技'),
          ult: getWorldActionHint(world, 'ult', '大招'),
          dodge: getWorldActionHint(world, 'dodge', '闪避')
        }
        const m = formatSkillMultiplier(heroId, selected)
        skillDetailFrame?.set(RX + 14, dy + 14, 64, t, undefined, 'none', false)
        skillDetailIcon?.setActive(true)
        skillDetailIcon?.set(
          selected.iconId,
          selected.glyph,
          RX + 20,
          dy + 20,
          52,
          selected.accentRgba
        )
        skillDetail.title.setRect(RX + 92, dy + 10, RW - 104, 34)
        skillDetail.title.setText(`${selected.name}   [${formatSkillKeyCombo(selected, hints)}]`)
        skillDetail.title.setFontSize(PX_FONT.SUB)
        skillDetail.title.setColor(t.text)
        skillDetail.desc.setText('')
        if (skillDetailMult) {
          skillDetailMult.setRect(RX + 92, dy + 44, RW - 104, 28)
          skillDetailMult.setText(m.detailMult)
          skillDetailMult.setColor(t.trim)
          skillDetailMult.setOutline(t.outline)
        }
        if (skillDetailDesc) {
          const fit = fitWrappedText(
            selected.detail,
            RW - 40,
            dh - 92,
            PX_FONT.BODY,
            PX_FONT.BADGE,
            8
          )
          skillDetailDesc.setRect(RX + 20, dy + 84, RW - 40, dh - 92)
          skillDetailDesc.setText(fit.text)
          skillDetailDesc.setFontSize(fit.fontSize)
          skillDetailDesc.setColor(t.text)
          skillDetailDesc.setOutline(ol)
        }
      } else {
        skillDetailIcon?.setActive(false)
        skillDetail?.title.setText('当前分类暂无技能')
        skillDetailMult?.setText('')
        skillDetailDesc?.setText('')
      }

      // ---------- 底部 ----------
      actionLine?.set(CX, ACTION_Y - 14, CW, PX_U, t.rowLine)
      if (hintText) {
        const mode = isMobile
          ? '触控模式'
          : `${isKb ? '全键盘' : '键鼠'}（${formatCombatBindingSummary(world.keybindings[world.controlMode])}）`
        hintText.setText(`操控：${mode}   |   点外部或 [✕] 关闭`)
        hintText.setColor(t.sub)
        hintText.setOutline(ol)
      }
      closeBtn?.style(t, 'primary', 'idle', '关闭', PX_FONT.SUB)
    }
  }
}
