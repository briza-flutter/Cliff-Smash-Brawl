/**
 * 冒险岛风 2D RPG - 联机底层协议常量、合包中继队列与战区主机/名单查询
 */

import { getHeroKit, type UltBossControl } from '../characters/index'
import { getHeroProfile } from './hero_profiles'
import type {
  MapleWorld,
  MonsterEntity,
  MpRosterMember,
  MultiplayerState,
  PvpMatchType,
  PvpStatMode,
  RemotePlayerState,
  WorldContext
} from './types'

/** 联机数据包最大安全单包字节预算（远低于平台 1000 字符上限） */
export const MP_CHUNK_MAX_CHARS = 700
/** 每个怪物快照分包最多容纳怪物数 */
export const MP_CHUNK_MAX_MONSTERS = 16
/** 常规心跳频率（不同地图时） */
export const MP_HEARTBEAT_SEC = 1.0
/** 同地图玩家状态采样周期（约 15Hz，配合起停/转向/跳跃/出招边沿即时触发） */
export const MP_SAME_MAP_PERIOD_SEC = 0.066
/** PVP 决斗（<=2 人）高频采样与冲刷周期（20Hz，兼顾低延迟与千星服务端预算） */
export const MP_PVP_DUEL_PERIOD_SEC = 0.05
/** PVP 混战/组队（3~4 人）采样与冲刷周期（15Hz，与 2d_rpg 同频不排队） */
export const MP_PVP_GROUP_PERIOD_SEC = 0.066
/** 关键战斗事件触发紧急冲刷时的最小间隔防抖（秒，封顶 30Hz 防服务端信号排队） */
export const MP_URGENT_FLUSH_MIN_SEC = 0.033
/** 3~4 人局紧急冲刷防抖（秒，约 22Hz 上限） */
export const MP_PVP_GROUP_URGENT_FLUSH_MIN_SEC = 0.045
/** 本地玩家状态无变化时的最长静默时间（秒），期间不重复发送 */
export const MP_IDLE_RESEND_SEC = 0.5
/** 同地图怪物快照广播周期（10Hz，搭便车并入合包，非主机两帧之间按速度与 60fps 阻尼收敛） */
export const MP_MONSTER_SYNC_PERIOD_SEC = 0.1
/**
 * 合包发送周期（约 15Hz）：每个周期每个目标最多 1 条服务器信号。
 * 千星服务端每秒「节点执行数 + 每轮循环约 20」超过约 1400 会过载，
 * <=3 人时直连单播，4 人时由房间中继（hostPid）在客户端扇出。
 */
export const MP_FLUSH_PERIOD_SEC = 0.066
/** 合包单条信号字符预算 */
export const MP_BUNDLE_MAX_CHARS = 900
/** 合包条目分隔符 / 条目头字段分隔符（业务数据中不得出现） */
export const MP_ITEM_SEP = '~'
export const MP_HEAD_SEP = '^'
/** 常规地图远端玩家发送方时钟插值回放延迟（秒，约 1.24 倍采样周期，彻底消除缓冲欠载卡顿） */
export const MP_INTERP_DELAY_SEC = 0.082
/** PVP/大乱斗 1v1 决斗插值回放延迟（秒，匹配 20Hz 采样周期，消除缓冲欠载卡顿） */
export const MP_PVP_INTERP_DELAY_SEC = 0.058
/** PVP/大乱斗 3~4 人混战插值回放延迟（秒，匹配 15Hz 采样周期） */
export const MP_PVP_GROUP_INTERP_DELAY_SEC = 0.078
/** 网络瞬时抖动超出插值缓冲时的最大速度外推时长（秒） */
export const MP_EXTRAP_MAX_SEC = 0.075
/** 联机结算退出投票持续时长（秒） */
export const MP_EXIT_VOTE_DURATION_SEC = 25
/** 联机结算退出投票失败后的冷却时间（秒） */
export const MP_EXIT_VOTE_COOLDOWN_SEC = 30
/** 投票通过后等待全员存档上传的缓冲时间（秒） */
export const MP_EXIT_VOTE_SETTLE_DELAY_SEC = 0.6
/** 一键提醒队友开启消息通知的冷却时间（秒） */
export const MP_CHAT_NUDGE_COOLDOWN_SEC = 10
/** 安全区全队出征集结倒计时（秒） */
export const MP_GATHER_DEPART_SEC = 10
/** 副本/爬塔过门全队传送倒计时（秒） */
export const MP_GATHER_ADV_SEC = 6
/** 插值缓冲最多保留快照数 */
export const MP_SNAP_KEEP = 8

