/**
 * 竞技场（PVP 决斗场 & 悬崖击飞大乱斗）共用的等待区成员、分队与开战校验逻辑
 */

import { DEFAULT_HERO_ID, isHeroId, type HeroId } from '../characters/index'
import { findRosterMember, isSameInstancePeer } from './mp_core'
import { recalcPlayerStats } from './progression'
import type { MapleWorld, PvpMatchType, PvpTeamSlot, RemotePlayerState } from './types'
import { truncateDisplayName } from './utils'

export interface ArenaLobbyMemberBase {
  pid: number
  name: string
  heroId: HeroId
  slot: PvpTeamSlot
  ready: boolean
}

export interface ArenaSlotCounts {
  red: number
  blue: number
  ffa: number
  spec: number
  fighters: number
  allReady: boolean
}

export function normalizeArenaTeamSlot(
  raw: string | undefined,
  matchType: PvpMatchType,
  allowSpec = true
): PvpTeamSlot {
  if (allowSpec && raw === 'spec') return 'spec'
  if (matchType === 'ffa') return 'ffa'
  return raw === 'blue' ? 'blue' : 'red'
}

export function countArenaLobbySlots(members: readonly ArenaLobbyMemberBase[]): ArenaSlotCounts {
  let red = 0
  let blue = 0
  let ffa = 0
  let spec = 0
  let fighters = 0
  let allReady = true
  for (let i = 0; i < members.length; i++) {
    const m = members[i]
    if (m.slot === 'spec') {
      spec += 1
      continue
    }
    fighters += 1
    if (!m.ready) allReady = false
    if (m.slot === 'red') red += 1
    else if (m.slot === 'blue') blue += 1
    else ffa += 1
  }
  return { red, blue, ffa, spec, fighters, allReady }
}

export const MAX_ARENA_TEAM_MEMBERS = 2

export function defaultArenaSlotForJoin(
  members: readonly ArenaLobbyMemberBase[],
  matchType: PvpMatchType
): PvpTeamSlot {
  if (matchType === 'ffa') return 'ffa'
  const counts = countArenaLobbySlots(members)
  if (counts.red >= MAX_ARENA_TEAM_MEMBERS) return 'blue'
  if (counts.blue >= MAX_ARENA_TEAM_MEMBERS) return 'red'
  return counts.red <= counts.blue ? 'red' : 'blue'
}

export function getArenaLobbyStartBlockReason(
  members: readonly ArenaLobbyMemberBase[],
  matchType: PvpMatchType,
  requireReady = true
): string {
  const counts = countArenaLobbySlots(members)
  if (matchType === 'team') {
    if (counts.red <= 0 || counts.blue <= 0) {
      return '组队模式需要红队和蓝队至少各有 1 人'
    }
    if (counts.red > MAX_ARENA_TEAM_MEMBERS || counts.blue > MAX_ARENA_TEAM_MEMBERS) {
      return `红队和蓝队每组最多 ${MAX_ARENA_TEAM_MEMBERS} 人`
    }
  } else if (counts.ffa < 2) {
    return '混战模式需要至少 2 名参战玩家'
  }
  if (requireReady && !counts.allReady) {
    return '等待全部参战玩家点击「准备」...'
  }
  return ''
}

export function collectSameInstanceActivePids(world: MapleWorld, maxCount = 4): number[] {
  const pids: number[] = []
  if (world.mp.localPid > 0) pids.push(world.mp.localPid)
  const remotes = world.mp.remotes
  for (let i = 0; i < remotes.length; i++) {
    const r = remotes[i]
    if (isSameInstancePeer(world, r) && r.pid > 0) {
      pids.push(r.pid)
    }
  }
  pids.sort((a, b) => a - b)
  if (pids.length > maxCount) pids.length = maxCount
  return pids
}

function findSameInstanceRemote(world: MapleWorld, pid: number): RemotePlayerState | undefined {
  const remotes = world.mp.remotes
  for (let i = 0; i < remotes.length; i++) {
    if (remotes[i].pid === pid && isSameInstancePeer(world, remotes[i])) {
      return remotes[i]
    }
  }
  return undefined
}

