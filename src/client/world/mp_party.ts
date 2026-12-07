/**
 * 冒险岛风 2D RPG - 联机房间投票结算、全队集结进图/过门与全房喜报广播
 */

import { CONFIG } from '../config'
import { MAPS } from '../maps'
import {
  allocInstanceId,
  emitMp,
  findRosterMember,
  getRelayPid,
  isLocalBusyForAdvance,
  isMultiplayerActive,
  isSameInstancePeer,
  MP_CHAT_NUDGE_COOLDOWN_SEC,
  MP_EXIT_VOTE_COOLDOWN_SEC,
  MP_EXIT_VOTE_DURATION_SEC,
  MP_EXIT_VOTE_SETTLE_DELAY_SEC,
  MP_GATHER_ADV_SEC,
  MP_GATHER_DEPART_SEC,
  splitParts,
  stripSeparators,
  toNum,
  type MpPacketHandlers
} from './mp_core'
import { PVP_ARENA_MAP_ID } from './pvp_rules'
import { SMASH_ARENA_MAP_ID } from './smash/smash_rules'
import type {
  MapleWorld,
  PvpMatchType,
  PvpStatMode,
  RemotePlayerState,
  WorldContext
} from './types'
import { truncateDisplayName } from './utils'

export function getExitVoteRequiredYes(totalPlayers: number): number {
  if (totalPlayers <= 2) return Math.max(1, totalPlayers)
  return totalPlayers - 1
}

export interface ExitVoteTallies {
  total: number
  yesCount: number
  noCount: number
  pendingCount: number
  requiredYes: number
  passed: boolean
  failed: boolean
}

export function getExitVoteTallies(world: MapleWorld): ExitVoteTallies {
  const mp = world.mp
  const roster = mp.roster
  const votes = mp.exitVote.votes
  let total = 0
  let yesCount = 0
  let noCount = 0
  for (let i = 0; i < roster.length; i++) {
    const pid = roster[i].pid
    if (pid <= 0) continue
    total += 1
    const choice = votes[pid]
    if (choice === 'yes') yesCount += 1
    else if (choice === 'no') noCount += 1
  }
  const pendingCount = Math.max(0, total - yesCount - noCount)
  const requiredYes = getExitVoteRequiredYes(total)
  const passed = total > 0 && yesCount >= requiredYes
  const failed = total > 0 && yesCount + pendingCount < requiredYes
  return { total, yesCount, noCount, pendingCount, requiredYes, passed, failed }
}

function resolveExitVotePassed(
  ctx: WorldContext,
  handlers?: MpPacketHandlers,
  broadcastResolve = false
): void {
  const { world } = ctx
  const ev = world.mp.exitVote
  if (ev.passedPendingExit) return
  if (broadcastResolve && ev.voteId > 0) {
    emitMp(ctx, 0, 'ev_r', `${ev.voteId},1`)
  }
  ev.active = false
  ev.passedPendingExit = true
  ev.pendingExitDelaySec = MP_EXIT_VOTE_SETTLE_DELAY_SEC
  world.playSfx('uiClick')
  world.showToast('结算投票通过！正在同步全员存档并结算退出...', 'success', 3.0)
  handlers?.onSaveForExitVote?.()
}

function resolveExitVoteFailed(
  ctx: WorldContext,
  reasonText: string,
  broadcastResolve = false
): void {
  const { world } = ctx
  const ev = world.mp.exitVote
  if (!ev.active) return
  if (broadcastResolve && ev.voteId > 0) {
    emitMp(ctx, 0, 'ev_r', `${ev.voteId},0`)
  }
  ev.active = false
  ev.votes = {}
  ev.remainingSec = 0
  ev.cooldownSec = MP_EXIT_VOTE_COOLDOWN_SEC
  world.showToast(reasonText, 'warn', 2.8)
}

function evaluateExitVote(ctx: WorldContext, handlers?: MpPacketHandlers): void {
  const { world } = ctx
  const ev = world.mp.exitVote
  if (!ev.active || ev.passedPendingExit) return
  const tallies = getExitVoteTallies(world)
  if (tallies.total <= 1) {
    ev.active = false
    ev.votes = {}
    return
  }
  if (tallies.passed) {
    resolveExitVotePassed(ctx, handlers, true)
    return
  }
  if (tallies.failed) {
    resolveExitVoteFailed(
      ctx,
      `结算退出投票未通过（${tallies.yesCount}/${tallies.total} 同意，${tallies.noCount} 人拒绝）`,
      true
    )
  }
}