/** 由 world.ts 注入的子系统回调表（避免与 combat / boss_ai / map_loader 形成循环依赖） */
export interface MpPacketHandlers {
  createMonsterForZone: (this: void, uid: number, zoneIdx: number) => MonsterEntity | undefined
  applyRemoteHit: (
    this: void,
    fromPid: number,
    uid: number,
    dmg: number,
    isCrit: boolean,
    knockMag: number,
    launchY: number,
    hitstunSec: number,
    isHeavy: boolean,
    dir: 1 | -1,
    ultControl: UltBossControl | undefined,
    attackerCenterX: number,
    isSuppress?: boolean
  ) => void
  applySyncedDamage: (
    this: void,
    uid: number,
    newHp: number,
    dir: 1 | -1,
    hitstunSec: number,
    knockVx: number,
    vy: number,
    dmg: number,
    isCrit: boolean,
    attackerPid: number,
    weakExposed: boolean
  ) => void
  applySyncedKill: (
    this: void,
    uid: number,
    zoneIdx: number,
    killX: number,
    killY: number,
    expReward: number,
    coinAmount: number,
    stoneCount: number,
    protectCount: number,
    protectTier: number,
    scrollCount: number,
    scrollTier: number,
    fromBoss: boolean
  ) => void
  applySyncedBossMove: (
    this: void,
    uid: number,
    phase: 1 | 2,
    move: string,
    dir: 1 | -1,
    targetX: number,
    targetY: number,
    startX: number,
    weakExposed: boolean,
    interrupt: boolean,
    ccTimerSec: number,
    ccMode: UltBossControl
  ) => void
  applySyncedBossHazards: (this: void, entries: readonly string[][]) => void
  /** 无尽深渊环境词缀事件（雷点 / 火海 / 血球 / 重力脉冲 / 潮汐 / 冻结 / 挑战进度） */
  applyEndlessEnvEvent?: (this: void, fromPid: number, data: string) => void
  spawnInitialMonsters?: (this: void) => void
  onStageCleared?: (this: void) => void
  onSaveForExitVote?: (this: void) => void
  onSettleForExitVote?: (this: void) => void
  switchToMap: (
    this: void,
    mapId: string,
    endlessFloor?: number,
    easterBossId?: string,
    preserveSpectateTargetPid?: number,
    instanceId?: number,
    endlessRunSeed?: number,
    endlessBranchMeta?: string
  ) => void
  switchToPvpLobby?: (
    this: void,
    statMode: PvpStatMode,
    matchType: PvpMatchType,
    instanceId?: number
  ) => void
  onPvpPacket?: (this: void, fromPid: number, kind: string, data: string) => void
  switchToSmashLobby?: (this: void, inviterPid: number, instanceId?: number) => void
  onSmashPacket?: (this: void, fromPid: number, kind: string, data: string) => void
}

export interface TargetPlayerAnchor {
  x: number
  y: number
  w: number
  h: number
  cx: number
  cy: number
  bottom: number
  alive: boolean
}

export interface MpBossHazardSyncItem {
  kind: 'icicle' | 'wind_orb'
  phase: 1 | 2
  x: number
  targetY: number
  w: number
  h: number
  ringW: number
  delay: number
  dmgMult: number
  atk: number
}

/** 安全按单字符分割字符串（兼容空段且不依赖平台正则实现） */
export function splitParts(str: string, sep: string): string[] {
  const out: string[] = []
  if (str.length === 0) return out
  let start = 0
  while (start <= str.length) {
    const idx = str.indexOf(sep, start)
    if (idx < 0) {
      out.push(str.slice(start))
      break
    }
    out.push(str.slice(start, idx))
    start = idx + sep.length
  }
  return out
}

