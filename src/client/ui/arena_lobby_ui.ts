/**
 * 竞技场（PVP 决斗场 & 悬崖击飞大乱斗）共用的等待区成员行像素 UI 组件
 */

import type { ClientUIBaseControl } from 'genshin-ts/runtime/lua'

import { getHeroProto } from '../characters/index'
import type { Rgba } from '../maps/types'
import type { ArenaLobbyMemberBase } from '../world/arena_lobby_shared'
import { getPvpTeamSlotLabel } from '../world/pvp_rules'
import type { PvpTeamSlot } from '../world/types'
import { truncateDisplayName } from '../world/utils'
import { getHeroPxPortrait } from './pixel_icons'
import {
  type PixelKit,
  type PxItemSlot,
  type PxRowCard,
  type PxTag,
  type PxText
} from './pixel_kit'
import { PX_FONT, PX_WHITE, STATUS_COLOR, type UiTheme } from './ui_theme'

export const TEAM_RED_FILL: Rgba = [186, 62, 50, 255]
export const TEAM_BLUE_FILL: Rgba = [46, 110, 180, 255]
export const TEAM_RED_CARD_BG: Rgba = [66, 26, 28, 234]
export const TEAM_BLUE_CARD_BG: Rgba = [24, 44, 76, 234]

export interface ArenaLobbyRowHandle {
  readonly card: PxRowCard
  readonly slot: PxItemSlot
  readonly tag: PxTag
  readonly statText: PxText
  visible: boolean
}

export function getArenaSlotTagColor(slot: PvpTeamSlot, t: UiTheme): Rgba {
  if (slot === 'red') return TEAM_RED_FILL
  if (slot === 'blue') return TEAM_BLUE_FILL
  if (slot === 'spec') return t.btn.secondary.fill
  return t.btn.gold.fill
}

export function createArenaLobbyRows(
  pk: PixelKit,
  parent: ClientUIBaseControl,
  prefix: string,
  count: number
): ArenaLobbyRowHandle[] {
  const rows: ArenaLobbyRowHandle[] = []
  for (let i = 0; i < count; i++) {
    const card = pk.rowCard(parent, `${prefix}RowCard${i}`)
    card.desc.setActive(false)
    card.setActive(false)
    const slot = pk.slot(parent, `${prefix}RowSlot${i}`)
    slot.setActive(false)
    const tag = pk.tag(parent, `${prefix}RowTag${i}`)
    tag.setActive(false)
    const statText = pk.text(parent, `${prefix}RowStat${i}`, PX_FONT.CAPTION, 'right', 'middle')
    statText.setActive(false)
    rows.push({ card, slot, tag, statText, visible: false })
  }
  return rows
}

export function setArenaLobbyRowActive(r: ArenaLobbyRowHandle, active: boolean): void {
  if (r.visible === active) return
  r.visible = active
  r.card.setActive(active)
  r.slot.setActive(active)
  r.tag.setActive(active)
  r.statText.setActive(active)
}

export function hideArenaLobbyRows(rows: readonly ArenaLobbyRowHandle[]): void {
  for (let i = 0; i < rows.length; i++) {
    setArenaLobbyRowActive(rows[i], false)
  }
}

export function renderArenaLobbyRows(
  rows: readonly ArenaLobbyRowHandle[],
  members: readonly ArenaLobbyMemberBase[],
  localPid: number,
  x: number,
  startY: number,
  width: number,
  rowStep: number,
  t: UiTheme,
  ol: Rgba | undefined
): void {
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i]
    const m = members[i]
    const active = m !== undefined
    setArenaLobbyRowActive(r, active)
    if (!active || m === undefined) continue

    const ry = startY + i * rowStep
    const isSelf = m.pid === localPid
    r.card.set(x, ry, width, 50, t, isSelf, false)
    r.slot.set(x + 8, ry + 6, 38, t, getHeroPxPortrait(m.heroId), isSelf ? 'legend' : 'rare', false)
    r.tag.set(
      x + 56,
      ry + 13,
      64,
      24,
      getPvpTeamSlotLabel(m.slot),
      getArenaSlotTagColor(m.slot, t),
      PX_WHITE,
      t.outline,
      PX_FONT.BADGE
    )
    const selfMark = isSelf ? ' (我)' : ''
    const heroName = getHeroProto(m.heroId).name
    r.card.title.setRect(x + 132, ry, 340, 50)
    r.card.title.setText(`${truncateDisplayName(m.name, 12)}${selfMark} · ${heroName}`)
    r.card.title.setFontSize(PX_FONT.BODY)

    r.statText.setRect(x + 480, ry, width - 496, 50)
    r.statText.setText(m.slot === 'spec' ? '观战席位' : m.ready ? '✓ 已准备' : '等待准备...')
    r.statText.setColor(
      m.slot === 'spec' ? t.sub : m.ready ? STATUS_COLOR.success : STATUS_COLOR.warn
    )
    r.statText.setOutline(ol)
  }
}
