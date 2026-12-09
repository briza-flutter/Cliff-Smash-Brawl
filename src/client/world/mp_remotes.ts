/**
 * 冒险岛风 2D RPG - 远端玩家同步引擎（抗抖动发送方时钟插值 + 序列号门控 0ms 受击/挑飞确定性物理）
 *
 * 核心架构：
 * 1. 常态移动模式（Sender-Clock PLL Interpolation）：
 *    - 状态包携带单调递增序号 `pSeq` 与发送方世界毫秒时钟 `stMs`；
 *    - 接收端用非对称 PLL 平滑估计 `clockOffset = stSec - localTime`，回放游标 `renderTime` 单调推进，
 *      消除网络到达抖动造成的“忽快忽慢/倒退微卡顿”；
 *    - 切换与欠载恢复产生的任何微小位移差全部吸收进指数衰减视觉残差 `(visErrX, visErrY)`，保证 C0 连续。
 * 2. 受击/挑飞物理接管模式（Deterministic Knockback Mode，`pvpKbActive`）：
 *    - 攻击方命中当帧（0ms）携带 `hitSeq` 启动本地受击仿真；
 *    - 受击方回执 `pv_dmg` / `sm_dmg` 携带 `ackPSeq`、`hitSeq` 与精确剩余 `hitstunTimer`：
 *      - `pSeq < minAcceptPSeq` 的在途旧包被数学级精确丢弃，无需魔法计时器猜测；
 *      - `hitSeq < pvpHitSeq` 的多段连击旧回执只更新数值，不打断新一段击飞轨迹与受击动画；
 *      - 权威轨迹通过与 `player.ts` 完全同构的 `stepRemoteKnockbackArc` 前推至当前相位，锁定 `simX/simY`，
 *        起飞偏差在空中上升期经 `visErrX/visErrY` 完全平滑收敛，挑飞落地瞬间按硬直归零立停，杜绝落地后回移。
 */

import {
  DEFAULT_HERO_ID,
  getDefaultWeaponForHero,
  getHeroProto,
  getMoveDef,
  getWeaponProto,
  isActionStateId,
  isHeroId,
  type ActionStateId
} from '../characters/index'
import { CONFIG } from '../config'
import {
  FIGHTER_HURT_HOLD_RATIO,
  isFighterEscapeOrSuperState,
  shouldHoldFighterHurtPose,
  stepFighterKnockbackArc
} from './fighter_shared'
import {
  decodeActionWire,
  decodeHeroWire,
  decodeMapWire,
  isMapHost,
  isSameInstancePeer,
  MP_EXTRAP_MAX_SEC,
  MP_INTERP_DELAY_SEC,
  MP_PVP_GROUP_INTERP_DELAY_SEC,
  MP_PVP_INTERP_DELAY_SEC,
  mpBroadcastPlayerState,
  pushRemoteSnapshot,
  resetRemoteSnapshots,
  splitParts,
  syncRosterFromRemote,
  toNum
} from './mp_core'
import { PVP_ARENA_MAP_ID } from './pvp_rules'
import { isArenaBattleMapId, SMASH_PREP_MAP_ID } from './smash/smash_rules'
import type { MapleWorld, RemotePlayerState, WorldContext } from './types'
import { clamp, findLandingPlatform } from './utils'
import { getConfinedXRange } from './zones'

const interpGoalScratch = { x: 0, y: 0 }

function isPvpOrSmashFighting(world: MapleWorld, mapId: string): boolean {
  return (
    (mapId === PVP_ARENA_MAP_ID && world.pvp.phase === 'fighting') ||
    (isArenaBattleMapId(mapId) && world.smash.phase === 'fighting') ||
    (mapId === SMASH_PREP_MAP_ID && world.smash.prepSparring)
  )
}

function getActiveInterpDelay(world: MapleWorld): number {
  const mapId = world.currentMap.id
  if (isPvpOrSmashFighting(world, mapId)) {
    return world.mp.roster.length <= 2 ? MP_PVP_INTERP_DELAY_SEC : MP_PVP_GROUP_INTERP_DELAY_SEC
  }
  return MP_INTERP_DELAY_SEC
}

/** 非对称抗抖动 PLL 更新发送方时钟偏移（快包快速上锁，延迟抖动包极慢微调） */
function syncRemoteClock(
  world: MapleWorld,
  r: RemotePlayerState,
  senderTimeSec: number,
  forceSnap: boolean
): void {
  const sampleOffset = senderTimeSec - world.worldTime
  if (!r.clockSynced || forceSnap || Math.abs(sampleOffset - r.clockOffset) > 0.6) {
    r.clockOffset = sampleOffset
    r.clockSynced = true
    r.renderTime = senderTimeSec - getActiveInterpDelay(world)
    return
  }
  if (sampleOffset > r.clockOffset) {
    r.clockOffset += (sampleOffset - r.clockOffset) * 0.25
  } else {
    r.clockOffset += (sampleOffset - r.clockOffset) * 0.035
  }
}