export function toNum(raw: string | undefined, fallback = 0): number {
  if (raw === undefined || raw === '') return fallback
  const n = Number(raw)
  return n === n && n !== Infinity && n !== -Infinity ? n : fallback
}

export function encodeUltControl(ctrl: UltBossControl | undefined): number {
  if (ctrl === 'none') return 1
  if (ctrl === 'knockback') return 2
  if (ctrl === 'full') return 3
  return 0
}

export function decodeUltControl(code: number): UltBossControl | undefined {
  if (code === 1) return 'none'
  if (code === 2) return 'knockback'
  if (code === 3) return 'full'
  return undefined
}

export function normalizeUltCcMode(raw: string | undefined): UltBossControl {
  if (raw === 'knockback' || raw === 'full') return raw
  return 'none'
}

export function isLocalBusyForAdvance(_world: MapleWorld): boolean {
  return false
}

export function allocInstanceId(mp: MultiplayerState): number {
  const basePid = mp.localPid > 0 ? mp.localPid : 1
  const id = basePid * 10000 + mp.nextInstanceSeq
  mp.nextInstanceSeq += 1
  return id
}

/** 判定远端队友是否与本地玩家处于同一地图、同一副本实例 */
export function isSameInstancePeer(world: MapleWorld, r: RemotePlayerState): boolean {
  if (r.mapId === '' || r.mapId !== world.currentMap.id) return false
  if (world.currentMap.isSafeZone || world.currentMap.id === 'smash_prep') return true
  if (r.instanceId !== world.mp.instanceId) return false
  return true
}

const HERO_WIRE_TABLE: readonly string[] = ['tartaglia', 'noelle', 'diluc', 'jean']
const MAP_WIRE_TABLE: readonly string[] = ['smash_prep', 'smash_arena', 'koth_arena', 'pvp_arena']
const ACTION_WIRE_TABLE: readonly string[] = [
  'idle',
  'run',
  'jump',
  'a1',
  'a2',
  'a3',
  'm1',
  'm2',
  'm3',
  'e1',
  'e2',
  'e3',
  'skill',
  'skill_hold',
  'skill_blast',
  'stance_switch',
  'ult',
  'burst_bow',
  'burst_melee',
  'dodge',
  'hurt',
  'defeat',
  'dead',
  'b1',
  'b2',
  'b3'
]

export function encodeHeroWire(id: string): string {
  const idx = HERO_WIRE_TABLE.indexOf(id)
  return idx >= 0 ? `${idx}` : id
}

export function decodeHeroWire(raw: string | undefined): string {
  if (raw === undefined || raw === '') return ''
  const idx = Number(raw)
  if (idx === idx && idx >= 0 && idx < HERO_WIRE_TABLE.length && `${Math.round(idx)}` === raw) {
    return HERO_WIRE_TABLE[Math.round(idx)]
  }
  return raw
}

export function encodeMapWire(id: string): string {
  const idx = MAP_WIRE_TABLE.indexOf(id)
  return idx >= 0 ? `${idx}` : id
}

export function decodeMapWire(raw: string | undefined): string {
  if (raw === undefined || raw === '') return ''
  const idx = Number(raw)
  if (idx === idx && idx >= 0 && idx < MAP_WIRE_TABLE.length && `${Math.round(idx)}` === raw) {
    return MAP_WIRE_TABLE[Math.round(idx)]
  }
  return raw
}

export function encodeActionWire(st: string): string {
  const idx = ACTION_WIRE_TABLE.indexOf(st)
  return idx >= 0 ? `${idx}` : st
}

export function decodeActionWire(raw: string | undefined): string {
  if (raw === undefined || raw === '') return 'idle'
  const idx = Number(raw)
  if (idx === idx && idx >= 0 && idx < ACTION_WIRE_TABLE.length && `${Math.round(idx)}` === raw) {
    return ACTION_WIRE_TABLE[Math.round(idx)]
  }
  return raw
}