export function startExitVote(ctx: WorldContext, handlers?: MpPacketHandlers): boolean {
  const { world } = ctx
  const mp = world.mp
  if (mp.roster.length <= 1 || mp.localPid <= 0) return false
  const ev = mp.exitVote
  if (ev.active || ev.passedPendingExit) {
    world.showToast('当前已有结算退出投票正在进行中，请在右侧面板投票', 'info', 2.4)
    return false
  }
  if (ev.cooldownSec > 0) {
    world.showToast(
      `结算投票冷却中，还需 ${Math.ceil(ev.cooldownSec)} 秒后才可再次发起`,
      'warn',
      2.4
    )
    return false
  }
  const voteId = mp.localPid * 10000 + ev.nextSeq
  ev.nextSeq += 1
  const localMember = findRosterMember(mp, mp.localPid)
  const localName = truncateDisplayName(localMember?.name ?? `P${mp.localPid}`, 12)
  ev.active = true
  ev.voteId = voteId
  ev.initiatorPid = mp.localPid
  ev.initiatorName = localName
  ev.remainingSec = MP_EXIT_VOTE_DURATION_SEC
  ev.durationSec = MP_EXIT_VOTE_DURATION_SEC
  ev.votes = { [mp.localPid]: 'yes' }
  ev.passedPendingExit = false
  emitMp(ctx, 0, 'ev_s', `${voteId},${mp.localPid}`)
  world.showToast('已发起全队结算退出投票（25秒），等待队友投票...', 'info', 2.5)
  evaluateExitVote(ctx, handlers)
  return true
}

export function castExitVote(ctx: WorldContext, agree: boolean, handlers?: MpPacketHandlers): void {
  const { world } = ctx
  const mp = world.mp
  const ev = mp.exitVote
  if (!ev.active || ev.passedPendingExit || mp.localPid <= 0) return
  if (ev.votes[mp.localPid] !== undefined) return
  ev.votes[mp.localPid] = agree ? 'yes' : 'no'
  emitMp(ctx, 0, 'ev_v', `${ev.voteId},${agree ? 1 : 0}`)
  world.playSfx('uiClick')
  evaluateExitVote(ctx, handlers)
}

export function stepExitVote(
  ctx: WorldContext,
  handlers: MpPacketHandlers | undefined,
  dt: number
): void {
  const { world } = ctx
  const mp = world.mp
  const ev = mp.exitVote
  if (ev.cooldownSec > 0) {
    ev.cooldownSec = Math.max(0, ev.cooldownSec - dt)
  }
  if (ev.passedPendingExit) {
    ev.pendingExitDelaySec -= dt
    if (ev.pendingExitDelaySec <= 0) {
      ev.passedPendingExit = false
      if (mp.isRoomHost || getRelayPid(mp) === mp.localPid) {
        handlers?.onSettleForExitVote?.()
      }
    }
    return
  }
  if (!ev.active) return
  if (mp.roster.length <= 1) {
    ev.active = false
    ev.votes = {}
    return
  }
  ev.remainingSec = Math.max(0, ev.remainingSec - dt)
  evaluateExitVote(ctx, handlers)
  if (ev.active && ev.remainingSec <= 0) {
    const tallies = getExitVoteTallies(world)
    resolveExitVoteFailed(
      ctx,
      `结算退出投票超时未通过（${tallies.yesCount}/${tallies.total} 同意）`,
      true
    )
  }
}

export function sendChatNoticeNudge(ctx: WorldContext): void {
  const { world } = ctx
  const mp = world.mp
  if (mp.roster.length <= 1 || mp.localPid <= 0) {
    world.showToast('当前为单人模式，无需通知队友', 'info', 2.0)
    return
  }
  const remain = MP_CHAT_NUDGE_COOLDOWN_SEC - (world.worldTime - mp.lastChatNudgeAt)
  if (remain > 0) {
    world.showToast(`提醒过于频繁，请 ${Math.ceil(remain)} 秒后再试`, 'warn', 2.0)
    return
  }
  mp.lastChatNudgeAt = world.worldTime
  emitMp(ctx, 0, 'chat_nudge', '')
  world.playSfx('uiClick')
  world.showToast('已向全体队友发送「开启消息通知」提醒', 'success', 2.4)
}

function executeTargetTagSwitch(
  ctx: WorldContext,
  handlers: MpPacketHandlers | undefined,
  targetTag: string,
  instanceId: number,
  preserveSpectateFromPid?: number
): void {
  const { world } = ctx
  const segs = splitParts(targetTag, '@')
  const mapId = segs[0] ?? targetTag
  if (mapId === 'pvp_arena') {
    const statMode: PvpStatMode = segs[1] === 'real' ? 'real' : 'balanced'
    const matchType: PvpMatchType = segs[2] === 'ffa' ? 'ffa' : 'team'
    if (handlers?.switchToPvpLobby !== undefined) {
      handlers.switchToPvpLobby(statMode, matchType, instanceId > 0 ? instanceId : undefined)
      world.playSfx('portalEnter')
    }
    return
  }
  if (mapId === SMASH_ARENA_MAP_ID) {
    const inviterPid = segs.length >= 2 ? Math.max(0, Math.round(toNum(segs[1], 0))) : 0
    if (handlers?.switchToSmashLobby !== undefined) {
      handlers.switchToSmashLobby(inviterPid, instanceId > 0 ? instanceId : undefined)
      world.playSfx('portalEnter')
    }
    return
  }
  const targetEndlessFloor =
    segs.length >= 2 ? Math.max(1, Math.round(toNum(segs[1], 1))) : undefined
  const targetEasterBossId = segs.length >= 3 && segs[2] !== '' ? segs[2] : undefined
  const targetRunSeed =
    segs.length >= 4 && segs[3] !== '' ? Math.max(1, Math.round(toNum(segs[3], 0))) : undefined
  const targetBranchMeta = segs.length >= 5 && segs[4] !== '' ? segs[4] : undefined
  const targetMap = MAPS[mapId]
  if (targetMap === undefined) return
  if (handlers !== undefined) {
    const spectatePid =
      preserveSpectateFromPid !== undefined &&
      world.playerDead &&
      world.spectating &&
      !targetMap.isSafeZone
        ? preserveSpectateFromPid
        : undefined
    handlers.switchToMap(
      mapId,
      targetEndlessFloor,
      targetEasterBossId,
      spectatePid,
      instanceId > 0 ? instanceId : undefined,
      targetRunSeed,
      targetBranchMeta
    )
    world.playSfx('portalEnter')
  }
}