/** 在网络瞬时欠载超出末尾快照时，按真实平台与边界约束短距速度外推 */
function extrapolateFromSnapshot(
  world: MapleWorld,
  r: RemotePlayerState,
  idx: number,
  aheadSec: number
): void {
  const sx = r.snapX[idx]
  const sy = r.snapY[idx]
  const svx = r.snapVx[idx]
  const svy = r.snapVy[idx]
  const sgrounded = r.snapGrounded[idx]
  if (aheadSec <= 0.0005) {
    interpGoalScratch.x = sx
    interpGoalScratch.y = sy
    return
  }
  const xRange = getConfinedXRange(world.currentMap, sx + r.w * 0.5, r.w)
  const gx = clamp(sx + svx * aheadSec, xRange.minX, xRange.maxX)
  if (sgrounded) {
    interpGoalScratch.x = gx
    interpGoalScratch.y = sy
    return
  }
  const grav = CONFIG.PLAYER.GRAVITY
  let gy = sy + svy * aheadSec + 0.5 * grav * aheadSec * aheadSec
  const endVy = svy + grav * aheadSec
  if (endVy >= 0) {
    const landed = findLandingPlatform(
      world.currentMap.platforms,
      gx,
      r.w,
      endVy,
      sy + r.h,
      gy + r.h,
      true
    )
    if (landed !== undefined) {
      gy = landed.y - r.h
    }
  }
  interpGoalScratch.x = gx
  interpGoalScratch.y = gy
}

/** 根据发送方时钟游标 `renderTime` 采样平滑插值目标点 */
function sampleRemoteInterpGoal(
  world: MapleWorld,
  r: RemotePlayerState,
  renderT: number
): typeof interpGoalScratch {
  const n = r.snapT.length
  if (n === 0) {
    interpGoalScratch.x = r.targetX
    interpGoalScratch.y = r.targetY
    return interpGoalScratch
  }
  if (n === 1) {
    const ahead = clamp(renderT - r.snapT[0], 0, MP_EXTRAP_MAX_SEC)
    extrapolateFromSnapshot(world, r, 0, ahead)
    return interpGoalScratch
  }
  if (renderT <= r.snapT[0]) {
    interpGoalScratch.x = r.snapX[0]
    interpGoalScratch.y = r.snapY[0]
    return interpGoalScratch
  }
  if (renderT >= r.snapT[n - 1]) {
    const ahead = clamp(renderT - r.snapT[n - 1], 0, MP_EXTRAP_MAX_SEC)
    extrapolateFromSnapshot(world, r, n - 1, ahead)
    return interpGoalScratch
  }
  for (let k = 0; k < n - 1; k++) {
    const t0 = r.snapT[k]
    const t1 = r.snapT[k + 1]
    if (renderT >= t0 && renderT <= t1) {
      const span = t1 - t0
      const a = span > 0.0001 ? (renderT - t0) / span : 1
      const gx = r.snapX[k] + (r.snapX[k + 1] - r.snapX[k]) * a
      let gy = r.snapY[k] + (r.snapY[k + 1] - r.snapY[k]) * a
      // 同一跳跃抛物线相邻采样点补充重力弧拱修正，消除折线削顶
      if (
        !r.snapGrounded[k] &&
        !r.snapGrounded[k + 1] &&
        span <= 0.16 &&
        r.snapVy[k + 1] > r.snapVy[k]
      ) {
        gy -= 0.5 * CONFIG.PLAYER.GRAVITY * span * span * a * (1 - a)
      }
      interpGoalScratch.x = gx
      interpGoalScratch.y = gy
      return interpGoalScratch
    }
  }
  interpGoalScratch.x = r.snapX[n - 1]
  interpGoalScratch.y = r.snapY[n - 1]
  return interpGoalScratch
}