export function encodeLocalPlayerPacket(world: MapleWorld): string {
  const p = world.player
  const deadFlag = world.playerDead ? 1 : 0
  const groundFlag = p.grounded ? 1 : 0
  const busyFlag = isLocalBusyForAdvance(world) ? 1 : 0
  const titleCode = getHeroProfile(world, p.heroId).equippedTitleCode
  const pv = world.pvp.victim
  const localSuperArmor = getHeroKit(p.heroId).hooks.isHurtSuperArmor?.(p) === true
  let pvpFlag = 0
  if (world.smash.phase === 'fighting' || world.smash.prepSparring) {
    let lf: (typeof world.smash.fighters)[number] | undefined
    for (let i = 0; i < world.smash.fighters.length; i++) {
      if (world.smash.fighters[i].isPlayer) {
        lf = world.smash.fighters[i]
        break
      }
    }
    if ((lf !== undefined && lf.comboProtectTimer > 0) || p.invulnTimer > 0.25) {
      pvpFlag = 1
    } else if (lf !== undefined && lf.guardBrokenTimer > 0) {
      pvpFlag = 2
    } else if (localSuperArmor) {
      pvpFlag = 4
    }
  } else if (world.pvp.phase === 'fighting' || world.pvp.phase === 'training') {
    pvpFlag =
      pv.protectTimer > 0
        ? 1
        : pv.guardBrokenTimer > 0
          ? 2
          : localSuperArmor
            ? 4
            : pv.dodgeChainCount >= 2 && pv.dodgeChainResetTimer > 0
              ? 3
              : 0
  }
  const juggleFlag =
    (world.pvp.phase === 'fighting' || world.pvp.phase === 'training') && pv.juggleActive ? 1 : 0
  return (
    `${encodeHeroWire(p.heroId)},${p.combatLevel},${encodeMapWire(world.currentMap.id)},${Math.round(p.hp)},${Math.round(p.maxHp)},` +
    `${deadFlag},${Math.round(p.x)},${Math.round(p.y)},${Math.round(p.vx)},${Math.round(p.vy)},` +
    `${p.facing},${groundFlag},${encodeActionWire(p.actionState)},${Math.round(p.actionTime * 100)},` +
    `${Math.round(p.weaponLv)},,${world.mp.instanceId},1,${busyFlag},${titleCode},${pvpFlag},${juggleFlag}`
  )
}

/** 对外暴露的 PVP 联机包入队接口（复用现有合包与中继通道） */
export function mpSendPvpPacket(
  ctx: WorldContext,
  targetPid: number,
  kind: string,
  data: string,
  urgent = false
): void {
  emitMp(ctx, targetPid, kind, data, urgent)
}

/**
 * 发送 PVP 受击裁决回执 `pv_dmg`：
 * - 向全员广播战绩与状态；
 * - 若受击方与攻击方均非当前房间中继，则额外向攻击方发送 1 跳点对点单播，消除 3~4 人局中继二跳排队；
 * - 标记 `urgentFlush`，当帧末尾立即冲刷出队。
 */
export function mpSendPvpDmgPacket(ctx: WorldContext, attackerPid: number, data: string): void {
  if (ctx.mpTransport === undefined) return
  const mp = ctx.world.mp
  if (mp.localPid <= 0) return
  const clean = stripSeparators(data)
  enqueueOut(mp, mp.localPid, 0, 'pv_dmg', clean)
  const relay = getRelayPid(mp)
  if (
    mp.localPid !== relay &&
    attackerPid > 0 &&
    attackerPid !== mp.localPid &&
    attackerPid !== relay
  ) {
    enqueueOut(mp, mp.localPid, attackerPid, 'pv_dmg', clean)
  }
  mp.urgentFlush = true
}

/**
 * 发送大乱斗受击裁决回执 `sm_dmg`：
 * - 广播全员同步击飞百分比与权威坐标；
 * - 4 人局若受击方与攻击方均非中继，额外向攻击方发送 1 跳点对点单播消除中继二跳；
 * - 标记 `urgentFlush` 当帧立即冲刷。
 */
export function mpSendSmashDmgPacket(ctx: WorldContext, attackerPid: number, data: string): void {
  if (ctx.mpTransport === undefined) return
  const mp = ctx.world.mp
  if (mp.localPid <= 0) return
  const clean = stripSeparators(data)
  enqueueOut(mp, mp.localPid, 0, 'sm_dmg', clean)
  const relay = getRelayPid(mp)
  if (
    mp.localPid !== relay &&
    mp.roster.length > 3 &&
    attackerPid > 0 &&
    attackerPid !== mp.localPid &&
    attackerPid !== relay
  ) {
    enqueueOut(mp, mp.localPid, attackerPid, 'sm_dmg', clean)
  }
  mp.urgentFlush = true
}

