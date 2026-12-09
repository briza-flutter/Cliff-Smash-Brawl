/**
 * 冒险岛风 2D RPG - 4 人联机同步子系统主入口与消息分发调度
 * - `mp_core.ts`：底层常量、合包发送队列、星形中继与战区主机/名单查询
 * - `mp_party.ts`：结算投票、全队同步进图/过门集结与全房播报
 * - `mp_monsters.ts`：怪物/Boss 快照同步、0ms 挑飞抛物线补偿与战斗事件
 * - `mp_remotes.ts`：远端玩家插值回放与 PVP 受击抛物线预测
 */

import { DEFAULT_HERO_ID, getDefaultWeaponForHero, getHeroProto } from '../characters/index'
import {
  emitMp,
  enqueueOut,
  findRemotePlayer,
  flushOutbox,
  getMapHostPid,
  getRelayPid,
  hasSameMapPeers,
  isMapHost,
  isMultiplayerActive,
  MP_FLUSH_PERIOD_SEC,
  MP_HEAD_SEP,
  MP_HEARTBEAT_SEC,
  MP_ITEM_SEP,
  MP_PVP_DUEL_PERIOD_SEC,
  MP_PVP_GROUP_PERIOD_SEC,
  MP_PVP_GROUP_URGENT_FLUSH_MIN_SEC,
  MP_SAME_MAP_PERIOD_SEC,
  MP_URGENT_FLUSH_MIN_SEC,
  mpBroadcastPlayerState,
  mpSendTick,
  splitParts,
  syncRosterFromLocal,
  toNum,
  type MpPacketHandlers
} from './mp_core'
import { handleMpPartyItem, stepExitVote, stepPartyGather } from './mp_party'
import { handleMpProjectileItem } from './mp_projectiles'
import { handleRemotePlayerPacket } from './mp_remotes'
import { PVP_ARENA_MAP_ID } from './pvp_rules'
import { isArenaBattleMapId, SMASH_PREP_MAP_ID } from './smash/smash_rules'
import type { MpRosterMember, RemotePlayerState, WorldContext } from './types'
import { addFloatingText, sanitizeDisplayName } from './utils'

export {
  allocInstanceId,
  createInitialMultiplayerState,
  cycleSpectatePeer,
  decodeUltControl,
  encodeUltControl,
  getAliveSameMapPeers,
  getMapHostPid,
  hasSameMapPeers,
  isMapHost,
  isMultiplayerActive,
  isSameInstancePeer,
  MP_EXIT_VOTE_COOLDOWN_SEC,
  MP_EXIT_VOTE_DURATION_SEC,
  mpBroadcastPlayerState,
  mpSendPvpDmgPacket,
  mpSendPvpPacket,
  mpSendSmashDmgPacket,
  pickNearestAliveTarget,
  resolveSpectateTarget,
  splitParts,
  type MpBossHazardSyncItem,
  type MpPacketHandlers,
  type TargetPlayerAnchor
} from './mp_core'
export {
  mpOnLocalMapChange,
  mpSendHeroField,
  mpSendHeroProjectile,
  mpSendWave
} from './mp_projectiles'
export {
  castExitVote,
  getExitVoteRequiredYes,
  getExitVoteTallies,
  MP_UPGRADE_ANNOUNCE_MIN_LV,
  mpSendBossReport,
  mpSendPartyAdvance,
  mpSendPartyDepart,
  mpSendRoomEventAnnounce,
  mpSendUpgradeAnnounce,
  respondPartyGather,
  sendChatNoticeNudge,
  startExitVote,
  startPartyGather,
  type ExitVoteTallies
} from './mp_party'
export {
  applyRemoteOptimisticPvpHit,
  applyRemotePvpHitImpulse,
  rollbackRemoteOptimisticPvpHit,
  updateRemotePlayers
} from './mp_remotes'

function handleMpItem(
  ctx: WorldContext,
  handlers: MpPacketHandlers,
  fromPid: number,
  kind: string,
  data: string
): void {
  const { world } = ctx
  const mp = world.mp
  if (fromPid <= 0 || fromPid === mp.localPid) return

  const remote = findRemotePlayer(mp, fromPid)
  if (remote === undefined && kind !== 'party' && kind !== 'adv') {
    if (world.worldTime - mp.lastRosterReqAt >= 1.5) {
      mp.lastRosterReqAt = world.worldTime
      emitMp(ctx, -1, 'roster', '')
    }
    return
  }

  if (kind === 'hello' || kind === 'p' || kind === 'map') {
    if (remote !== undefined) {
      handleRemotePlayerPacket(ctx, remote, kind, data)
    }
    return
  }

  if (handleMpPartyItem(ctx, handlers, fromPid, remote, kind, data)) {
    return
  }

  if (kind.slice(0, 3) === 'sm_') {
    handlers.onSmashPacket?.(fromPid, kind, data)
    return
  }
  if (kind.slice(0, 3) === 'pv_') {
    handlers.onPvpPacket?.(fromPid, kind, data)
    return
  }

  if (remote !== undefined) {
    handleMpProjectileItem(ctx, fromPid, remote, kind, data)
  }
}