/** 每帧衰减视觉残差 `(visErrX, visErrY)` 并合成最终渲染/判定坐标 `(r.x, r.y)` */
function commitRemoteVisualPosition(world: MapleWorld, r: RemotePlayerState, dt: number): void {
  if (Math.abs(r.visErrX) > 0.12) {
    if (r.pvpKbActive && Math.abs(r.vx) > 65 && r.visErrX * r.vx > 0) {
      // 高速横向击退期间限制反向残差收敛速率，保证角色始终顺击退方向平滑前移而不倒退；
      // 垂直上挑（|vx| <= 65）不受限，在上升期 0.2s 内即 100% 收敛至权威落点
      const wantReduce = Math.abs(r.visErrX) * (1 - Math.exp(-15 * dt))
      const maxReduce = Math.abs(r.vx) * dt * 0.72
      const reduce = Math.min(wantReduce, maxReduce)
      r.visErrX += r.visErrX > 0 ? -reduce : reduce
    } else {
      r.visErrX *= Math.exp(-20 * dt)
    }
    if (Math.abs(r.visErrX) <= 0.12) {
      r.visErrX = 0
    }
  } else {
    r.visErrX = 0
  }

  if (Math.abs(r.visErrY) > 0.12) {
    r.visErrY *= Math.exp(-20 * dt)
    if (Math.abs(r.visErrY) <= 0.12) {
      r.visErrY = 0
    }
  } else {
    r.visErrY = 0
  }

  const xRange = getConfinedXRange(world.currentMap, r.simX + r.w * 0.5, r.w)
  r.x = clamp(r.simX + r.visErrX, xRange.minX, xRange.maxX)
  r.y = r.simY + r.visErrY
}

/**
 * 攻击方本地命中远端代理当帧（0ms）乐观进入受击/挑飞接管模式：
 * 消除 1 个 RTT 的起飞滞后，并记录 `hitSeq` 与精确预测硬直 `hitstunSec`。
 */
export function applyRemoteOptimisticPvpHit(
  world: MapleWorld,
  r: RemotePlayerState,
  vx: number,
  vy: number,
  applyVy: boolean,
  juggleActive: boolean,
  juggleHits: number,
  hitstunSec = 0.28,
  hitSeq = 0
): void {
  r.pvpKbActive = true
  if (hitSeq > 0) {
    r.pvpHitSeq = hitSeq
  }
  r.pvpPredAt = world.worldTime
  r.pvpPredUntil = world.worldTime + 0.5
  r.pvpHitstunTimer = Math.max(0.12, hitstunSec)
  r.hurtBlinkTimer = CONFIG.PLAYER.HURT_BLINK_SEC
  r.actionState = 'hurt'
  r.actionTime = 0
  r.vx = vx
  r.pvpJuggle = juggleActive
  r.pvpJuggleHits = juggleHits
  if (applyVy) {
    r.vy = vy
    r.grounded = false
  }
  r.simX = r.x
  r.simY = r.y
  r.visErrX = 0
  r.visErrY = 0
  r.targetX = r.x
  r.targetY = r.y
  const stNow = r.clockSynced ? world.worldTime + r.clockOffset : world.worldTime
  resetRemoteSnapshots(r)
  pushRemoteSnapshot(r, stNow, r.x, r.y, r.vx, r.vy, r.grounded)
}

/** 受击方回执判定为闪避 / 格挡 / 无敌时，撤销本地乐观受击并平滑贴回真实状态 */
export function rollbackRemoteOptimisticPvpHit(
  world: MapleWorld,
  r: RemotePlayerState,
  nx: number,
  ny: number,
  nvx: number,
  nvy: number,
  ngrounded: boolean,
  rawAct: string,
  nhp: number,
  ackPSeq = 0,
  hitSeq = 0
): void {
  if (ackPSeq > r.minAcceptPSeq) {
    r.minAcceptPSeq = ackPSeq
  }
  r.hp = Math.max(0, Math.min(r.maxHp, Math.round(nhp)))
  // 多段快连中若已有更新一段的预测在飞，不回滚新一段的预测状态
  if (hitSeq > 0 && r.pvpHitSeq > hitSeq) {
    r.lastSeenAt = world.worldTime
    syncRosterFromRemote(world.mp, r)
    return
  }

  const prevX = r.x
  const prevY = r.y
  r.pvpKbActive = false
  r.pvpPredAt = 0
  r.pvpPredUntil = 0
  r.pvpComboLeadSec = 0
  r.pvpAckAt = 0
  r.pvpHitstunTimer = 0
  r.pvpJuggle = false
  r.pvpJuggleHits = 0
  r.simX = nx
  r.simY = ny
  r.visErrX = Math.abs(prevX - nx) > 120 ? 0 : clamp(prevX - nx, -72, 72)
  r.visErrY = Math.abs(prevY - ny) > 120 ? 0 : clamp(prevY - ny, -72, 72)
  r.x = r.simX + r.visErrX
  r.y = r.simY + r.visErrY
  r.targetX = nx
  r.targetY = ny
  r.vx = nvx
  r.vy = nvy
  r.grounded = ngrounded
  if (rawAct !== '' && isActionStateId(rawAct, r.heroId)) {
    r.actionState = rawAct
    r.actionTime = 0
  }
  const stNow = r.clockSynced ? world.worldTime + r.clockOffset : world.worldTime
  r.renderTime = stNow
  resetRemoteSnapshots(r)
  pushRemoteSnapshot(r, stNow, nx, ny, nvx, nvy, ngrounded)
  r.lastSeenAt = world.worldTime
  syncRosterFromRemote(world.mp, r)
}