function getPartyGatherPeerPids(world: MapleWorld, isAdvance: boolean): number[] {
  const mp = world.mp
  const pids: number[] = []
  if (isAdvance) {
    for (let i = 0; i < mp.remotes.length; i++) {
      const r = mp.remotes[i]
      if (isSameInstancePeer(world, r) && r.pid > 0) {
        pids.push(r.pid)
      }
    }
  } else {
    for (let i = 0; i < mp.roster.length; i++) {
      const pid = mp.roster[i].pid
      if (pid > 0 && pid !== mp.localPid) {
        pids.push(pid)
      }
    }
  }
  return pids
}

function preSyncGatheringRemotes(
  world: MapleWorld,
  targetTag: string,
  instanceId: number,
  initiatorPid: number,
  isAdv: boolean,
  responses: Record<number, 'pending' | 'ready' | 'decline'>
): void {
  if (instanceId <= 0 || targetTag === '') return
  const segs = splitParts(targetTag, '@')
  const mapId = segs[0] ?? targetTag
  const mapDef = MAPS[mapId]
  if (
    mapDef === undefined ||
    mapDef.isSafeZone ||
    mapId === PVP_ARENA_MAP_ID ||
    mapId === SMASH_ARENA_MAP_ID
  )
    return
  const targetEndlessFloor =
    mapId === 'endless_abyss' && segs.length >= 2
      ? Math.max(1, Math.round(toNum(segs[1], world.endlessFloor)))
      : 0
  const remotes = world.mp.remotes
  for (let i = 0; i < remotes.length; i++) {
    const r = remotes[i]
    const joined =
      r.pid === initiatorPid ||
      responses[r.pid] === 'ready' ||
      (isAdv && responses[r.pid] !== 'decline' && !r.dead)
    if (!joined) continue
    r.mapId = mapId
    r.instanceId = instanceId
    if (targetEndlessFloor > 0) {
      r.endlessFloor = targetEndlessFloor
    }
  }
}

function dispatchPartyGather(ctx: WorldContext, handlers?: MpPacketHandlers): void {
  const { world } = ctx
  const pg = world.mp.partyGather
  if (!pg.active || pg.dispatched) return
  pg.active = false
  pg.dispatched = true
  pg.awaitingConfirm = false
  const myChoice = pg.responses[world.mp.localPid]
  const shouldFollow =
    myChoice === 'ready' ||
    (pg.isAdvance && myChoice !== 'decline' && (!world.playerDead || world.spectating))
  emitMp(ctx, 0, 'pg_go', `${pg.gatherId}|${pg.targetTag}|${pg.instanceId}|${pg.isAdvance ? 1 : 0}`)
  if (world.dialog.open && world.dialog.config.id === 'mp_party_invite') {
    world.closeDialog(false)
  }
  if (shouldFollow && pg.targetTag !== '') {
    preSyncGatheringRemotes(
      world,
      pg.targetTag,
      pg.instanceId,
      pg.initiatorPid,
      pg.isAdvance,
      pg.responses
    )
    executeTargetTagSwitch(
      ctx,
      handlers,
      pg.targetTag,
      pg.instanceId,
      pg.isAdvance ? pg.initiatorPid : undefined
    )
  }
}

function cancelPartyGather(ctx: WorldContext): void {
  const { world } = ctx
  const pg = world.mp.partyGather
  if (!pg.active || pg.dispatched) return
  const gatherId = pg.gatherId
  const label = pg.label
  pg.active = false
  pg.dispatched = true
  pg.awaitingConfirm = false
  if (world.dialog.open && world.dialog.config.id === 'mp_party_invite') {
    world.closeDialog(false)
  }
  emitMp(ctx, 0, 'pg_c', `${gatherId}`)
  world.showToast(`已取消【${label}】全队出征集结`, 'info', 2.2)
}