function handleBundle(ctx: WorldContext, handlers: MpPacketHandlers, data: string): void {
  const mp = ctx.world.mp
  const isRelay = getRelayPid(mp) === mp.localPid
  const rawItems = splitParts(data, MP_ITEM_SEP)
  for (let i = 0; i < rawItems.length; i++) {
    const raw = rawItems[i]
    const h1 = raw.indexOf(MP_HEAD_SEP)
    if (h1 < 0) continue
    const h2 = raw.indexOf(MP_HEAD_SEP, h1 + 1)
    if (h2 < 0) continue
    const h3 = raw.indexOf(MP_HEAD_SEP, h2 + 1)
    if (h3 < 0) continue
    const origin = Math.round(toNum(raw.slice(0, h1), 0))
    const target = Math.round(toNum(raw.slice(h1 + 1, h2), 0))
    const kind = raw.slice(h2 + 1, h3)
    const body = raw.slice(h3 + 1)
    if (origin <= 0 || origin === mp.localPid) continue

    if (target !== 0 && target !== mp.localPid) {
      // 发错中继或 3~4 人局代转发单播包
      if (isRelay) {
        enqueueOut(mp, origin, target, kind, body)
        if (
          kind === 'hit' ||
          kind === 'pv_hit' ||
          kind === 'pv_dmg' ||
          kind === 'sm_hit' ||
          kind === 'sm_dmg' ||
          kind === 'sm_ko' ||
          kind === 'sm_cfg' ||
          kind === 'sm_flow' ||
          kind === 'sm_prep' ||
          kind === 'sm_go' ||
          kind === 'sm_ret_prep' ||
          kind === 'sm_req' ||
          kind === 'sm_slot' ||
          kind === 'sm_st' ||
          kind === 'sm_ret' ||
          kind === 'sm_orb' ||
          kind === 'sm_use' ||
          kind === 'wv' ||
          kind === 'hp' ||
          kind === 'hf' ||
          kind === 'sm_clash' ||
          kind === 'ao' ||
          kind === 'es'
        ) {
          mp.urgentFlush = true
        }
      }
      continue
    }
    if (target === 0 && isRelay && mp.roster.length > 2) {
      enqueueOut(mp, origin, 0, kind, body)
      if (
        kind === 'dm' ||
        kind === 'bm' ||
        kind === 'kill' ||
        kind === 'pv_dmg' ||
        kind === 'sm_dmg' ||
        kind === 'sm_ko' ||
        kind === 'sm_cfg' ||
        kind === 'sm_flow' ||
        kind === 'sm_prep' ||
        kind === 'sm_go' ||
        kind === 'sm_ret_prep' ||
        kind === 'sm_req' ||
        kind === 'sm_slot' ||
        kind === 'sm_st' ||
        kind === 'sm_ret' ||
        kind === 'sm_orb' ||
        kind === 'sm_use' ||
        kind === 'wv' ||
        kind === 'hp' ||
        kind === 'hf' ||
        kind === 'sm_clash' ||
        kind === 'ao' ||
        kind === 'es' ||
        (kind === 'p' &&
          ((ctx.world.currentMap.id === PVP_ARENA_MAP_ID && ctx.world.pvp.phase === 'fighting') ||
            (isArenaBattleMapId(ctx.world.currentMap.id) && ctx.world.smash.phase === 'fighting')))
      ) {
        mp.urgentFlush = true
      }
    }
    handleMpItem(ctx, handlers, origin, kind, body)
  }
}