/**
 * 入队一条联机消息（`targetPid`：0 = 全员，>0 = 指定玩家，-1 = 立即向服务端请求刷新名单）。
 * 常规消息由 `flushOutbox` 按周期合包后单播发送；`urgent` 为真时在最小防抖间隔后立即冲刷。
 */
export function emitMp(
  ctx: WorldContext,
  targetPid: number,
  kind: string,
  data: string,
  urgent = false
): void {
  if (ctx.mpTransport === undefined) return
  const mp = ctx.world.mp
  if (targetPid < 0) {
    ctx.mpTransport.sendSignal(mp.localPid, -1, kind, data)
    return
  }
  if (mp.localPid <= 0) return
  enqueueOut(mp, mp.localPid, targetPid, kind, stripSeparators(data))
  if (urgent) {
    mp.urgentFlush = true
  }
}

export function enqueueOut(
  mp: MultiplayerState,
  origin: number,
  target: number,
  kind: string,
  data: string
): void {
  // 玩家状态、战局快照与单包怪物快照只保留最新一条，避免中继积压或拆分额外信号包
  if (
    kind === 'p' ||
    kind === 'sm_st' ||
    kind === 'sm_prep' ||
    kind === 'sm_cfg' ||
    kind === 'sm_flow'
  ) {
    for (let i = 0; i < mp.outbox.length; i++) {
      const it = mp.outbox[i]
      if (it.kind === kind && it.origin === origin && it.target === target) {
        it.data = data
        return
      }
    }
  } else if (kind === 'ms' && data.indexOf(',0,1|') > 0) {
    for (let i = 0; i < mp.outbox.length; i++) {
      const it = mp.outbox[i]
      if (
        it.kind === 'ms' &&
        it.origin === origin &&
        it.target === target &&
        it.data.indexOf(',0,1|') > 0
      ) {
        it.data = data
        return
      }
    }
  }
  mp.outbox.push({ origin, target, kind, data })
}

export function stripSeparators(text: string): string {
  if (text.indexOf(MP_ITEM_SEP) < 0 && text.indexOf(MP_HEAD_SEP) < 0) return text
  return splitParts(splitParts(text, MP_ITEM_SEP).join(''), MP_HEAD_SEP).join('')
}

/** 房间中继 pid：服务端下发的 hostPid（在场最小 pid），不在名单时取名单最小 pid */
export function getRelayPid(mp: MultiplayerState): number {
  if (findRosterMember(mp, mp.hostPid) !== undefined) return mp.hostPid
  let minPid = mp.localPid
  for (let i = 0; i < mp.roster.length; i++) {
    const pid = mp.roster[i].pid
    if (pid > 0 && (minPid <= 0 || pid < minPid)) minPid = pid
  }
  return minPid
}

function sendBundle(ctx: WorldContext, dest: number, parts: readonly string[]): void {
  if (ctx.mpTransport === undefined || parts.length === 0) return
  ctx.mpTransport.sendSignal(ctx.world.mp.localPid, dest, 'b', parts.join(MP_ITEM_SEP))
}

/**
 * 星形拓扑合包发送：
 * - 中继：给名单内每位其他玩家各发 1 条单播（含自身消息 + 代转发的他人消息）
 * - 非中继：广播类消息发给中继代转；点对点消息直接单播给目标
 */