function openPartyGatherTimeoutConfirm(
  ctx: WorldContext,
  handlers: MpPacketHandlers | undefined,
  readyCount: number,
  totalPeers: number,
  declinedCount: number,
  pendingCount: number
): void {
  const { world } = ctx
  const pg = world.mp.partyGather
  if (!pg.active || pg.dispatched || pg.awaitingConfirm) return
  pg.awaitingConfirm = true
  pg.remainingSec = 0
  if (world.dialog.open && world.dialog.config.id === 'mp_party_invite') {
    world.closeDialog(false)
  }
  const allDeclined = pendingCount === 0 && readyCount === 0
  const msg = allDeclined
    ? `所有队友均暂不前往【${pg.label}】。\n是否独自进入？`
    : pendingCount === 0
      ? `已有 ${readyCount}/${totalPeers} 名队友同意前往【${pg.label}】（${declinedCount} 人暂不前往）。\n是否立即进入？`
      : readyCount > 0
        ? `等待时间已到，已有 ${readyCount}/${totalPeers} 名队友就绪（仍有 ${pendingCount} 人未确认）前往【${pg.label}】。\n是否立即进入？`
        : `等待时间已到，暂无队友确认前往【${pg.label}】。\n是否独自进入？`
  world.openDialog({
    id: 'mp_gather_timeout_confirm',
    title: pendingCount === 0 ? '全队出征确认' : '集结超时确认',
    message: msg,
    tone: 'warn',
    closable: true,
    defaultIdx: 1,
    buttons: [
      {
        label: '进入',
        tone: 'gold',
        onConfirm: () => {
          dispatchPartyGather(ctx, handlers)
          return true
        }
      },
      {
        label: '取消',
        tone: 'secondary',
        onConfirm: () => {
          cancelPartyGather(ctx)
          return true
        }
      }
    ],
    onCancel: () => {
      cancelPartyGather(ctx)
    }
  })
}

function evaluatePartyGather(ctx: WorldContext, handlers?: MpPacketHandlers): void {
  const { world } = ctx
  const pg = world.mp.partyGather
  if (!pg.active || pg.dispatched || pg.awaitingConfirm) return
  if (pg.initiatorPid !== world.mp.localPid) return
  const peerPids = getPartyGatherPeerPids(world, pg.isAdvance)
  let allResponded = true
  let readyCount = 0
  let declinedCount = 0
  for (let i = 0; i < peerPids.length; i++) {
    const choice = pg.responses[peerPids[i]]
    if (choice === undefined) {
      allResponded = false
    } else if (choice === 'ready') {
      readyCount += 1
    } else {
      declinedCount += 1
    }
  }
  if (allResponded) {
    if (readyCount === peerPids.length) {
      dispatchPartyGather(ctx, handlers)
    } else {
      openPartyGatherTimeoutConfirm(ctx, handlers, readyCount, peerPids.length, declinedCount, 0)
    }
  }
}

export function startPartyGather(
  ctx: WorldContext,
  targetTag: string,
  label: string,
  isAdvance: boolean,
  handlers?: MpPacketHandlers
): boolean {
  const { world } = ctx
  const mp = world.mp
  if (!isMultiplayerActive(world)) return false
  const pg = mp.partyGather
  if (pg.active) {
    world.showToast('当前已有全队同步进图确认正在进行中，请稍候', 'warn', 2.2)
    return true
  }
  if (isAdvance) {
    for (let i = 0; i < mp.remotes.length; i++) {
      const r = mp.remotes[i]
      if (isSameInstancePeer(world, r) && !r.dead && r.busy) {
        const who = truncateDisplayName(r.name !== '' ? r.name : `P${r.pid}`, 12)
        world.showToast(`队友「${who}」正在选择深渊赐福/祭坛，请稍候...`, 'warn', 2.4)
        return true
      }
    }
  }
  const gatherId = mp.localPid * 10000 + pg.nextSeq
  pg.nextSeq += 1
  const instId = isAdvance && mp.instanceId > 0 ? mp.instanceId : allocInstanceId(mp)
  const localMember = findRosterMember(mp, mp.localPid)
  const localName = truncateDisplayName(localMember?.name ?? `P${mp.localPid}`, 12)
  pg.active = true
  pg.gatherId = gatherId
  pg.initiatorPid = mp.localPid
  pg.initiatorName = localName
  pg.targetTag = targetTag
  pg.label = label
  pg.instanceId = instId
  pg.isAdvance = isAdvance
  pg.remainingSec = isAdvance ? MP_GATHER_ADV_SEC : MP_GATHER_DEPART_SEC
  pg.responses = { [mp.localPid]: 'ready' }
  pg.dispatched = false
  pg.awaitingConfirm = false
  world.expeditionPanelOpen = false

  emitMp(
    ctx,
    0,
    'pg_s',
    `${gatherId}|${targetTag}|${instId}|${isAdvance ? 1 : 0}|${stripSeparators(label)}`
  )
  world.showToast(
    isAdvance
      ? `已发起全队传送倒计时（${MP_GATHER_ADV_SEC}s），等待队友就绪...`
      : `已向全队发送【${label}】出征集结（${MP_GATHER_DEPART_SEC}s）...`,
    'info',
    2.6
  )
  evaluatePartyGather(ctx, handlers)
  return true
}