/**
 * 将 `pv_dmg` / `sm_dmg` 中的受击方权威物理快照对齐至远端角色：
 * - 用 `ackPSeq` 建立精确旧包屏障；
 * - 用 `hitSeq` 隔离快连旧回执；
 * - 按实测 RTT 前推权威抛物线/地面滑行锁定 `simX/simY`，起飞微差交由 `visErrX/visErrY` 在空中无感消化。
 */
export function applyRemotePvpHitImpulse(
  world: MapleWorld,
  r: RemotePlayerState,
  nx: number,
  ny: number,
  nvx: number,
  nvy: number,
  ngrounded: boolean,
  rawAct: string,
  njuggle: boolean,
  nhp: number,
  isLocalAttacker = false,
  protectTriggered = false,
  ackStunSec = 0.28,
  ackPSeq = 0,
  hitSeq = 0
): void {
  if (ackPSeq > r.minAcceptPSeq) {
    r.minAcceptPSeq = ackPSeq
  }

  const nextHp = Math.max(0, Math.min(r.maxHp, Math.round(nhp)))
  const predAt = r.pvpPredAt ?? 0
  const hadPred = isLocalAttacker && predAt > 0 && world.worldTime - predAt <= 0.55
  const predElapsed = hadPred ? clamp(world.worldTime - predAt, 0, 0.36) : 0
  if (!hadPred && !(isLocalAttacker && r.actionState === 'hurt') && nextHp < r.hp && !r.dead) {
    r.hurtBlinkTimer = CONFIG.PLAYER.HURT_BLINK_SEC
  }
  r.hp = nextHp
  if (nextHp <= 0) {
    r.dead = true
  }

  // 快速多段连击中收到前一段的迟到回执：仅同步血量与旧包屏障，不覆盖新一段的击飞轨迹和动作
  if (isLocalAttacker && hitSeq > 0 && r.pvpHitSeq > hitSeq) {
    r.lastSeenAt = world.worldTime
    syncRosterFromRemote(world.mp, r)
    return
  }

  r.pvpPredAt = 0
  r.pvpPredUntil = 0

  const prevX = r.x
  const prevY = r.y

  if (protectTriggered) {
    r.pvpKbActive = false
    r.pvpComboLeadSec = 0
    r.pvpHitstunTimer = 0
    r.pvpJuggle = false
    r.pvpJuggleHits = 0
    r.vx = nvx
    r.vy = nvy
    r.grounded = ngrounded
    if (rawAct !== '' && isActionStateId(rawAct, r.heroId)) {
      r.actionState = rawAct
      r.actionTime = 0
    }
    r.simX = nx
    r.simY = ny
    r.visErrX = Math.abs(prevX - nx) > 140 ? 0 : clamp(prevX - nx, -80, 80)
    r.visErrY = Math.abs(prevY - ny) > 140 ? 0 : clamp(prevY - ny, -80, 80)
    r.x = r.simX + r.visErrX
    r.y = r.simY + r.visErrY
    r.targetX = nx
    r.targetY = ny
    const stNow = r.clockSynced ? world.worldTime + r.clockOffset : world.worldTime
    r.renderTime = stNow
    resetRemoteSnapshots(r)
    pushRemoteSnapshot(r, stNow, nx, ny, nvx, nvy, ngrounded)
    r.lastSeenAt = world.worldTime
    syncRosterFromRemote(world.mp, r)
    return
  }

  const leadSec = hadPred ? clamp(predElapsed * 0.5, 0.02, 0.14) : 0.04
  r.pvpComboLeadSec = leadSec
  r.pvpAckAt = world.worldTime
  const isHurtAct = rawAct === 'hurt' || rawAct === ''
  const arc = stepFighterKnockbackArc(
    world,
    r.w,
    r.h,
    nx,
    ny,
    nvx,
    nvy,
    ngrounded,
    isHurtAct,
    njuggle,
    Math.max(0.08, ackStunSec),
    leadSec
  )

  r.pvpKbActive = !arc.grounded || isHurtAct
  r.vx = arc.vx
  r.vy = arc.vy
  r.grounded = arc.grounded
  r.pvpJuggle = arc.juggle
  r.pvpHitstunTimer = arc.hitstun
  if (arc.grounded && arc.hitstun <= 0.01) {
    r.pvpJuggleHits = 0
  }

  if (hadPred && isHurtAct) {
    r.actionState = 'hurt'
    r.actionTime = Math.max(r.actionTime, leadSec)
  } else if (
    !hadPred &&
    rawAct !== '' &&
    isActionStateId(rawAct, r.heroId) &&
    !(isLocalAttacker && r.actionState === 'hurt' && rawAct === 'hurt')
  ) {
    r.actionState = rawAct
    r.actionTime = leadSec
  }

  r.simX = arc.x
  r.simY = arc.y
  if (Math.abs(prevX - arc.x) <= 180 && Math.abs(prevY - arc.y) <= 160) {
    r.visErrX = prevX - arc.x
    r.visErrY = arc.grounded && Math.abs(prevY - arc.y) <= 6 ? 0 : prevY - arc.y
  } else {
    r.visErrX = 0
    r.visErrY = 0
  }
  const xRange = getConfinedXRange(world.currentMap, r.simX + r.w * 0.5, r.w)
  r.x = clamp(r.simX + r.visErrX, xRange.minX, xRange.maxX)
  r.y = r.simY + r.visErrY
  r.targetX = arc.x
  r.targetY = arc.y

  const stNow = r.clockSynced ? world.worldTime + r.clockOffset : world.worldTime
  r.renderTime = stNow - getActiveInterpDelay(world)
  resetRemoteSnapshots(r)
  pushRemoteSnapshot(r, stNow, arc.x, arc.y, arc.vx, arc.vy, arc.grounded)
  r.lastSeenAt = world.worldTime
  syncRosterFromRemote(world.mp, r)
}