export function handleMpRoster(
  ctx: WorldContext,
  yourPid: number,
  hostPid: number,
  pids: readonly number[],
  names: readonly string[]
): void {
  const { world } = ctx
  const mp = world.mp
  const firstJoin = mp.localPid <= 0 && yourPid > 0
  const prevCount = mp.roster.length

  mp.localPid = yourPid
  mp.hostPid = hostPid > 0 ? hostPid : 1
  mp.isRoomHost = mp.localPid > 0 && mp.localPid === mp.hostPid
  mp.rosterSyncedAt = world.worldTime

  const oldRoster: Record<number, MpRosterMember> = {}
  for (let i = 0; i < mp.roster.length; i++) {
    const m = mp.roster[i]
    oldRoster[m.pid] = m
  }
  const oldRemotes: Record<number, RemotePlayerState> = {}
  for (let i = 0; i < mp.remotes.length; i++) {
    const r = mp.remotes[i]
    oldRemotes[r.pid] = r
  }

  const nextRoster: MpRosterMember[] = []
  const nextRemotes: RemotePlayerState[] = []
  const lp = world.player

  let hasNewPeer = false
  for (let i = 0; i < pids.length; i++) {
    const pid = Math.round(pids[i])
    if (pid <= 0) continue
    const rawName = names[i]
    const cleanName = rawName !== undefined ? sanitizeDisplayName(rawName) : ''
    const name = cleanName !== '' ? cleanName : `P${pid}`

    if (pid === mp.localPid) {
      nextRoster.push({
        pid,
        name,
        heroId: lp.heroId,
        level: lp.level,
        mapId: world.currentMap.id,
        hp: Math.round(lp.hp),
        maxHp: Math.round(lp.maxHp),
        dead: world.playerDead
      })
    } else {
      const prevM = oldRoster[pid]
      const prevR = oldRemotes[pid]
      if (prevR === undefined) {
        hasNewPeer = true
      }
      const heroId = prevR?.heroId ?? prevM?.heroId ?? DEFAULT_HERO_ID
      const proto = getHeroProto(heroId)
      const r: RemotePlayerState = prevR ?? {
        pid,
        name,
        heroId,
        mapId: prevM?.mapId ?? '',
        instanceId: 0,
        endlessFloor: 1,
        busy: false,
        x: world.currentMap.defaultSpawn.x,
        y: world.currentMap.defaultSpawn.groundY - proto.h,
        targetX: world.currentMap.defaultSpawn.x,
        targetY: world.currentMap.defaultSpawn.groundY - proto.h,
        vx: 0,
        vy: 0,
        w: proto.w,
        h: proto.h,
        facing: 1,
        grounded: true,
        actionState: 'idle',
        actionTime: 0,
        level: prevM?.level ?? 1,
        hp: prevM?.hp ?? proto.baseHp,
        maxHp: prevM?.maxHp ?? proto.baseHp,
        dead: prevM?.dead ?? false,
        hurtBlinkTimer: 0,
        lastSeenAt: world.worldTime,
        weaponLv: 0,
        equippedWeaponId: getDefaultWeaponForHero(heroId).id,
        equippedTitleCode: 0,
        lastPSeq: 0,
        minAcceptPSeq: 0,
        clockOffset: 0,
        clockSynced: false,
        renderTime: 0,
        simX: world.currentMap.defaultSpawn.x,
        simY: world.currentMap.defaultSpawn.groundY - proto.h,
        visErrX: 0,
        visErrY: 0,
        pvpKbActive: false,
        pvpHitSeq: 0,
        pvpHitstunTimer: 0,
        snapT: [],
        snapX: [],
        snapY: [],
        snapVx: [],
        snapVy: [],
        snapGrounded: []
      }
      r.name = name
      nextRemotes.push(r)
      nextRoster.push({
        pid,
        name,
        heroId: r.heroId,
        level: r.level,
        mapId: r.mapId,
        hp: r.hp,
        maxHp: r.maxHp,
        dead: r.dead
      })
    }
  }

  nextRoster.sort((a, b) => a.pid - b.pid)
  nextRemotes.sort((a, b) => a.pid - b.pid)
  mp.roster = nextRoster
  mp.remotes = nextRemotes

  if (nextRoster.length > 1 && prevCount <= 1) {
    world.showToast(`已进入 ${nextRoster.length} 人联机房间`, 'info', 2.2)
  }

  if ((firstJoin || hasNewPeer) && nextRoster.length > 1) {
    mpBroadcastPlayerState(ctx, 'hello')
  }
}

export function handleMpPacket(
  ctx: WorldContext,
  handlers: MpPacketHandlers,
  fromPid: number,
  kind: string,
  data: string
): void {
  if (fromPid <= 0 || fromPid === ctx.world.mp.localPid) return
  if (kind === 'b') {
    handleBundle(ctx, handlers, data)
    return
  }
  handleMpItem(ctx, handlers, fromPid, kind, data)
}

let lastEdgeMapId = ''
let lastEdgeAction = ''
let lastEdgeGrounded = true
let lastEdgeFacing: 1 | -1 = 1
let lastEdgeVxSign = 0
let lastEdgeVy = 0