export function respondPartyGather(
  ctx: WorldContext,
  ready: boolean,
  handlers?: MpPacketHandlers
): void {
  const { world } = ctx
  const mp = world.mp
  const pg = mp.partyGather
  if (!pg.active || mp.localPid <= 0) return
  if (pg.responses[mp.localPid] !== undefined) return
  pg.responses[mp.localPid] = ready ? 'ready' : 'decline'
  emitMp(ctx, 0, 'pg_v', `${pg.gatherId},${ready ? 1 : 0}`)
  world.playSfx('uiClick')
  world.showToast(ready ? '已就绪，等待其他队友后同步进图...' : '已选择暂不前往', 'info', 2.0)
  evaluatePartyGather(ctx, handlers)
}

export function stepPartyGather(
  ctx: WorldContext,
  handlers: MpPacketHandlers | undefined,
  dt: number
): void {
  const { world } = ctx
  const mp = world.mp
  const pg = mp.partyGather
  if (!pg.active || pg.dispatched) return
  if (!isMultiplayerActive(world)) {
    pg.active = false
    pg.awaitingConfirm = false
    return
  }
  pg.remainingSec = Math.max(0, pg.remainingSec - dt)
  const isOwner =
    pg.initiatorPid === mp.localPid ||
    (findRosterMember(mp, pg.initiatorPid) === undefined && getRelayPid(mp) === mp.localPid)
  if (!isOwner) {
    if (pg.remainingSec <= 0 && world.dialog.open && world.dialog.config.id === 'mp_party_invite') {
      world.closeDialog(false)
      world.showToast(`【${pg.label}】集结已超时，等待队长确认...`, 'info', 2.2)
    }
    return
  }
  if (pg.awaitingConfirm) return
  if (pg.remainingSec <= 0) {
    const peerPids = getPartyGatherPeerPids(world, pg.isAdvance)
    let readyCount = 0
    let declinedCount = 0
    let pendingCount = 0
    for (let i = 0; i < peerPids.length; i++) {
      const choice = pg.responses[peerPids[i]]
      if (choice === 'ready') {
        readyCount += 1
      } else if (choice === 'decline') {
        declinedCount += 1
      } else {
        pendingCount += 1
      }
    }
    if (readyCount === peerPids.length) {
      dispatchPartyGather(ctx, handlers)
    } else {
      openPartyGatherTimeoutConfirm(
        ctx,
        handlers,
        readyCount,
        peerPids.length,
        declinedCount,
        pendingCount
      )
    }
  } else {
    evaluatePartyGather(ctx, handlers)
  }
}

/** 强化达到该等级及以上时向房间内全体队友发送系统通告 */
export const MP_UPGRADE_ANNOUNCE_MIN_LV = 10

export function mpSendEndlessRetry(ctx: WorldContext, floorNo: number): void {
  if (!isMultiplayerActive(ctx.world)) return
  emitMp(ctx, 0, 'er_go', `${Math.max(1, Math.round(floorNo))}`)
}

/** 全房间系统通告：本地装备强化成功达到 +10 及以上 */
export function mpSendUpgradeAnnounce(
  ctx: WorldContext,
  target: 'weapon' | 'armor',
  lv: number
): void {
  if (lv < MP_UPGRADE_ANNOUNCE_MIN_LV || !isMultiplayerActive(ctx.world)) return
  emitMp(ctx, 0, 'ann', `${target === 'armor' ? 1 : 0},${Math.round(lv)}`)
}

/** 通用全房间高光事件播报（强化归零吃瓜 / 7级附魔 / 太古出货 / 高契约通关） */
export function mpSendRoomEventAnnounce(
  ctx: WorldContext,
  text: string,
  tone: 'info' | 'success' | 'warn' | 'error' = 'success'
): void {
  const { world } = ctx
  const clean = text.split('~').join(' ').split('^').join(' ').split('|').join(' ')
  world.showToast(clean, tone, 3.6)
  if (!isMultiplayerActive(world)) return
  const toneCode = tone === 'error' ? 3 : tone === 'warn' ? 2 : tone === 'info' ? 0 : 1
  emitMp(ctx, 0, 'ann_ex', `${toneCode}|${clean}`)
}

/** Boss 倒地时同步本地战绩给同地图队友（用于汇总 MVP / 战犯结算榜） */
export function mpSendBossReport(
  ctx: WorldContext,
  dmg: number,
  maxHit: number,
  dodges: number,
  hits: number,
  deaths: number
): void {
  if (!isMultiplayerActive(ctx.world)) return
  const payload = `${Math.round(dmg)},${Math.round(maxHit)},${Math.round(dodges)},${Math.round(hits)},${Math.round(deaths)}`
  emitMp(ctx, 0, 'brep', payload, true)
}

export function mpSendPartyDepart(ctx: WorldContext, mapId: string, bossName: string): void {
  if (!isMultiplayerActive(ctx.world)) return
  emitMp(ctx, 0, 'party', `${mapId}|${bossName}`)
}

/** 副本推进到下一关/下一层时通知队友：存活队友弹窗邀请传送，倒地观战队友自动携带进入下一图 */
export function mpSendPartyAdvance(ctx: WorldContext, mapId: string, stageName: string): void {
  if (!isMultiplayerActive(ctx.world)) return
  emitMp(ctx, 0, 'adv', `${mapId}|${stageName}`)
}