export function flushOutbox(ctx: WorldContext): void {
  const mp = ctx.world.mp
  const items = mp.outbox
  mp.outbox = []
  mp.flushAccum = 0
  mp.urgentFlush = false
  if (items.length === 0 || ctx.mpTransport === undefined || mp.localPid <= 0) return

  const relay = getRelayPid(mp)
  const isRelay = relay === mp.localPid
  const useDirectMesh = isRelay || mp.roster.length <= 2
  const dests: number[] = []
  if (useDirectMesh) {
    for (let i = 0; i < mp.roster.length; i++) {
      const pid = mp.roster[i].pid
      if (pid > 0 && pid !== mp.localPid) dests.push(pid)
    }
  } else {
    if (relay > 0) dests.push(relay)
    for (let i = 0; i < items.length; i++) {
      const t = items[i].target
      if (t > 0 && t !== relay && t !== mp.localPid && dests.indexOf(t) < 0) dests.push(t)
    }
  }

  for (let di = 0; di < dests.length; di++) {
    const dest = dests[di]
    let parts: string[] = []
    let len = 0
    for (let i = 0; i < items.length; i++) {
      const it = items[i]
      let include: boolean
      if (useDirectMesh) {
        include = (it.target === 0 || it.target === dest) && it.origin !== dest
      } else if (dest === relay) {
        include = it.target === 0 || it.target === relay
      } else {
        include = it.target === dest
      }
      if (!include) continue
      const enc = `${it.origin}${MP_HEAD_SEP}${it.target}${MP_HEAD_SEP}${it.kind}${MP_HEAD_SEP}${it.data}`
      if (parts.length > 0 && len + enc.length + 1 > MP_BUNDLE_MAX_CHARS) {
        sendBundle(ctx, dest, parts)
        parts = []
        len = 0
      }
      parts.push(enc)
      len += enc.length + 1
    }
    sendBundle(ctx, dest, parts)
  }
}

export function findRosterMember(mp: MultiplayerState, pid: number): MpRosterMember | undefined {
  for (let i = 0; i < mp.roster.length; i++) {
    if (mp.roster[i].pid === pid) return mp.roster[i]
  }
  return undefined
}

export function findRemotePlayer(mp: MultiplayerState, pid: number): RemotePlayerState | undefined {
  for (let i = 0; i < mp.remotes.length; i++) {
    if (mp.remotes[i].pid === pid) return mp.remotes[i]
  }
  return undefined
}

export function syncRosterFromRemote(mp: MultiplayerState, r: RemotePlayerState): void {
  const member = findRosterMember(mp, r.pid)
  if (member === undefined) return
  member.heroId = r.heroId
  member.level = r.level
  member.mapId = r.mapId
  member.hp = r.hp
  member.maxHp = r.maxHp
  member.dead = r.dead
}

export function syncRosterFromLocal(world: MapleWorld): void {
  const mp = world.mp
  if (mp.localPid <= 0) return
  const member = findRosterMember(mp, mp.localPid)
  if (member === undefined) return
  const lp = world.player
  member.heroId = lp.heroId
  member.level = lp.level
  member.mapId = world.currentMap.id
  member.hp = Math.round(lp.hp)
  member.maxHp = Math.round(lp.maxHp)
  member.dead = world.playerDead
}

export function createInitialMultiplayerState(): MultiplayerState {
  return {
    localPid: 0,
    hostPid: 1,
    isRoomHost: true,
    roster: [],
    remotes: [],
    rosterSyncedAt: -10,
    sendAccum: 0,
    heartbeatAccum: 0,
    monsterSyncAccum: 0,
    monsterSeq: 0,
    lastMonsterSeq: 0,
    pendingChunkSeq: 0,
    pendingChunkTotal: 0,
    pendingChunkParts: {},
    wasMapHost: true,
    lastRosterReqAt: -10,
    outbox: [],
    flushAccum: 0,
    urgentFlush: false,
    lastPlayerPacket: '',
    lastPlayerPacketAt: -10,
    localPSeq: 0,
    nextHitSeq: 0,
    exitVote: {
      active: false,
      voteId: 0,
      initiatorPid: 0,
      initiatorName: '',
      remainingSec: 0,
      durationSec: MP_EXIT_VOTE_DURATION_SEC,
      votes: {},
      passedPendingExit: false,
      pendingExitDelaySec: 0,
      cooldownSec: 0,
      nextSeq: 1
    },
    lastChatNudgeAt: -30,
    instanceId: 0,
    nextInstanceSeq: 1,
    partyGather: {
      active: false,
      gatherId: 0,
      initiatorPid: 0,
      initiatorName: '',
      targetTag: '',
      label: '',
      instanceId: 0,
      isAdvance: false,
      remainingSec: 0,
      responses: {},
      dispatched: false,
      awaitingConfirm: false,
      nextSeq: 1
    },
    awaitingInitialMonsters: false,
    awaitingMonstersTimer: 0
  }
}