export function stepMultiplayer(ctx: WorldContext, dt: number, handlers?: MpPacketHandlers): void {
  const { world } = ctx
  const mp = world.mp

  stepExitVote(ctx, handlers, dt)
  stepPartyGather(ctx, handlers, dt)

  if ((mp.localPid <= 0 || mp.roster.length <= 1) && world.worldTime - mp.lastRosterReqAt >= 3.0) {
    mp.lastRosterReqAt = world.worldTime
    emitMp(ctx, -1, 'roster', '')
  }

  const nowMapHost = isMapHost(world)
  if (nowMapHost && !mp.wasMapHost) {
    mp.pendingChunkSeq = 0
    mp.pendingChunkTotal = 0
    mp.pendingChunkParts = {}
    mp.monsterSyncAccum = 0
    if (!world.currentMap.isSafeZone && hasSameMapPeers(world)) {
      addFloatingText(
        world,
        world.player.x + world.player.w * 0.5,
        world.player.y - 44,
        '主机迁移 · 已接管当前战区',
        'info'
      )
    }
  } else if (!nowMapHost && mp.wasMapHost && !world.currentMap.isSafeZone) {
    mp.lastMonsterSeq = 0
    emitMp(ctx, getMapHostPid(world), 'req_ms', '', true)
  }
  mp.wasMapHost = nowMapHost
  syncRosterFromLocal(world)

  if (mp.awaitingInitialMonsters) {
    mp.awaitingMonstersTimer -= dt
    if (world.monsters.length > 0) {
      mp.awaitingInitialMonsters = false
      mp.awaitingMonstersTimer = 0
    } else if (nowMapHost || mp.awaitingMonstersTimer <= 0) {
      mp.awaitingInitialMonsters = false
      mp.awaitingMonstersTimer = 0
      if (!world.victoryPortalActive) {
        handlers?.spawnInitialMonsters?.()
      }
    }
  }

  if (!isMultiplayerActive(world)) {
    mp.outbox = []
    mp.urgentFlush = false
    lastEdgeMapId = ''
    lastEdgeAction = ''
    lastEdgeVxSign = 0
    lastEdgeVy = 0
    return
  }

  if (lastEdgeMapId !== world.currentMap.id) {
    const lp0 = world.player
    lastEdgeMapId = world.currentMap.id
    lastEdgeAction = lp0.actionState
    lastEdgeGrounded = lp0.grounded
    lastEdgeFacing = lp0.facing
    lastEdgeVxSign = Math.abs(lp0.vx) > 8 ? (lp0.vx > 0 ? 1 : -1) : 0
    lastEdgeVy = lp0.vy
  }

  const inPvpFighting =
    (world.currentMap.id === PVP_ARENA_MAP_ID && world.pvp.phase === 'fighting') ||
    (isArenaBattleMapId(world.currentMap.id) && world.smash.phase === 'fighting') ||
    (world.currentMap.id === SMASH_PREP_MAP_ID && world.smash.prepSparring)
  const activePeriod = inPvpFighting
    ? mp.roster.length <= 2
      ? MP_PVP_DUEL_PERIOD_SEC
      : MP_PVP_GROUP_PERIOD_SEC
    : MP_SAME_MAP_PERIOD_SEC

  const sameMap = hasSameMapPeers(world)
  if (sameMap) {
    mp.sendAccum += dt
    const lp = world.player
    const vxSign = Math.abs(lp.vx) > 8 ? (lp.vx > 0 ? 1 : -1) : 0
    const airJumpTriggered = !lp.grounded && !lastEdgeGrounded && lp.vy < lastEdgeVy - 180
    const edgeChanged =
      lp.actionState !== lastEdgeAction ||
      lp.grounded !== lastEdgeGrounded ||
      vxSign !== lastEdgeVxSign ||
      lp.facing !== lastEdgeFacing ||
      airJumpTriggered
    const combatEdge = lp.actionState !== lastEdgeAction || airJumpTriggered
    const urgentMinGap =
      mp.roster.length <= 2 ? MP_URGENT_FLUSH_MIN_SEC : MP_PVP_GROUP_URGENT_FLUSH_MIN_SEC
    const minEdgeGap = inPvpFighting ? urgentMinGap : 0.024
    if ((edgeChanged && mp.sendAccum >= minEdgeGap) || mp.sendAccum >= activePeriod) {
      mpSendTick(ctx, edgeChanged)
      if (combatEdge) {
        mp.urgentFlush = true
      }
      lastEdgeAction = lp.actionState
      lastEdgeGrounded = lp.grounded
      lastEdgeFacing = lp.facing
      lastEdgeVxSign = vxSign
    }
    lastEdgeVy = lp.vy
  } else {
    mp.heartbeatAccum += dt
    if (mp.heartbeatAccum >= MP_HEARTBEAT_SEC) {
      mpSendTick(ctx, true)
    }
  }

  // 纯 PVP 模式无需同步 RPG 怪物快照

  const flushPeriod = inPvpFighting ? activePeriod : MP_FLUSH_PERIOD_SEC
  const urgentMinGap =
    mp.roster.length <= 2 ? MP_URGENT_FLUSH_MIN_SEC : MP_PVP_GROUP_URGENT_FLUSH_MIN_SEC
  mp.flushAccum += dt
  if (
    mp.flushAccum >= flushPeriod ||
    (mp.urgentFlush && mp.flushAccum >= urgentMinGap)
  ) {
    flushOutbox(ctx)
  }
}