export function handleMpPartyItem(
  ctx: WorldContext,
  handlers: MpPacketHandlers,
  fromPid: number,
  remote: RemotePlayerState | undefined,
  kind: string,
  data: string
): boolean {
  const { world } = ctx

  if (kind === 'ann') {
    const f = splitParts(data, ',')
    const equipLabel = toNum(f[0], 0) > 0 ? '防具' : '武器'
    const lv = Math.round(toNum(f[1], 0))
    if (lv >= MP_UPGRADE_ANNOUNCE_MIN_LV) {
      const who = truncateDisplayName(remote?.name ?? `P${fromPid}`, 12)
      world.showToast(`【全房喜报】玩家「${who}」将${equipLabel}强化至 +${lv}！`, 'success', 3.4)
    }
    return true
  }

  if (kind === 'ann_ex') {
    const barIdx = data.indexOf('|')
    const toneCode = Math.round(toNum(barIdx >= 0 ? data.slice(0, barIdx) : '1', 1))
    const msg = barIdx >= 0 ? data.slice(barIdx + 1) : data
    if (msg !== '') {
      const tone =
        toneCode === 3 ? 'error' : toneCode === 2 ? 'warn' : toneCode === 0 ? 'info' : 'success'
      world.showToast(msg, tone, 3.6)
    }
    return true
  }

  if (kind === 'brep') {
    if (remote !== undefined && isSameInstancePeer(world, remote)) {
      const f = splitParts(data, ',')
      world.bossFight.peerStats[fromPid] = {
        pid: fromPid,
        name: truncateDisplayName(remote.name, 10),
        dmg: Math.max(0, Math.round(toNum(f[0], 0))),
        maxHit: Math.max(0, Math.round(toNum(f[1], 0))),
        dodges: Math.max(0, Math.round(toNum(f[2], 0))),
        hits: Math.max(0, Math.round(toNum(f[3], 0))),
        deaths: Math.max(0, Math.round(toNum(f[4], 0)))
      }
    }
    return true
  }

  if (kind === 'party' || kind === 'adv') {
    const barIdx = data.indexOf('|')
    const rawTarget = barIdx >= 0 ? data.slice(0, barIdx) : data
    const segs = splitParts(rawTarget, '@')
    const mapId = segs[0] ?? rawTarget
    const targetEndlessFloor =
      segs.length >= 2 ? Math.max(1, Math.round(toNum(segs[1], 1))) : undefined
    const targetEasterBossId = segs.length >= 3 && segs[2] !== '' ? segs[2] : undefined
    const targetRunSeed =
      segs.length >= 4 && segs[3] !== '' ? Math.max(1, Math.round(toNum(segs[3], 0))) : undefined
    const targetBranchMeta = segs.length >= 5 && segs[4] !== '' ? segs[4] : undefined
    const bossName = barIdx >= 0 ? data.slice(barIdx + 1) : ''
    const targetMap = MAPS[mapId]
    if (targetMap === undefined) return true
    const alreadySameEndless =
      mapId === 'endless_abyss' &&
      world.endlessFloor === (targetEndlessFloor ?? 1) &&
      (targetEasterBossId === undefined || world.endlessRun.easterEggBossId === targetEasterBossId)
    if (world.currentMap.id === mapId && (mapId !== 'endless_abyss' || alreadySameEndless)) {
      return true
    }
    const senderName = truncateDisplayName(remote?.name ?? `P${fromPid}`, 12)
    if (kind === 'adv' && world.playerDead && world.spectating && !targetMap.isSafeZone) {
      handlers.switchToMap(
        mapId,
        targetEndlessFloor,
        targetEasterBossId,
        fromPid,
        undefined,
        targetRunSeed,
        targetBranchMeta
      )
      world.showToast(`已随队友【${senderName}】进入下一战区，继续保持战败观战`, 'info', 2.4)
      return true
    }
    if (world.playerDead || world.blessingDraft.open) return true
    const label = bossName !== '' ? bossName : targetMap.name
    world.openDialog({
      id: 'mp_party_invite',
      title: '全队出征邀请',
      message: `队友【${senderName}】已前往挑战【${label}】。\n` + `是否立即传送至该战场并肩作战？`,
      tone: 'info',
      closable: true,
      defaultIdx: 0,
      buttons: [
        {
          label: '立即参战',
          tone: 'gold',
          onConfirm: () => {
            handlers.switchToMap(
              mapId,
              targetEndlessFloor,
              targetEasterBossId,
              undefined,
              undefined,
              targetRunSeed,
              targetBranchMeta
            )
            return true
          }
        },
        {
          label: '暂不前往',
          tone: 'secondary',
          onConfirm: () => true
        }
      ]
    })
    return true
  }

  if (kind === 'ev_s') {
    const f = splitParts(data, ',')
    const voteId = Math.round(toNum(f[0], 0))
    const initiatorPid = Math.round(toNum(f[1], fromPid))
    if (voteId <= 0 || initiatorPid <= 0) return true
    const ev = world.mp.exitVote
    if (ev.passedPendingExit) return true
    if (ev.active) {
      if (ev.voteId === voteId) return true
      if (
        initiatorPid > ev.initiatorPid ||
        (initiatorPid === ev.initiatorPid && voteId > ev.voteId)
      ) {
        return true
      }
    }
    const initiatorMember = findRosterMember(world.mp, initiatorPid)
    const initiatorName = truncateDisplayName(
      initiatorMember?.name ?? remote?.name ?? `P${initiatorPid}`,
      12
    )
    ev.active = true
    ev.voteId = voteId
    ev.initiatorPid = initiatorPid
    ev.initiatorName = initiatorName
    ev.remainingSec = MP_EXIT_VOTE_DURATION_SEC
    ev.durationSec = MP_EXIT_VOTE_DURATION_SEC
    ev.votes = { [initiatorPid]: 'yes' }
    ev.cooldownSec = 0
    world.showToast(`队友「${initiatorName}」发起了结算退出投票，请在右侧面板投票`, 'info', 3.0)
    evaluateExitVote(ctx, handlers)
    return true
  }

  if (kind === 'ev_v') {
    const f = splitParts(data, ',')
    const voteId = Math.round(toNum(f[0], 0))
    const agree = toNum(f[1], 0) > 0
    const ev = world.mp.exitVote
    if (ev.active && ev.voteId === voteId) {
      ev.votes[fromPid] = agree ? 'yes' : 'no'
      evaluateExitVote(ctx, handlers)
    }
    return true
  }

  if (kind === 'ev_r') {
    const f = splitParts(data, ',')
    const voteId = Math.round(toNum(f[0], 0))
    const passed = toNum(f[1], 0) > 0
    const ev = world.mp.exitVote
    if (ev.voteId === voteId) {
      if (passed) {
        resolveExitVotePassed(ctx, handlers, false)
      } else if (ev.active) {
        const tallies = getExitVoteTallies(world)
        resolveExitVoteFailed(
          ctx,
          `结算退出投票未通过（${tallies.yesCount}/${tallies.total} 同意）`,
          false
        )
      }
    }
    return true
  }

  if (kind === 'chat_nudge') {
    const senderName = truncateDisplayName(
      findRosterMember(world.mp, fromPid)?.name ?? remote?.name ?? `P${fromPid}`,
      12
    )
    if (world.showChatNotice) {
      world.showToast(`队友「${senderName}」正在频道发言，请注意左下角消息`, 'info', 2.6)
      return true
    }
    if (world.dialog.open || world.blessingDraft.open || world.playerDead) {
      world.showToast(`队友「${senderName}」邀请你开启消息通知（设置 → 显示消息通知）`, 'info', 3.2)
      return true
    }
    world.openDialog({
      id: 'mp_chat_nudge',
      title: '队友聊天提醒',
      message: `队友「${senderName}」希望与你文字/语音交流。\n当前你尚未开启左下角「消息通知」，开启后即可看到队伍聊天消息。\n\n是否立即开启？`,
      tone: 'info',
      closable: true,
      defaultIdx: 0,
      buttons: [
        {
          label: '立即开启',
          tone: 'gold',
          onConfirm: () => {
            if (!world.showChatNotice) {
              world.toggleChatNotice()
            }
            world.showToast('已开启左下角消息通知', 'success', 2.2)
            return true
          }
        },
        {
          label: '暂不开启',
          tone: 'secondary',
          onConfirm: () => true
        }
      ]
    })
    return true
  }

  if (kind === 'er_go') {
    const floorNo = Math.max(1, Math.round(toNum(data, world.endlessFloor)))
    if (
      world.currentMap.id !== 'endless_abyss' ||
      remote === undefined ||
      !isSameInstancePeer(world, remote) ||
      world.endlessFloor !== floorNo
    ) {
      return true
    }
    if (world.dialog.open && world.dialog.config.id === 'player_death') {
      world.closeDialog(false)
    }
    if (world.endlessRun.revivesLeft > 0) {
      world.endlessRun.revivesLeft = Math.max(0, world.endlessRun.revivesLeft - 1)
    }
    world.playerDead = false
    world.spectating = false
    world.spectateTargetPid = 0
    world.player.hp = world.player.maxHp
    world.player.invulnTimer = Math.max(world.player.invulnTimer, CONFIG.REVIVE.INVULN_SEC)
    world.player.actionState = 'idle'
    world.player.actionTime = 0
    if (handlers !== undefined) {
      handlers.switchToMap(
        'endless_abyss',
        world.endlessFloor,
        undefined,
        undefined,
        world.mp.instanceId > 0 ? world.mp.instanceId : undefined,
        world.endlessRun.runSeed > 0 ? world.endlessRun.runSeed : undefined
      )
    }
    world.playSfx('playerRevive')
    const who = truncateDisplayName(
      findRosterMember(world.mp, fromPid)?.name ?? remote.name ?? `P${fromPid}`,
      12
    )
    world.showToast(`队友「${who}」发起了全队复活重打第 ${floorNo} 层！`, 'info', 2.4)
    return true
  }

  if (kind === 'pg_s') {
    const f = splitParts(data, '|')
    const gatherId = Math.round(toNum(f[0], 0))
    const targetTag = f[1] ?? ''
    const instId = Math.max(0, Math.round(toNum(f[2], 0)))
    const isAdv = toNum(f[3], 0) > 0
    const label = f[4] ?? targetTag
    if (gatherId <= 0 || targetTag === '') return true
    if (isAdv && remote !== undefined && !isSameInstancePeer(world, remote)) {
      return true
    }
    const pg = world.mp.partyGather
    if (pg.active && pg.gatherId !== gatherId && fromPid > pg.initiatorPid) {
      return true
    }
    const senderName = truncateDisplayName(
      findRosterMember(world.mp, fromPid)?.name ?? remote?.name ?? `P${fromPid}`,
      12
    )
    pg.active = true
    pg.gatherId = gatherId
    pg.initiatorPid = fromPid
    pg.initiatorName = senderName
    pg.targetTag = targetTag
    pg.label = label
    pg.instanceId = instId
    pg.isAdvance = isAdv
    pg.remainingSec = isAdv ? MP_GATHER_ADV_SEC : MP_GATHER_DEPART_SEC
    pg.responses = { [fromPid]: 'ready' }
    pg.dispatched = false
    pg.awaitingConfirm = false

    if (isAdv && world.playerDead && world.spectating) {
      pg.responses[world.mp.localPid] = 'ready'
      emitMp(ctx, 0, 'pg_v', `${gatherId},1`)
      world.showToast(`队友【${senderName}】已准备进入【${label}】，观战将自动跟随`, 'info', 2.4)
      return true
    }
    if (world.playerDead) {
      pg.responses[world.mp.localPid] = 'decline'
      emitMp(ctx, 0, 'pg_v', `${gatherId},0`)
      return true
    }
    if (isLocalBusyForAdvance(world)) {
      world.showToast(
        `队友【${senderName}】已到传送门准备前往【${label}】，请尽快完成当前选择！`,
        'warn',
        3.2
      )
      return true
    }
    world.openDialog({
      id: 'mp_party_invite',
      title: isAdv ? '全队传送准备' : '全队出征集结',
      message: isAdv
        ? `队友【${senderName}】已在传送门就绪，即将全队同步前往【${label}】。\n是否立即准备传送？`
        : `队友【${senderName}】发起了全队出征集结，目标【${label}】。\n点击「立即准备」将在全员就绪后同步进图！`,
      tone: 'info',
      closable: true,
      defaultIdx: 0,
      buttons: [
        {
          label: '立即准备',
          tone: 'gold',
          onConfirm: () => {
            respondPartyGather(ctx, true, handlers)
            return true
          }
        },
        {
          label: '暂不前往',
          tone: 'secondary',
          onConfirm: () => {
            respondPartyGather(ctx, false, handlers)
            return true
          }
        }
      ],
      onCancel: () => {
        respondPartyGather(ctx, false, handlers)
      }
    })
    return true
  }

  if (kind === 'pg_v') {
    const f = splitParts(data, ',')
    const gatherId = Math.round(toNum(f[0], 0))
    const ready = toNum(f[1], 0) > 0
    const pg = world.mp.partyGather
    if (pg.active && pg.gatherId === gatherId) {
      pg.responses[fromPid] = ready ? 'ready' : 'decline'
      evaluatePartyGather(ctx, handlers)
    }
    return true
  }

  if (kind === 'pg_go') {
    const f = splitParts(data, '|')
    const gatherId = Math.round(toNum(f[0], 0))
    const targetTag = f[1] ?? ''
    const instId = Math.max(0, Math.round(toNum(f[2], 0)))
    const isAdv = toNum(f[3], 0) > 0
    const pg = world.mp.partyGather
    if (pg.active && pg.gatherId === gatherId) {
      const myChoice = pg.responses[world.mp.localPid]
      const shouldFollow =
        myChoice === 'ready' ||
        (isAdv && myChoice !== 'decline' && (!world.playerDead || world.spectating))
      pg.active = false
      pg.dispatched = true
      pg.awaitingConfirm = false
      if (world.dialog.open && world.dialog.config.id === 'mp_party_invite') {
        world.closeDialog(false)
      }
      if (shouldFollow && targetTag !== '') {
        preSyncGatheringRemotes(
          world,
          targetTag,
          instId,
          pg.initiatorPid > 0 ? pg.initiatorPid : fromPid,
          isAdv,
          pg.responses
        )
        executeTargetTagSwitch(ctx, handlers, targetTag, instId, isAdv ? fromPid : undefined)
      }
    }
    return true
  }

  if (kind === 'pg_c') {
    const gatherId = Math.round(toNum(data, 0))
    const pg = world.mp.partyGather
    if (pg.active && pg.gatherId === gatherId) {
      const label = pg.label
      pg.active = false
      pg.dispatched = true
      pg.awaitingConfirm = false
      if (
        world.dialog.open &&
        (world.dialog.config.id === 'mp_party_invite' ||
          world.dialog.config.id === 'mp_gather_timeout_confirm')
      ) {
        world.closeDialog(false)
      }
      world.showToast(`发起者已取消【${label}】全队出征集结`, 'info', 2.2)
    }
    return true
  }

  return false
}