export function getArenaPeerDisplayName(world: MapleWorld, pid: number): string {
  const rosterName = findRosterMember(world.mp, pid)?.name ?? ''
  if (rosterName !== '') return truncateDisplayName(rosterName, 12)
  const remote = findSameInstanceRemote(world, pid)
  if (remote !== undefined && remote.name !== '') {
    return truncateDisplayName(remote.name, 12)
  }
  return `P${pid}`
}

export function syncArenaLobbyRoster<T extends ArenaLobbyMemberBase>(
  world: MapleWorld,
  members: T[],
  matchType: PvpMatchType,
  createMember: (pid: number, name: string, heroId: HeroId, slot: PvpTeamSlot) => T,
  maxCount = 4
): boolean {
  const activePids = collectSameInstanceActivePids(world, maxCount)
  const localPid = world.mp.localPid
  let changed = false

  for (let i = members.length - 1; i >= 0; i--) {
    if (activePids.indexOf(members[i].pid) < 0) {
      members.splice(i, 1)
      changed = true
    }
  }

  for (let i = 0; i < activePids.length; i++) {
    const pid = activePids[i]
    let existing: T | undefined
    for (let mi = 0; mi < members.length; mi++) {
      if (members[mi].pid === pid) {
        existing = members[mi]
        break
      }
    }
    const isLocal = pid === localPid
    const remote = isLocal ? undefined : findSameInstanceRemote(world, pid)
    const rawHid = isLocal ? world.player.heroId : remote?.heroId
    const heroId: HeroId = isHeroId(rawHid) ? rawHid : DEFAULT_HERO_ID
    const name = getArenaPeerDisplayName(world, pid)
    if (existing === undefined) {
      const slot = defaultArenaSlotForJoin(members, matchType)
      members.push(createMember(pid, name, heroId, slot))
      changed = true
    } else {
      if (existing.name !== name) {
        existing.name = name
      }
      if (existing.heroId !== heroId) {
        existing.heroId = heroId
        changed = true
      }
      if (matchType === 'ffa' && (existing.slot === 'red' || existing.slot === 'blue')) {
        existing.slot = 'ffa'
        changed = true
      } else if (matchType === 'team' && existing.slot === 'ffa') {
        existing.slot = defaultArenaSlotForJoin(members, matchType)
        changed = true
      }
    }
  }

  members.sort((a, b) => a.pid - b.pid)
  return changed
}

export function reassignMembersForMatchType(
  members: ArenaLobbyMemberBase[],
  matchType: PvpMatchType,
  resetReady = true
): void {
  let teamIdx = 0
  for (let i = 0; i < members.length; i++) {
    const m = members[i]
    if (m.slot !== 'spec') {
      m.slot = matchType === 'ffa' ? 'ffa' : teamIdx % 2 === 0 ? 'red' : 'blue'
      teamIdx += 1
    }
    if (resetReady) m.ready = false
  }
}

export function ensureValidTeamDistribution(
  members: ArenaLobbyMemberBase[],
  matchType: PvpMatchType,
  resetReady = false
): boolean {
  if (matchType !== 'team') return false
  const counts = countArenaLobbySlots(members)
  if (
    counts.fighters >= 2 &&
    (counts.red <= 0 ||
      counts.blue <= 0 ||
      counts.red > MAX_ARENA_TEAM_MEMBERS ||
      counts.blue > MAX_ARENA_TEAM_MEMBERS)
  ) {
    reassignMembersForMatchType(members, matchType, resetReady)
    return true
  }
  return false
}

export function applyLocalLobbyHeroSwitch(
  world: MapleWorld,
  localMember: ArenaLobbyMemberBase
): boolean {
  const busy = world.player.actionState !== 'idle' && world.player.actionState !== 'run'
  if (busy) {
    world.playSfx('uiError')
    return false
  }
  world.switchHero()
  recalcPlayerStats(world.player, true, world)
  localMember.heroId = world.player.heroId as HeroId
  localMember.ready = false
  return true
}

export function isArenaTeamOpponents(
  matchType: PvpMatchType,
  teamA: PvpTeamSlot,
  teamB: PvpTeamSlot
): boolean {
  if (teamA === 'spec' || teamB === 'spec') return false
  if (matchType === 'team') return teamA !== teamB
  return true
}