export function handleRemotePlayerPacket(
  ctx: WorldContext,
  remote: RemotePlayerState,
  kind: 'hello' | 'p' | 'map',
  data: string
): void {
  const { world } = ctx
  const mp = world.mp

  if (kind === 'map') {
    const parts = splitParts(data, ',')
    const newMapId = parts[0] ?? ''
    if (newMapId === '') return
    remote.mapId = newMapId
    remote.x = toNum(parts[1], remote.x)
    remote.y = toNum(parts[2], remote.y)
    remote.simX = remote.x
    remote.simY = remote.y
    remote.visErrX = 0
    remote.visErrY = 0
    remote.pvpKbActive = false
    remote.pvpComboLeadSec = 0
    remote.pvpHitstunTimer = 0
    remote.instanceId = Math.max(0, Math.round(toNum(parts[3], remote.instanceId)))
    remote.endlessFloor = Math.max(1, Math.round(toNum(parts[4], remote.endlessFloor)))
    remote.targetX = remote.x
    remote.targetY = remote.y
    resetRemoteSnapshots(remote)
    remote.vx = 0
    remote.vy = 0
    remote.actionState = 'idle'
    remote.lastSeenAt = world.worldTime
    syncRosterFromRemote(mp, remote)
    if (isSameInstancePeer(world, remote) && isMapHost(world)) {
      mp.monsterSyncAccum = 0
    }
    return
  }

  const p = splitParts(data, ',')
  const pSeq = Math.round(toNum(p[22], 0))
  if (kind === 'p' && pSeq > 0 && pSeq <= remote.lastPSeq) {
    return
  }
  if (pSeq > remote.lastPSeq) {
    remote.lastPSeq = pSeq
  }

  const rawHero = decodeHeroWire(p[0])
  const heroId = isHeroId(rawHero) ? rawHero : DEFAULT_HERO_ID
  const proto = getHeroProto(heroId)
  const lv = Math.max(1, Math.round(toNum(p[1], 1)))
  const nextMapId = decodeMapWire(p[2])
  const nextHp = Math.max(0, Math.round(toNum(p[3], proto.baseHp)))
  const nextMaxHp = Math.max(1, Math.round(toNum(p[4], proto.baseHp)))
  const nextDead = toNum(p[5], 0) > 0
  const nx = toNum(p[6], remote.x)
  const ny = toNum(p[7], remote.y)
  const nvx = toNum(p[8], 0)
  const nvy = toNum(p[9], 0)
  const nfacing: 1 | -1 = toNum(p[10], 1) >= 0 ? 1 : -1
  const ngrounded = toNum(p[11], 1) > 0
  const rawAct = decodeActionWire(p[12])
  const nact: ActionStateId =
    rawAct !== undefined && isActionStateId(rawAct, heroId) ? rawAct : 'idle'
  const nactTime = toNum(p[13], 0) / 100
  const nweaponLv = Math.max(0, Math.round(toNum(p[14], remote.weaponLv)))
  const rawWpnId = p[15]
  const wpnProto = rawWpnId !== undefined ? getWeaponProto(rawWpnId) : undefined
  const nequippedWpnId =
    wpnProto !== undefined && wpnProto.heroId === heroId
      ? wpnProto.id
      : getDefaultWeaponForHero(heroId).id
  const ninstanceId = Math.max(0, Math.round(toNum(p[16], remote.instanceId)))
  const nendlessFloor = Math.max(1, Math.round(toNum(p[17], remote.endlessFloor)))
  const nbusy = toNum(p[18], 0) > 0
  const ntitleCode = Math.max(0, Math.round(toNum(p[19], remote.equippedTitleCode)))
  const rawPvpTag = Math.round(toNum(p[20], 0))
  const npvpTag: 0 | 1 | 2 | 3 | 4 =
    rawPvpTag === 1 || rawPvpTag === 2 || rawPvpTag === 3 || rawPvpTag === 4 ? rawPvpTag : 0
  const njuggle = toNum(p[21], 0) > 0
  const hasSenderClock = p[23] !== undefined && p[23] !== ''
  const stSec = hasSenderClock ? toNum(p[23], 0) / 1000 : world.worldTime

  const mapChanged =
    remote.mapId !== nextMapId ||
    remote.instanceId !== ninstanceId ||
    remote.endlessFloor !== nendlessFloor
  const firstHello = remote.mapId === ''
  const inPvpFighting = isPvpOrSmashFighting(world, nextMapId)

  syncRemoteClock(world, remote, stSec, firstHello || mapChanged || kind === 'hello')

  remote.heroId = heroId
  remote.w = proto.w
  remote.h = proto.h
  remote.level = lv
  remote.mapId = nextMapId
  remote.instanceId = ninstanceId
  remote.endlessFloor = nendlessFloor
  remote.busy = nbusy
  if (
    nextHp < remote.hp &&
    !nextDead &&
    world.worldTime >= (remote.pvpPredUntil ?? 0) &&
    world.worldTime - (remote.pvpAckAt ?? -10) >= 0.25
  ) {
    remote.hurtBlinkTimer = CONFIG.PLAYER.HURT_BLINK_SEC
  }
  remote.hp = nextHp
  remote.maxHp = nextMaxHp
  remote.dead = nextDead
  remote.lastSeenAt = world.worldTime

  const isEscapeOrSuper = isFighterEscapeOrSuperState(nact, npvpTag)

  // 1) 序号级旧包屏障：任何早于最近一次受击裁决（ackPSeq）发出的 `p` 包，物理与动作一律丢弃
  if (
    inPvpFighting &&
    !mapChanged &&
    !firstHello &&
    !nextDead &&
    pSeq > 0 &&
    pSeq < remote.minAcceptPSeq &&
    !isEscapeOrSuper
  ) {
    remote.facing = nfacing
    remote.weaponLv = nweaponLv
    remote.equippedWeaponId = nequippedWpnId
    remote.equippedTitleCode = ntitleCode
    remote.pvpStatusTag = npvpTag
    syncRosterFromRemote(mp, remote)
    return
  }

  // 2) 本地乐观预测等待回执期间：除非对手触发无敌/闪避/霸体脱困，否则屏蔽在途旧包
  if (
    inPvpFighting &&
    !mapChanged &&
    !firstHello &&
    !nextDead &&
    world.worldTime < (remote.pvpPredUntil ?? 0)
  ) {
    if (isEscapeOrSuper) {
      remote.pvpPredAt = 0
      remote.pvpPredUntil = 0
      remote.pvpKbActive = false
      remote.pvpComboLeadSec = 0
      remote.pvpHitstunTimer = 0
      remote.pvpJuggle = false
      remote.pvpJuggleHits = 0
    } else {
      remote.facing = nfacing
      remote.weaponLv = nweaponLv
      remote.equippedWeaponId = nequippedWpnId
      remote.equippedTitleCode = ntitleCode
      remote.pvpStatusTag = npvpTag
      syncRosterFromRemote(mp, remote)
      return
    }
  }

  remote.facing = nfacing
  remote.weaponLv = nweaponLv
  remote.equippedWeaponId = nequippedWpnId
  remote.equippedTitleCode = ntitleCode
  remote.pvpStatusTag = npvpTag
  remote.targetX = nx
  remote.targetY = ny

  const prevVisX = remote.x
  const prevVisY = remote.y

  // 3) 切图 / 初次握手 / 复活或开局大跨度传送：立即硬对齐
  if (mapChanged || firstHello || Math.abs(nx - prevVisX) > 260 || Math.abs(ny - prevVisY) > 220) {
    remote.pvpKbActive = false
    remote.pvpComboLeadSec = 0
    remote.pvpHitstunTimer = 0
    remote.pvpJuggle = false
    remote.pvpJuggleHits = 0
    remote.simX = nx
    remote.simY = ny
    remote.visErrX = 0
    remote.visErrY = 0
    remote.x = nx
    remote.y = ny
    remote.vx = nvx
    remote.vy = nvy
    remote.grounded = ngrounded
    remote.actionState = nact
    remote.actionTime = nactTime
    remote.renderTime = stSec - getActiveInterpDelay(world)
    resetRemoteSnapshots(remote)
    pushRemoteSnapshot(remote, stSec, nx, ny, nvx, nvy, ngrounded)
    syncRosterFromRemote(mp, remote)
    if (kind === 'hello') {
      mpBroadcastPlayerState(ctx, 'p')
    }
    if ((kind === 'hello' || mapChanged) && isSameInstancePeer(world, remote) && isMapHost(world)) {
      mp.monsterSyncAccum = 0
    }
    return
  }

  // 4) PVP / 大乱斗受击物理接管模式（包含本地攻击预测确认与第三方旁观受击）
  if (inPvpFighting && !nextDead) {
    if (!remote.pvpKbActive && nact === 'hurt' && (!ngrounded || Math.abs(nvx) > 12)) {
      remote.pvpKbActive = true
      remote.pvpComboLeadSec = 0.035
      remote.pvpHitstunTimer = 0.32
    }

    if (remote.pvpKbActive) {
      if (nact === 'hurt') {
        const lead = remote.pvpComboLeadSec ?? 0
        const estStunAtSnap = Math.max(remote.pvpHitstunTimer + lead, 0.08)
        const arc = stepFighterKnockbackArc(
          world,
          remote.w,
          remote.h,
          nx,
          ny,
          nvx,
          nvy,
          ngrounded,
          true,
          njuggle,
          estStunAtSnap,
          lead
        )
        remote.simX = arc.x
        remote.simY = arc.y
        remote.vx = arc.vx
        remote.vy = arc.vy
        remote.grounded = arc.grounded
        remote.pvpJuggle = arc.juggle
        remote.pvpHitstunTimer = arc.hitstun
        remote.visErrX = clamp(prevVisX - remote.simX, -140, 140)
        remote.visErrY =
          arc.grounded && Math.abs(prevVisY - remote.simY) <= 6
            ? 0
            : clamp(prevVisY - remote.simY, -120, 120)
        remote.actionTime =
          remote.actionState === 'hurt' ? Math.max(remote.actionTime, nactTime + lead) : nactTime
        remote.actionState = 'hurt'
        resetRemoteSnapshots(remote)
        pushRemoteSnapshot(remote, stSec, nx, ny, nvx, nvy, ngrounded)
        syncRosterFromRemote(mp, remote)
        return
      }

      // 受击硬直结束或主动脱困：平滑交回发送方时钟插值器，残差吸收进 visErr 杜绝跳变
      remote.pvpKbActive = false
      remote.pvpComboLeadSec = 0
      remote.pvpHitstunTimer = 0
      remote.pvpJuggle = false
      remote.pvpJuggleHits = 0
      resetRemoteSnapshots(remote)
      pushRemoteSnapshot(remote, stSec, nx, ny, nvx, nvy, ngrounded)
      remote.renderTime =
        ngrounded && Math.abs(nvx) <= 4
          ? stSec
          : world.worldTime + remote.clockOffset - getActiveInterpDelay(world)
      const goal = sampleRemoteInterpGoal(world, remote, remote.renderTime)
      remote.simX = goal.x
      remote.simY = goal.y
      remote.visErrX = clamp(prevVisX - remote.simX, -140, 140)
      remote.visErrY =
        ngrounded && Math.abs(prevVisY - remote.simY) <= 6
          ? 0
          : clamp(prevVisY - remote.simY, -120, 120)
      remote.vx = nvx
      remote.vy = nvy
      remote.grounded = ngrounded
      remote.actionState = nact
      remote.actionTime = nactTime
      syncRosterFromRemote(mp, remote)
      return
    }
  } else if (remote.pvpKbActive) {
    remote.pvpKbActive = false
    remote.pvpComboLeadSec = 0
    remote.pvpHitstunTimer = 0
    remote.pvpJuggle = false
    remote.pvpJuggleHits = 0
  }

  // 5) 常态移动插值模式：若刚经历长静默心跳后突然起步，补一个静止锚点防止从 0.5s 前慢速滑出
  const snapCount = remote.snapT.length
  if (snapCount > 0) {
    const lastT = remote.snapT[snapCount - 1]
    const lastX = remote.snapX[snapCount - 1]
    const lastY = remote.snapY[snapCount - 1]
    const lastG = remote.snapGrounded[snapCount - 1]
    if (
      stSec - lastT > 0.16 &&
      Math.abs(remote.snapVx[snapCount - 1]) <= 4 &&
      (Math.abs(nx - lastX) > 2 || Math.abs(ny - lastY) > 2)
    ) {
      pushRemoteSnapshot(remote, stSec - 0.016, lastX, lastY, 0, 0, lastG)
    }
  }
  pushRemoteSnapshot(remote, stSec, nx, ny, nvx, nvy, ngrounded)

  const goal = sampleRemoteInterpGoal(world, remote, remote.renderTime)
  remote.simX = goal.x
  remote.simY = goal.y
  remote.visErrX = clamp(prevVisX - remote.simX, -120, 120)
  remote.visErrY = clamp(prevVisY - remote.simY, -120, 120)
  remote.vx = nvx
  remote.vy = nvy
  remote.grounded = ngrounded
  // 同一非循环动作不因时序滞后而重播起手帧（尤其受击动作绝不倒流重播）
  if (
    nact === remote.actionState &&
    nact !== 'idle' &&
    nact !== 'run' &&
    nactTime < remote.actionTime &&
    (nact === 'hurt' || remote.actionTime - nactTime < 0.16)
  ) {
    // 保持当前本地平滑累加的动作进度
  } else {
    remote.actionTime = nactTime
  }
  remote.actionState = nact
  remote.pvpJuggle = njuggle

  syncRosterFromRemote(mp, remote)
  if (kind === 'hello') {
    mpBroadcastPlayerState(ctx, 'p')
  }
  if ((kind === 'hello' || mapChanged) && isSameInstancePeer(world, remote) && isMapHost(world)) {
    mp.monsterSyncAccum = 0
  }
}