export function isMultiplayerActive(world: MapleWorld): boolean {
  return world.mp.localPid > 0 && world.mp.roster.length > 1
}

export function hasSameMapPeers(world: MapleWorld): boolean {
  const remotes = world.mp.remotes
  for (let i = 0; i < remotes.length; i++) {
    if (isSameInstancePeer(world, remotes[i])) return true
  }
  return false
}

export function getMapHostPid(world: MapleWorld): number {
  const mp = world.mp
  if (mp.localPid <= 0) return 1
  let minPid = mp.localPid
  for (let i = 0; i < mp.remotes.length; i++) {
    const r = mp.remotes[i]
    if (isSameInstancePeer(world, r) && r.pid > 0 && r.pid < minPid) {
      minPid = r.pid
    }
  }
  return minPid
}

export function isMapHost(world: MapleWorld): boolean {
  const mp = world.mp
  if (mp.localPid <= 0) return true
  return mp.localPid === getMapHostPid(world)
}

/** 选出同一地图内距离 `(refX, refY)` 最近的存活玩家坐标（主机 AI 索敌用） */
export function pickNearestAliveTarget(
  world: MapleWorld,
  refX: number,
  refY: number
): TargetPlayerAnchor {
  const lp = world.player
  const localAlive = !world.playerDead && lp.hp > 0
  let bestX = lp.x
  let bestY = lp.y
  let bestW = lp.w
  let bestH = lp.h
  let bestDistSq = localAlive
    ? (lp.x + lp.w * 0.5 - refX) * (lp.x + lp.w * 0.5 - refX) +
      (lp.y + lp.h * 0.5 - refY) * (lp.y + lp.h * 0.5 - refY)
    : 1e15
  let foundAlive = localAlive

  const remotes = world.mp.remotes
  for (let i = 0; i < remotes.length; i++) {
    const r = remotes[i]
    if (isSameInstancePeer(world, r) && !r.dead && r.hp > 0) {
      const rx = r.x + r.w * 0.5
      const ry = r.y + r.h * 0.5
      const dSq = (rx - refX) * (rx - refX) + (ry - refY) * (ry - refY)
      if (!foundAlive || dSq < bestDistSq) {
        bestDistSq = dSq
        bestX = r.x
        bestY = r.y
        bestW = r.w
        bestH = r.h
        foundAlive = true
      }
    }
  }

  return {
    x: bestX,
    y: bestY,
    w: bestW,
    h: bestH,
    cx: bestX + bestW * 0.5,
    cy: bestY + bestH * 0.5,
    bottom: bestY + bestH,
    alive: foundAlive
  }
}

/** 返回当前所在同图同实例内所有仍存活的远端队友（按 PID 升序；PVP 中排除观战席位） */
export function getAliveSameMapPeers(world: MapleWorld): RemotePlayerState[] {
  const remotes = world.mp.remotes
  const inPvpMatch = world.pvp.phase !== 'none' && world.pvp.phase !== 'training'
  const out: RemotePlayerState[] = []
  for (let i = 0; i < remotes.length; i++) {
    const r = remotes[i]
    if (!isSameInstancePeer(world, r) || r.dead || r.hp <= 0) continue
    if (inPvpMatch) {
      let isSpec = false
      const members = world.pvp.match.members
      for (let mi = 0; mi < members.length; mi++) {
        if (members[mi].pid === r.pid && members[mi].slot === 'spec') {
          isSpec = true
          break
        }
      }
      if (isSpec) continue
    }
    out.push(r)
  }
  return out
}

/** 解析当前有效观战目标；若原目标已阵亡或离开地图则自动切换至首位同图存活队友 */
export function resolveSpectateTarget(world: MapleWorld): RemotePlayerState | undefined {
  const alive = getAliveSameMapPeers(world)
  if (alive.length === 0) {
    world.spectateTargetPid = 0
    return undefined
  }
  if (world.spectateTargetPid > 0) {
    for (let i = 0; i < alive.length; i++) {
      if (alive[i].pid === world.spectateTargetPid) return alive[i]
    }
  }
  world.spectateTargetPid = alive[0].pid
  return alive[0]
}

/** 在观战模式下按方向切换到上/下一位同图存活队友 */
export function cycleSpectatePeer(world: MapleWorld, delta = 1): RemotePlayerState | undefined {
  const alive = getAliveSameMapPeers(world)
  if (alive.length === 0) {
    world.spectateTargetPid = 0
    return undefined
  }
  let curIdx = 0
  for (let i = 0; i < alive.length; i++) {
    if (alive[i].pid === world.spectateTargetPid) {
      curIdx = i
      break
    }
  }
  const step = delta < 0 ? -1 : 1
  const nextIdx = (curIdx + step + alive.length) % alive.length
  const next = alive[nextIdx]
  world.spectateTargetPid = next.pid
  return next
}

export function pushRemoteSnapshot(
  r: RemotePlayerState,
  senderTimeSec: number,
  x: number,
  y: number,
  vx = 0,
  vy = 0,
  grounded = true
): void {
  const n = r.snapT.length
  const safeT = n > 0 && senderTimeSec <= r.snapT[n - 1] ? r.snapT[n - 1] + 0.001 : senderTimeSec
  r.snapT.push(safeT)
  r.snapX.push(x)
  r.snapY.push(y)
  r.snapVx.push(vx)
  r.snapVy.push(vy)
  r.snapGrounded.push(grounded)
  while (r.snapT.length > MP_SNAP_KEEP) {
    r.snapT.shift()
    r.snapX.shift()
    r.snapY.shift()
    r.snapVx.shift()
    r.snapVy.shift()
    r.snapGrounded.shift()
  }
}

export function resetRemoteSnapshots(r: RemotePlayerState): void {
  r.snapT = []
  r.snapX = []
  r.snapY = []
  r.snapVx = []
  r.snapVy = []
  r.snapGrounded = []
}

/**
 * 联机受击/事件包滑动窗口序号去重器：
 * 返回 `true` 表示首次收到该序号并已登记，返回 `false` 表示重复包应丢弃。
 */
export function markPacketSeqSeen(
  seenByPid: Record<number, number[]>,
  fromPid: number,
  seq: number,
  windowSize = 16
): boolean {
  if (seq <= 0) return true
  let seen = seenByPid[fromPid]
  if (seen === undefined || seq === 1) {
    seen = []
    seenByPid[fromPid] = seen
  }
  if (seen.indexOf(seq) >= 0) {
    return false
  }
  seen.push(seq)
  if (seen.length > windowSize) {
    seen.shift()
  }
  return true
}

export function mpBroadcastPlayerState(
  ctx: WorldContext,
  kind: 'hello' | 'p' = 'p',
  urgent = false
): void {
  const { world } = ctx
  if (!isMultiplayerActive(world)) return
  const mp = world.mp
  const core = encodeLocalPlayerPacket(world)
  mp.localPSeq += 1
  const packet = `${core},${mp.localPSeq},${Math.round(world.worldTime * 1000)}`
  emitMp(ctx, 0, kind, packet, urgent)
  mp.lastPlayerPacket = core
  mp.lastPlayerPacketAt = world.worldTime
  mp.sendAccum = 0
  mp.heartbeatAccum = 0
}

export function mpSendTick(ctx: WorldContext, force: boolean): void {
  const { world } = ctx
  const mp = world.mp
  mp.sendAccum = 0
  mp.heartbeatAccum = 0
  const core = encodeLocalPlayerPacket(world)
  // 站立不动等无变化时降频到 MP_IDLE_RESEND_SEC 一次，节省服务端预算
  if (
    !force &&
    core === mp.lastPlayerPacket &&
    world.worldTime - mp.lastPlayerPacketAt < MP_IDLE_RESEND_SEC
  ) {
    return
  }
  mp.lastPlayerPacket = core
  mp.lastPlayerPacketAt = world.worldTime
  mp.localPSeq += 1
  const packet = `${core},${mp.localPSeq},${Math.round(world.worldTime * 1000)}`
  emitMp(ctx, 0, 'p', packet)
}