export function updateRemotePlayers(world: MapleWorld, dt: number): void {
  const mapId = world.currentMap.id
  const inPvpFighting = isPvpOrSmashFighting(world, mapId)
  const interpDelay = getActiveInterpDelay(world)
  const remotes = world.mp.remotes

  for (let i = 0; i < remotes.length; i++) {
    const r = remotes[i]
    if (r.hurtBlinkTimer > 0) {
      r.hurtBlinkTimer = Math.max(0, r.hurtBlinkTimer - dt)
    }
    if (r.mapId !== mapId) continue

    r.actionTime += dt

    if (inPvpFighting && !r.dead && r.pvpKbActive) {
      if (
        shouldHoldFighterHurtPose(
          mapId,
          mapId === PVP_ARENA_MAP_ID,
          r.actionState,
          r.grounded,
          r.pvpHitstunTimer,
          r.pvpJuggle === true
        )
      ) {
        const hurtDur = getMoveDef('hurt', r.heroId).duration
        r.actionTime = Math.min(r.actionTime, hurtDur * FIGHTER_HURT_HOLD_RATIO)
      }

      const arc = stepFighterKnockbackArc(
        world,
        r.w,
        r.h,
        r.simX,
        r.simY,
        r.vx,
        r.vy,
        r.grounded,
        r.actionState === 'hurt',
        r.pvpJuggle === true,
        r.pvpHitstunTimer,
        dt
      )
      r.simX = arc.x
      r.simY = arc.y
      r.vx = arc.vx
      r.vy = arc.vy
      r.grounded = arc.grounded
      r.pvpJuggle = arc.juggle
      r.pvpHitstunTimer = arc.hitstun
      r.targetX = arc.x
      r.targetY = arc.y

      commitRemoteVisualPosition(world, r, dt)
      continue
    }

    if (r.clockSynced) {
      const desiredRenderT = world.worldTime + r.clockOffset - interpDelay
      const drift = desiredRenderT - r.renderTime
      if (Math.abs(drift) > 0.28) {
        const prevX = r.x
        const prevY = r.y
        r.renderTime = desiredRenderT
        const snapped = sampleRemoteInterpGoal(world, r, r.renderTime)
        r.simX = snapped.x
        r.simY = snapped.y
        r.visErrX = clamp(prevX - r.simX, -120, 120)
        r.visErrY = clamp(prevY - r.simY, -120, 120)
      } else {
        // 柔性时间伸缩 PLL（0.90x ~ 1.10x）：回放游标严格单调递增，彻底根除欠载回跳
        const rate = clamp(1 + drift * 3.2, 0.9, 1.1)
        r.renderTime += dt * rate
      }
    } else {
      r.renderTime = world.worldTime - interpDelay
    }

    const goal = sampleRemoteInterpGoal(world, r, r.renderTime)
    r.simX = goal.x
    r.simY = goal.y
    commitRemoteVisualPosition(world, r, dt)
  }
}
