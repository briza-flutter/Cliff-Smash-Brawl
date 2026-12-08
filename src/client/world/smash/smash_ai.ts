/**
 * 悬崖击飞大乱斗（Cliff Smash Brawl）- 独立多 AI 决策与动作运行时
 *
 * 设计要点：
 * - 完全独立于 `pvp_ai.ts`，支持同屏 1~3 名不同职业 AI 互相混战 + 攻击玩家。
 * - 直接复用各职业 `HeroKit` 钩子与招式表，确保滑步回场、举盾抗飞、重力逆转全部按真实机制运行。
 * - 最高优先级为「悬崖回场本能」，避免 AI 无脑走出边界送命。
 */

import {
  getHeroKit,
  getHeroProto,
  getMoveDef,
  isHeroId,
  SP_CONFIG,
  STAMINA_CONFIG,
  type ActionInputKind,
  type ActionStateId,
  type HeroHookContext,
  type HeroId,
  type HitWindowDef,
  type MoveBalanceDef,
  type SpawnHeroFieldSpec,
  type SpawnHeroProjectileSpec
} from '../../characters/index'
import { CONFIG } from '../../config'
import type { PlatformDef } from '../../maps/types'
import {
  applyEnterComboWindows,
  defaultAttackTarget,
  defaultCanCancel,
  isCombatBusy
} from '../action_rules'
import {
  computeHitWindowRect,
  FIGHTER_HURT_HOLD_RATIO,
  getFighterHurtDrag,
  isFighterGroundHurtDone,
  shouldHoldFighterHurtPose
} from '../fighter_shared'
import { isSameInstancePeer } from '../mp_core'
import { PVP_MATCH } from '../pvp_rules'
import type {
  DebugHitboxRect,
  InputSnapshot,
  MapleWorld,
  PlayerState,
  WorldContext
} from '../types'
import { addFloatingText, clamp, findLandingPlatform } from '../utils'
import { getKothAiObjectivePoint, isBoxInsideKothZone } from './koth_logic'
import {
  applyNoelleAllyGuard,
  applySmashGaleSuction,
  trySmashAirRecoveryDodge
} from './smash_interactions'
import {
  computeSmashHitSpGain,
  KOTH_ARENA_MAP_ID,
  SMASH_ARENA_MAP_ID,
  SMASH_BLAST,
  SMASH_MAIN_ISLAND,
  SMASH_MATCH
} from './smash_rules'
import type { SmashFighterState, SmashState } from './smash_types'

const AI_BUFFER_TTL_SEC = 0.22

export type SmashMeleeHitCallback = (
  attacker: SmashFighterState,
  rect: DebugHitboxRect,
  hit: HitWindowDef,
  moveKey: string,
  sourceKind: string,
  mult: number
) => boolean

function createEmptyInput(): InputSnapshot {
  return {
    left: false,
    right: false,
    down: false,
    jumpPressed: false,
    attackPressed: false,
    skillPressed: false,
    skillHeld: false,
    ultPressed: false,
    dodgePressed: false,
    interactPressed: false
  }
}

function tagSpawnedSmashEntities(
  world: MapleWorld,
  ownerSlot: number,
  prevWaves: number,
  prevProjectiles: number,
  prevFields: number
): void {
  for (let i = prevWaves; i < world.waves.length; i++) {
    world.waves[i].smashOwnerSlot = ownerSlot
  }
  for (let i = prevProjectiles; i < world.heroProjectiles.length; i++) {
    world.heroProjectiles[i].smashOwnerSlot = ownerSlot
  }
  for (let i = prevFields; i < world.heroFields.length; i++) {
    world.heroFields[i].ownerSlot = ownerSlot
  }
}

function createSmashAiHookCtx(
  world: MapleWorld,
  fighter: SmashFighterState,
  ctx: WorldContext
): HeroHookContext {
  const actor = fighter.actor!
  return {
    world,
    player: actor,
    uiBlocking: false,
    enterAction(state: ActionStateId, input: InputSnapshot): void {
      enterSmashAiActionState(world, fighter, state, input, ctx)
    },
    canCancel(kind: ActionInputKind): boolean {
      return canSmashAiCancelInto(world, fighter, kind, ctx)
    },
    playSfx(key): void {
      world.playSfx(key)
    },
    floatText(text, kind, offsetY = -26): void {
      addFloatingText(world, actor.x + actor.w * 0.5, actor.y + offsetY, text, kind)
    },
    recalcStats(): void {},
    getPlaybackScale(state: ActionStateId): number {
      return getSmashActionPlaybackScale(state, actor.atkSpeed, actor.heroId)
    },
    isCombatBusy(): boolean {
      return (
        actor.actionState !== 'idle' && actor.actionState !== 'run' && actor.actionState !== 'jump'
      )
    },
    hasSameMapPeers(): boolean {
      return false
    },
    spawnHeroProjectile(spec: SpawnHeroProjectileSpec): void {
      world.heroProjectiles.push({
        ...spec,
        age: 0,
        hitTick: 0,
        hitUids: {},
        smashOwnerSlot: fighter.slot
      })
    },
    spawnHeroField(spec: SpawnHeroFieldSpec): void {
      world.heroFields.push({
        ...spec,
        age: 0,
        ownerSlot: fighter.slot,
        healAccum: 0
      })
    },
    applyGaleSuction(dt: number): void {
      applySmashGaleSuction(world, fighter.slot, actor, dt)
    }
  }
}

function canSmashAiCancelInto(
  world: MapleWorld,
  fighter: SmashFighterState,
  kind: ActionInputKind,
  ctx: WorldContext
): boolean {
  const actor = fighter.actor!
  const kit = getHeroKit(actor.heroId)
  const hookRes = kit.hooks.canCancel?.(createSmashAiHookCtx(world, fighter, ctx), kind)
  if (hookRes !== undefined) return hookRes
  return defaultCanCancel(actor, kit, kind)
}

function getSmashActionPlaybackScale(
  state: ActionStateId,
  atkSpeed: number,
  heroId?: string
): number {
  const mode = getMoveDef(state, heroId).playbackScale
  if (mode === 'fixed') return 1
  if (mode === 'half_atk_speed') return 1 + (atkSpeed - 1) * 0.5
  if (mode === 'atk_speed') return atkSpeed
  if (state === 'hurt' || state === 'dodge') return 1
  if (state === 'ult') return 1 + (atkSpeed - 1) * 0.5
  return atkSpeed
}

function getAiDodgeInvulnMult(fighter: SmashFighterState): number {
  const mults = PVP_MATCH.DODGE_DECAY_MULTS
  const idx = Math.min(Math.max(0, fighter.dodgeChainCount - 1), mults.length - 1)
  return mults[idx] ?? 0
}

function enterSmashAiActionState(
  world: MapleWorld,
  fighter: SmashFighterState,
  state: ActionStateId,
  input: InputSnapshot,
  ctx: WorldContext
): void {
  const actor = fighter.actor!
  const kit = getHeroKit(actor.heroId)
  const def = getMoveDef(state, actor.heroId)
  actor.actionState = state
  actor.actionTime = 0
  actor.firedHitMask = {}
  actor.bufferedInput = ''
  actor.bufferTimer = 0
  actor.hardStun = false
  if (state !== 'a3' && state !== 'm3') {
    actor.isAirSpike = false
  }
  if (state === 'dodge') {
    actor.dodgeHeavyTimer = SMASH_MATCH.DODGE_HEAVY_SEC
    actor.dodgeHeavySwing = false
  } else if (def.category === 'attack') {
    if ((actor.dodgeHeavyTimer ?? 0) > 0) {
      actor.dodgeHeavyTimer = 0
      actor.dodgeHeavySwing = true
    } else {
      actor.dodgeHeavySwing = false
    }
  } else {
    actor.dodgeHeavySwing = false
  }

  if (def.lockFacingOnEnter !== true) {
    if (input.left && !input.right) actor.facing = -1
    else if (input.right && !input.left) actor.facing = 1
  }

  applyEnterComboWindows(actor, state, def)

  if (state === 'dodge') {
    fighter.dodgeChainCount += 1
    fighter.dodgeChainResetTimer = PVP_MATCH.DODGE_CHAIN_RESET_SEC
    const mult = getAiDodgeInvulnMult(fighter)
    if (kit.behavior.dodge.initInvulnSec > 0 && mult > 0) {
      actor.invulnTimer = Math.max(actor.invulnTimer, kit.behavior.dodge.initInvulnSec * mult)
    }
    actor.dodgeCd = STAMINA_CONFIG.DODGE_CD_SEC
    actor.stamina = Math.max(0, actor.stamina - STAMINA_CONFIG.DODGE_COST)
    actor.staminaRegenDelay = STAMINA_CONFIG.REGEN_DELAY_SEC
    if (!actor.grounded) actor.vy = Math.min(actor.vy, 0) * 0.2
  } else if (state === 'ult' || state === 'burst_bow' || state === 'burst_melee') {
    actor.invulnTimer = Math.max(actor.invulnTimer, 0.25)
  }

  if (def.sfx !== undefined) world.playSfx(def.sfx)
  if (def.enterHopVy !== undefined && (def.enterHopGroundedOnly === false || actor.grounded)) {
    actor.vy = def.enterHopVy
    actor.grounded = false
  }

  const prevWaves = world.waves.length
  const prevPr = world.heroProjectiles.length
  const prevF = world.heroFields.length
  kit.hooks.onEnterAction?.(createSmashAiHookCtx(world, fighter, ctx), state, input)
  if (actor.heroId === 'noelle' && state === 'skill') {
    applyNoelleAllyGuard(world, fighter.slot, actor)
  }
  tagSpawnedSmashEntities(world, fighter.slot, prevWaves, prevPr, prevF)
}

function dispatchSmashAiInput(
  ctx: WorldContext,
  fighter: SmashFighterState,
  kind: ActionInputKind,
  input: InputSnapshot
): void {
  const { world } = ctx
  const actor = fighter.actor!
  if (actor.actionState === 'hurt') {
    if (kind === 'D') {
      trySmashAirRecoveryDodge(world, fighter, actor, input, () =>
        enterSmashAiActionState(world, fighter, 'dodge', input, ctx)
      )
    }
    return
  }
  if (actor.knockbackTimer > 0) {
    if (
      (kind === 'D' || kind === 'E') &&
      actor.knockbackTimer <= SMASH_MATCH.CLASH_CANCEL_WINDOW_SEC
    ) {
      actor.knockbackTimer = 0
      actor.guardHitTimer = 0
    } else {
      if ((kind === 'D' || kind === 'E') && actor.bufferedInput === '') {
        actor.bufferedInput = kind
        actor.bufferTimer = AI_BUFFER_TTL_SEC
      }
      return
    }
  }
  if (
    actor.actionState === 'ult' ||
    actor.actionState === 'burst_bow' ||
    actor.actionState === 'burst_melee'
  )
    return

  const safeHid: HeroId = isHeroId(actor.heroId) ? actor.heroId : 'tartaglia'
  const kit = getHeroKit(safeHid)
  const hookCtx = createSmashAiHookCtx(world, fighter, ctx)

  if (kind === 'Q') {
    const prevWaves = world.waves.length
    const prevPr = world.heroProjectiles.length
    const prevF = world.heroFields.length
    if (kit.hooks.onTryInput?.(hookCtx, 'Q', input) === true) {
      tagSpawnedSmashEntities(world, fighter.slot, prevWaves, prevPr, prevF)
      return
    }
    if (actor.sp < SP_CONFIG.ULT_COST) return
    actor.sp = Math.max(0, actor.sp - SP_CONFIG.ULT_COST)
    actor.vy = 0
    actor.trailSamples.length = 0
    enterSmashAiActionState(world, fighter, 'ult', input, ctx)
    return
  }

  if (kind === 'D') {
    if (actor.dodgeCd > 0 || actor.stamina < STAMINA_CONFIG.DODGE_COST) return
    if (canSmashAiCancelInto(world, fighter, 'D', ctx)) {
      enterSmashAiActionState(world, fighter, 'dodge', input, ctx)
    } else {
      actor.bufferedInput = 'D'
      actor.bufferTimer = AI_BUFFER_TTL_SEC
    }
    return
  }

  if (kind === 'E') {
    if (canSmashAiCancelInto(world, fighter, 'E', ctx)) {
      const prevWaves = world.waves.length
      const prevPr = world.heroProjectiles.length
      const prevF = world.heroFields.length
      kit.hooks.onTryInput?.(hookCtx, 'E', input)
      tagSpawnedSmashEntities(world, fighter.slot, prevWaves, prevPr, prevF)
    } else {
      actor.bufferedInput = 'E'
      actor.bufferTimer = AI_BUFFER_TTL_SEC
    }
    return
  }

  if (!canSmashAiCancelInto(world, fighter, kind, ctx)) {
    if (kit.hooks.shouldSuppressBuffer?.(hookCtx, kind) === true) return
    if (actor.bufferedInput === '') {
      actor.bufferedInput = kind
      actor.bufferTimer = AI_BUFFER_TTL_SEC
    }
    return
  }

  if (kind === 'A' && !actor.grounded && input.down) {
    actor.isAirSpike = true
    actor.vy = Math.max(actor.vy, 220)
    if (actor.heroId === 'tartaglia') {
      const rt = actor.heroRuntime as { stance?: 'bow' | 'melee' }
      if (rt.stance === 'bow') rt.stance = 'melee'
      enterSmashAiActionState(world, fighter, 'm3', input, ctx)
    } else {
      enterSmashAiActionState(world, fighter, 'a3', input, ctx)
    }
    return
  }

  const prevWaves = world.waves.length
  const prevPr = world.heroProjectiles.length
  const prevF = world.heroFields.length
  if (kit.hooks.onDispatchAction?.(hookCtx, kind, input) === true) {
    tagSpawnedSmashEntities(world, fighter.slot, prevWaves, prevPr, prevF)
    return
  }
  enterSmashAiActionState(world, fighter, defaultAttackTarget(actor), input, ctx)
}

function applyMotionVelocity(
  actor: PlayerState,
  moveDef: MoveBalanceDef,
  moveDir: number,
  u: number
): boolean {
  const motion = moveDef.motion
  if (motion === undefined) return false
  if ((motion.groundedOnly !== true || actor.grounded) && u >= motion.startU && u <= motion.endU) {
    if (motion.counterInputFactor !== undefined && moveDir === -actor.facing) {
      actor.vx = moveDir * actor.moveSpeed * motion.counterInputFactor
      return true
    }
    const scale =
      motion.scaleWithAtkSpeed === true
        ? getSmashActionPlaybackScale(actor.actionState, actor.atkSpeed, actor.heroId)
        : 1
    actor.vx = actor.facing * motion.speed * scale
    return true
  }
  if (motion.fallbackToMoveControl === true && moveDef.moveControl !== undefined) {
    const factor = actor.grounded
      ? moveDef.moveControl.groundedFactor
      : moveDef.moveControl.airFactor
    actor.vx = moveDir * actor.moveSpeed * factor
    return true
  }
  actor.vx = 0
  return true
}

function sampleTrail(actor: PlayerState, duration: number, dt: number): void {
  actor.trailAccum += dt
  if (actor.trailAccum < 0.032) return
  actor.trailAccum = 0
  actor.trailSamples.push({
    footX: actor.x + actor.w * 0.5,
    footY: actor.y + actor.h,
    facing: actor.facing,
    state: actor.actionState,
    actionTime: actor.actionTime,
    duration
  })
  if (actor.trailSamples.length > 6) {
    actor.trailSamples.shift()
  }
}

interface SmashTargetActorView {
  readonly x: number
  readonly y: number
  readonly w: number
  readonly h: number
  readonly grounded: boolean
  readonly facing: 1 | -1
  readonly actionState: ActionStateId
}

function getFighterView(world: MapleWorld, f: SmashFighterState): SmashTargetActorView | undefined {
  if (f.isPlayer) return world.player
  if (f.isRemote && f.pid !== undefined) {
    const remotes = world.mp.remotes
    for (let i = 0; i < remotes.length; i++) {
      const r = remotes[i]
      if (r.pid === f.pid && isSameInstancePeer(world, r)) {
        return r
      }
    }
    return undefined
  }
  return f.actor
}

/** 选出当前 AI 最优打击目标（偏爱高击飞值 + 靠近悬崖边 + 距离适中者） */
function pickSmashTarget(
  world: MapleWorld,
  smash: SmashState,
  self: SmashFighterState
):
  | {
      readonly slot: number
      readonly cx: number
      readonly footY: number
      readonly knockPct: number
      readonly grounded: boolean
      readonly hasNoelleShield: boolean
    }
  | undefined {
  const selfActor = self.actor!
  const scx = selfActor.x + selfActor.w * 0.5
  let bestScore = -1e9
  let bestTarget:
    | {
        readonly slot: number
        readonly cx: number
        readonly footY: number
        readonly knockPct: number
        readonly grounded: boolean
        readonly hasNoelleShield: boolean
      }
    | undefined

  for (let i = 0; i < smash.fighters.length; i++) {
    const f = smash.fighters[i]
    if (f.slot === self.slot || !f.alive) continue
    if (smash.matchType === 'team' && self.team !== 'ffa' && f.team === self.team) continue
    const fa = getFighterView(world, f)
    if (fa === undefined) continue
    const cx = fa.x + fa.w * 0.5
    const footY = fa.y + fa.h
    if (smash.arenaMode === 'smash') {
      if (!fa.grounded && (cx < SMASH_MAIN_ISLAND.X0 - 460 || cx > SMASH_MAIN_ISLAND.X1 + 460)) {
        continue
      }
    }
    const dist = Math.abs(cx - scx) + Math.abs(footY - (selfActor.y + selfActor.h)) * 0.7
    let bonus = 0
    if (f.suctionHoldTimer > 0 && f.suctionOwnerSlot !== self.slot) bonus += 125
    if (selfActor.heroId === 'diluc' && f.elemAura === 'hydro') bonus += 95
    else if (selfActor.heroId === 'tartaglia' && f.elemAura === 'pyro') bonus += 85
    else if ((selfActor.heroId === 'jean' || selfActor.heroId === 'noelle') && f.elemAura !== '') {
      bonus += 60
    }
    const fActor = f.isPlayer ? world.player : f.actor
    const hasNoelleShield =
      fActor !== undefined &&
      fActor.heroId === 'noelle' &&
      ((fActor.heroRuntime as { readonly shieldTimer?: number } | undefined)?.shieldTimer ?? 0) >
        0
    let score: number
    if (smash.arenaMode === 'koth') {
      const hpRatio = fActor !== undefined && fActor.maxHp > 0 ? fActor.hp / fActor.maxHp : 1
      const inZone =
        world.currentMap.id === KOTH_ARENA_MAP_ID &&
        isBoxInsideKothZone(fa, getKothAiObjectivePoint(smash, self).activeZone)
      score =
        (1 - hpRatio) * 140 +
        (inZone ? 95 : 0) +
        bonus -
        dist * 0.22 +
        (f.slot === self.targetSlot ? 24 : 0)
    } else {
      const edgeDist = Math.min(
        Math.abs(cx - SMASH_MAIN_ISLAND.X0),
        Math.abs(SMASH_MAIN_ISLAND.X1 - cx)
      )
      const edgeBonus = edgeDist < 180 ? (180 - edgeDist) * 0.45 : 0
      const leadBonus = f.slot === smash.leadSlot ? 55 : 0
      score =
        f.knockPct * 1.25 +
        edgeBonus +
        leadBonus +
        bonus -
        dist * 0.22 +
        (f.slot === self.targetSlot ? 24 : 0)
    }
    if (score > bestScore) {
      bestScore = score
      bestTarget = {
        slot: f.slot,
        cx,
        footY,
        knockPct: f.knockPct,
        grounded: fa.grounded,
        hasNoelleShield
      }
    }
  }
  return bestTarget
}

/** 检测 AI 是否处于悬崖外或即将跌落深渊，如果是则返回强迫回场的输入 */
function computeCliffRecoveryInput(
  world: MapleWorld,
  fighter: SmashFighterState,
  difficulty: 'entry' | 'master',
  input: InputSnapshot
): boolean {
  const actor = fighter.actor!
  const acx = actor.x + actor.w * 0.5
  const aFoot = actor.y + actor.h
  const dirToCenter = acx < SMASH_MAIN_ISLAND.CENTER_X ? 1 : -1

  // 判断脚下下方是否有任何平台可落脚
  let hasPlatBelow = false
  const plats = world.currentMap.platforms
  for (let i = 0; i < plats.length; i++) {
    const pl = plats[i]
    if (acx >= pl.x - 10 && acx <= pl.x + pl.w + 10 && pl.y >= aFoot - 8) {
      hasPlatBelow = true
      break
    }
  }

  const offMainX = acx < SMASH_MAIN_ISLAND.X0 + 14 || acx > SMASH_MAIN_ISLAND.X1 - 14
  const lowAndOff =
    !actor.grounded && (!hasPlatBelow || (offMainX && aFoot > SMASH_MAIN_ISLAND.Y - 10))
  const nearBlast =
    acx < SMASH_BLAST.LEFT + 170 ||
    acx > SMASH_BLAST.RIGHT - 170 ||
    aFoot > SMASH_BLAST.BOTTOM - 175

  if (!lowAndOff && !nearBlast) return false

  // 强制朝主岛中心移动
  if (dirToCenter > 0) input.right = true
  else input.left = true

  // 正在下落或位置低于主岛高度时立即跳回
  if (actor.jumpsLeft > 0 && (actor.vy > 40 || aFoot > SMASH_MAIN_ISLAND.Y - 30)) {
    if (fighter.jumpCdTimer <= 0) {
      input.jumpPressed = true
      fighter.jumpCdTimer = 0.2
    }
  }

  // 距离主岛仍较远且体力允许时交闪避位移回场
  if (
    !actor.grounded &&
    offMainX &&
    (difficulty === 'master' || aFoot > SMASH_MAIN_ISLAND.Y + 28) &&
    actor.dodgeCd <= 0 &&
    actor.stamina >= STAMINA_CONFIG.DODGE_COST &&
    fighter.jumpCdTimer <= 0.1
  ) {
    input.dodgePressed = true
  }

  return true
}

function findStandingPlatformIdx(
  platforms: readonly PlatformDef[],
  acx: number,
  aFoot: number
): number {
  for (let i = 0; i < platforms.length; i++) {
    const pl = platforms[i]
    if (Math.abs(pl.y - aFoot) <= 8 && acx > pl.x - 22 && acx < pl.x + pl.w + 22) {
      return i
    }
  }
  return -1
}

function getPlatEdgeGap(a: PlatformDef, b: PlatformDef): number {
  return Math.max(0, b.x - (a.x + a.w), a.x - (b.x + b.w))
}

function findGoalPlatformIdx(
  platforms: readonly PlatformDef[],
  targetX: number,
  targetFootY: number
): number {
  let bestExact = -1
  let bestExactDy = 1e9
  for (let i = 0; i < platforms.length; i++) {
    const pl = platforms[i]
    const dy = Math.abs(pl.y - targetFootY)
    if (dy <= 18 && targetX >= pl.x - 24 && targetX <= pl.x + pl.w + 24 && dy < bestExactDy) {
      bestExactDy = dy
      bestExact = i
    }
  }
  if (bestExact >= 0) return bestExact
  let bestIdx = 0
  let bestScore = 1e9
  for (let i = 0; i < platforms.length; i++) {
    const pl = platforms[i]
    const hDist = Math.max(0, pl.x - targetX, targetX - (pl.x + pl.w))
    const sc = Math.abs(pl.y - targetFootY) * 2.0 + hDist
    if (sc < bestScore) {
      bestScore = sc
      bestIdx = i
    }
  }
  return bestIdx
}

function computePlatEdgeCost(
  u: PlatformDef,
  v: PlatformDef,
  entryX: number,
  world: MapleWorld,
  allowSprings: boolean
): { readonly cost: number; readonly springX: number; readonly landX: number } | undefined {
  const rise = u.y - v.y
  const hGap = getPlatEdgeGap(u, v)
  let bestCost = 1e9
  let bestSpringX = -1
  let bestLandX = v.x + v.w * 0.5

  if (allowSprings && rise > 0 && rise <= 285) {
    const springs = world.smash.springs
    for (let si = 0; si < springs.length; si++) {
      const sp = springs[si]
      if (sp.cdTimer > 0 || Math.abs(sp.y - u.y) > 12 || sp.x < u.x || sp.x > u.x + u.w) continue
      const spHGap = Math.max(0, v.x - sp.x, sp.x - (v.x + v.w))
      if (spHGap <= 210) {
        const c = Math.abs(sp.x - entryX) + 80 + spHGap * 0.5
        if (c < bestCost) {
          bestCost = c
          bestSpringX = sp.x
          bestLandX = clamp(sp.x, v.x + 24, v.x + v.w - 24)
        }
      }
    }
  }

  if (rise > 0) {
    if (rise <= 166 && ((rise <= 145 && hGap <= 160) || hGap <= 45)) {
      const takeoffX =
        hGap === 0
          ? clamp(entryX, Math.max(u.x + 24, v.x + 24), Math.min(u.x + u.w - 24, v.x + v.w - 24))
          : u.x + u.w <= v.x
            ? u.x + u.w - 24
            : u.x + 24
      const c = Math.abs(takeoffX - entryX) + hGap + 180
      if (c < bestCost) {
        bestCost = c
        bestSpringX = -1
        bestLandX = hGap === 0 ? takeoffX : u.x + u.w <= v.x ? v.x + 24 : v.x + v.w - 24
      }
    }
  } else if (rise === 0) {
    if (hGap <= 160) {
      const takeoffX = u.x + u.w <= v.x ? u.x + u.w - 24 : u.x + 24
      const c = Math.abs(takeoffX - entryX) + hGap + 160
      if (c < bestCost) {
        bestCost = c
        bestSpringX = -1
        bestLandX = u.x + u.w <= v.x ? v.x + 24 : v.x + v.w - 24
      }
    }
  } else {
    const overlap = Math.min(u.x + u.w, v.x + v.w) - Math.max(u.x, v.x)
    if ((u.oneWay && overlap > 30) || hGap <= 180) {
      const dropX =
        overlap > 30
          ? clamp(entryX, Math.max(u.x, v.x) + 24, Math.min(u.x + u.w, v.x + v.w) - 24)
          : u.x + u.w <= v.x
            ? u.x + u.w - 20
            : u.x + 20
      const c = Math.abs(dropX - entryX) + hGap + 140
      if (c < bestCost) {
        bestCost = c
        bestSpringX = -1
        bestLandX = overlap > 30 ? dropX : u.x + u.w <= v.x ? v.x + 24 : v.x + v.w - 24
      }
    }
  }

  return bestCost < 1e8 ? { cost: bestCost, springX: bestSpringX, landX: bestLandX } : undefined
}

function findNextPlatformStep(
  world: MapleWorld,
  startIdx: number,
  acx: number,
  goalIdx: number
): { readonly nextIdx: number; readonly springX: number; readonly totalCost: number } | undefined {
  const platforms = world.currentMap.platforms
  const n = platforms.length
  const dist: number[] = []
  const landAt: number[] = []
  const used: boolean[] = []
  const firstNext: number[] = []
  const firstSpring: number[] = []
  for (let i = 0; i < n; i++) {
    dist.push(i === startIdx ? 0 : 1e9)
    landAt.push(acx)
    used.push(false)
    firstNext.push(-1)
    firstSpring.push(-1)
  }

  for (let step = 0; step < n; step++) {
    let u = -1
    let uDist = 1e9
    for (let i = 0; i < n; i++) {
      if (!used[i] && dist[i] < uDist) {
        uDist = dist[i]
        u = i
      }
    }
    if (u < 0 || u === goalIdx) break
    used[u] = true

    const uPlat = platforms[u]
    const entryX = landAt[u]
    for (let v = 0; v < n; v++) {
      if (v === u || used[v]) continue
      const edge = computePlatEdgeCost(uPlat, platforms[v], entryX, world, u === startIdx)
      if (edge === undefined) continue
      const nd = uDist + edge.cost
      if (nd < dist[v]) {
        dist[v] = nd
        landAt[v] = edge.landX
        firstNext[v] = u === startIdx ? v : firstNext[u]
        firstSpring[v] = u === startIdx ? edge.springX : firstSpring[u]
      }
    }
  }

  if (firstNext[goalIdx] < 0) return undefined
  return { nextIdx: firstNext[goalIdx], springX: firstSpring[goalIdx], totalCost: dist[goalIdx] }
}

function canReachKothOrSmashPoint(
  world: MapleWorld,
  fighter: SmashFighterState,
  targetX: number,
  rawY: number
): { readonly reachable: boolean; readonly navY: number } {
  const actor = fighter.actor!
  const acx = actor.x + actor.w * 0.5
  const aFoot = actor.y + actor.h
  const platforms = world.currentMap.platforms
  let targetFootY = rawY + 24

  if (actor.grounded) {
    const curIdx = findStandingPlatformIdx(platforms, acx, aFoot)
    if (curIdx >= 0) {
      const curPlat = platforms[curIdx]
      if (rawY > curPlat.y + 4 && rawY < curPlat.y + 90 && curPlat.oneWay) {
        // 道具球紧贴在当前单向板正下方时，将目标落脚点压低至穿板阈值以下，避免被判为同台不动
        targetFootY = Math.max(targetFootY, curPlat.y + 60)
      }
      const goalIdx = findGoalPlatformIdx(platforms, targetX, targetFootY)
      if (curIdx === goalIdx) {
        if (rawY < aFoot - 165) {
          return { reachable: false, navY: targetFootY }
        }
      } else {
        const goalPlat = platforms[goalIdx]
        if (goalPlat.y > curPlat.y && curPlat.oneWay) {
          const ovMin = Math.max(curPlat.x + 18, goalPlat.x + 18)
          const ovMax = Math.min(curPlat.x + curPlat.w - 18, goalPlat.x + goalPlat.w - 18)
          if (ovMin <= ovMax) {
            return { reachable: true, navY: targetFootY }
          }
        }
        const step = findNextPlatformStep(world, curIdx, acx, goalIdx)
        if (step === undefined) {
          return { reachable: false, navY: targetFootY }
        }
      }
    }
  }
  return { reachable: true, navY: targetFootY }
}

/** 计算多平台追击导航（Dijkstra 选路 + 弹簧垫 / 跨台二段跳登顶 / 单向板下穿） */
function navigatePlatformsToward(
  world: MapleWorld,
  fighter: SmashFighterState,
  targetX: number,
  targetFootY: number,
  input: InputSnapshot,
  isKoth = false
): void {
  const actor = fighter.actor!
  const acx = actor.x + actor.w * 0.5
  const aFoot = actor.y + actor.h
  const dy = targetFootY - aFoot
  const platforms = world.currentMap.platforms
  const goalIdx = findGoalPlatformIdx(platforms, targetX, targetFootY)
  const goalPlat = platforms[goalIdx]

  if (actor.grounded) {
    const curIdx = findStandingPlatformIdx(platforms, acx, aFoot)
    if (curIdx >= 0 && curIdx !== goalIdx) {
      const curPlat = platforms[curIdx]
      const step = findNextPlatformStep(world, curIdx, acx, goalIdx)
      if (step !== undefined) {
        if (step.springX >= 0) {
          if (step.springX - acx > 10) input.right = true
          else if (acx - step.springX > 10) input.left = true
          return
        }
        const nextPlat = platforms[step.nextIdx]
        if (nextPlat.y > curPlat.y) {
          const ovMin = Math.max(curPlat.x + 18, nextPlat.x + 18)
          const ovMax = Math.min(curPlat.x + curPlat.w - 18, nextPlat.x + nextPlat.w - 18)
          if (curPlat.oneWay && ovMin <= ovMax && fighter.dropPlatTimer <= 0) {
            if (isKoth || (acx >= SMASH_MAIN_ISLAND.X0 + 25 && acx <= SMASH_MAIN_ISLAND.X1 - 25)) {
              if (acx < ovMin) input.right = true
              else if (acx > ovMax) input.left = true
              else {
                input.down = true
                input.jumpPressed = true
                fighter.dropPlatTimer = 0.4
              }
              return
            }
          }
        } else {
          const landX = clamp(targetX, nextPlat.x + 32, nextPlat.x + nextPlat.w - 32)
          const targetMinX = nextPlat.x + 28
          const targetMaxX = nextPlat.x + nextPlat.w - 28
          const overlapMin = Math.max(curPlat.x + 24, targetMinX)
          const overlapMax = Math.min(curPlat.x + curPlat.w - 24, targetMaxX)
          if (overlapMin > overlapMax) {
            if (curPlat.x + curPlat.w <= targetMinX) {
              const takeoffX = curPlat.x + curPlat.w - 24
              if (acx < curPlat.x + curPlat.w - 48) input.right = true
              else if (fighter.jumpCdTimer <= 0) {
                input.right = true
                input.left = false
                input.jumpPressed = true
                fighter.jumpCdTimer = 0.28
              } else if (acx > takeoffX) {
                input.left = true
              }
            } else {
              const takeoffX = curPlat.x + 24
              if (acx > curPlat.x + 48) input.left = true
              else if (fighter.jumpCdTimer <= 0) {
                input.left = true
                input.right = false
                input.jumpPressed = true
                fighter.jumpCdTimer = 0.28
              } else if (acx < takeoffX) {
                input.right = true
              }
            }
          } else {
            const takeoffX = clamp(landX, overlapMin, overlapMax)
            const dxTakeoff = takeoffX - acx
            if (dxTakeoff > 16) input.right = true
            else if (dxTakeoff < -16) input.left = true
            if (Math.abs(dxTakeoff) <= 85 && fighter.jumpCdTimer <= 0) {
              input.jumpPressed = true
              fighter.jumpCdTimer = 0.28
            }
          }
          return
        }
      }
    }

    // 同平台或兜底穿板下落
    if (dy > 52 && actor.standingOneWay && fighter.dropPlatTimer <= 0) {
      if (isKoth || (acx >= SMASH_MAIN_ISLAND.X0 + 25 && acx <= SMASH_MAIN_ISLAND.X1 - 25)) {
        input.down = true
        input.jumpPressed = true
        fighter.dropPlatTimer = 0.4
        return
      }
    }

    // 同平台目标在上方空中时主动起跳追击
    if (
      curIdx === goalIdx &&
      dy < -52 &&
      dy >= -165 &&
      Math.abs(targetX - acx) <= 130 &&
      fighter.jumpCdTimer <= 0
    ) {
      if (targetX - acx > 16) input.right = true
      else if (acx - targetX > 16) input.left = true
      input.jumpPressed = true
      fighter.jumpCdTimer = 0.28
      return
    }
  } else if (dy < -6 && fighter.dropPlatTimer <= 0) {
    const hero = getHeroProto(actor.heroId)
    const velRise = actor.vy < 0 ? (actor.vy * actor.vy) / (2 * CONFIG.PLAYER.GRAVITY) : 0
    const airJumpRise =
      actor.jumpsLeft > 0
        ? (hero.doubleJumpVel * hero.doubleJumpVel) / (2 * CONFIG.PLAYER.GRAVITY)
        : 0
    const maxRise = velRise + airJumpRise + 4
    let airPlat: PlatformDef | undefined
    const goalRise = aFoot - goalPlat.y
    const goalHGap = Math.max(0, goalPlat.x - acx, acx - (goalPlat.x + goalPlat.w))
    if (goalRise > 2 && goalRise <= maxRise && goalHGap <= 230) {
      airPlat = goalPlat
    } else {
      let bestScore = 1e9
      for (let i = 1; i < platforms.length; i++) {
        const pl = platforms[i]
        const rise = aFoot - pl.y
        if (rise <= 4 || rise > maxRise) continue
        const hGap = Math.max(0, pl.x - acx, acx - (pl.x + pl.w))
        if (hGap > 220) continue
        let pathCost = 0
        if (i !== goalIdx) {
          const sub = findNextPlatformStep(
            world,
            i,
            clamp(acx, pl.x + 24, pl.x + pl.w - 24),
            goalIdx
          )
          if (sub === undefined) continue
          pathCost = sub.totalCost * 0.5
        }
        const sc = hGap * 1.4 + Math.abs(pl.y - targetFootY) * 1.2 + pathCost
        if (sc < bestScore) {
          bestScore = sc
          airPlat = pl
        }
      }
      if (airPlat === undefined) {
        let catchScore = 1e9
        for (let i = 1; i < platforms.length; i++) {
          const pl = platforms[i]
          if (pl.y < aFoot - 10 || pl.y > aFoot + 95) continue
          const hGap = Math.max(0, pl.x - acx, acx - (pl.x + pl.w))
          if (hGap > 95) continue
          if (i !== goalIdx) {
            const sub = findNextPlatformStep(
              world,
              i,
              clamp(acx, pl.x + 24, pl.x + pl.w - 24),
              goalIdx
            )
            if (sub === undefined || platforms[sub.nextIdx].y > pl.y) continue
          }
          const sc = pl.y + hGap * 2.0
          if (sc < catchScore) {
            catchScore = sc
            airPlat = pl
          }
        }
      }
    }
    if (airPlat !== undefined) {
      const landX = clamp(targetX, airPlat.x + 32, airPlat.x + airPlat.w - 32)
      const dxLand = landX - acx
      if (dxLand > 14) input.right = true
      else if (dxLand < -14) input.left = true
      const nearestPlatX = clamp(acx, airPlat.x + 20, airPlat.x + airPlat.w - 20)
      if (
        actor.jumpsLeft > 0 &&
        actor.vy >= -60 &&
        aFoot > airPlat.y + 2 &&
        Math.abs(nearestPlatX - acx) <= 230
      ) {
        input.jumpPressed = true
        fighter.jumpCdTimer = 0.18
      }
      return
    }
  }

  // 平时走位（含起跳越过目标高度后的空中微调落点）
  const steerX =
    !actor.grounded && dy >= -6 && dy <= 52
      ? clamp(targetX, goalPlat.x + 24, goalPlat.x + goalPlat.w - 24)
      : targetX
  const safeTargetX = isKoth
    ? clamp(steerX, 60, world.currentMap.width - 60)
    : clamp(steerX, SMASH_MAIN_ISLAND.X0 + 36, SMASH_MAIN_ISLAND.X1 - 36)
  if (Math.abs(safeTargetX - acx) > 16) {
    if (safeTargetX > acx) input.right = true
    else input.left = true
  }
}

function isAnyThreatNearAi(world: MapleWorld, smash: SmashState, self: SmashFighterState): boolean {
  const actor = self.actor!
  const acx = actor.x + actor.w * 0.5
  const aFoot = actor.y + actor.h
  for (let i = 0; i < smash.fighters.length; i++) {
    const f = smash.fighters[i]
    if (f.slot === self.slot || !f.alive) continue
    if (smash.matchType === 'team' && self.team !== 'ffa' && f.team === self.team) continue
    const fa = getFighterView(world, f)
    if (fa === undefined) continue
    if (
      isCombatBusy(fa.actionState) &&
      fa.actionState !== 'hurt' &&
      fa.actionState !== 'defeat' &&
      fa.actionState !== 'dodge' &&
      fa.actionState !== 'roll'
    ) {
      const fcx = fa.x + fa.w * 0.5
      if (
        Math.abs(fcx - acx) <= 175 &&
        Math.abs(fa.y + fa.h - aFoot) <= 95 &&
        (acx - fcx) * fa.facing >= -24
      ) {
        return true
      }
    }
  }
  return false
}

function computeSmashAiInput(
  world: MapleWorld,
  smash: SmashState,
  fighter: SmashFighterState,
  dt: number
): InputSnapshot {
  const input = createEmptyInput()
  const actor = fighter.actor!
  if (!fighter.alive) return input
  if (actor.actionState === 'hurt' || actor.knockbackTimer > 0) {
    if (actor.actionState !== 'hurt') {
      if (
        smash.difficulty === 'master' &&
        actor.knockbackTimer <= SMASH_MATCH.CLASH_CANCEL_WINDOW_SEC &&
        actor.dodgeCd <= 0 &&
        actor.stamina >= STAMINA_CONFIG.DODGE_COST &&
        Math.random() < 0.35
      ) {
        input.dodgePressed = true
      }
      return input
    }
    const isMasterRecover = smash.difficulty === 'master'
    const acxHurt = actor.x + actor.w * 0.5
    const offCliffHurt =
      smash.arenaMode === 'smash' &&
      (acxHurt < SMASH_MAIN_ISLAND.X0 + 20 || acxHurt > SMASH_MAIN_ISLAND.X1 - 20)
    const canTryRecover =
      actor.actionState === 'hurt' &&
      fighter.airRecoverCdTimer <= 0 &&
      actor.stamina >= STAMINA_CONFIG.DODGE_COST &&
      (!actor.grounded || fighter.comboHitsTaken >= 2) &&
      (fighter.comboHitsTaken >= (isMasterRecover ? 2 : 3) ||
        (offCliffHurt && actor.actionTime >= 0.24))
    if (canTryRecover && Math.random() < (isMasterRecover ? 0.18 : 0.07)) {
      const dir =
        smash.arenaMode === 'smash'
          ? acxHurt < SMASH_MAIN_ISLAND.CENTER_X
            ? 1
            : -1
          : acxHurt < world.currentMap.width * 0.5
            ? 1
            : -1
      if (dir > 0) input.right = true
      else input.left = true
      input.dodgePressed = true
    }
    return input
  }

  fighter.thinkTimer = Math.max(0, fighter.thinkTimer - dt)
  fighter.atkCdTimer = Math.max(0, fighter.atkCdTimer - dt)
  fighter.skillHoldTimer = Math.max(0, fighter.skillHoldTimer - dt)
  fighter.strafeTimer = Math.max(0, fighter.strafeTimer - dt)
  fighter.jumpCdTimer = Math.max(0, fighter.jumpCdTimer - dt)
  fighter.dropPlatTimer = Math.max(0, fighter.dropPlatTimer - dt)
  fighter.evadeCdTimer = Math.max(0, fighter.evadeCdTimer - dt)

  const isKoth = smash.arenaMode === 'koth'
  // 1. 最高优先级：悬崖回场保护（仅悬崖模式）
  if (!isKoth && computeCliffRecoveryInput(world, fighter, smash.difficulty, input)) {
    return input
  }

  const target = pickSmashTarget(world, smash, fighter)
  if (target !== undefined) {
    fighter.targetSlot = target.slot
  }
  const acx = actor.x + actor.w * 0.5
  const aFoot = actor.y + actor.h
  const kothObj =
    isKoth && world.currentMap.id === KOTH_ARENA_MAP_ID
      ? getKothAiObjectivePoint(smash, fighter)
      : undefined
  const inKothZone =
    kothObj !== undefined && actor.grounded && isBoxInsideKothZone(actor, kothObj.activeZone)
  const kothSwitching =
    kothObj !== undefined &&
    Math.abs(kothObj.x - (kothObj.activeZone.x + kothObj.activeZone.w * 0.5)) > 10
  const targetNearZone =
    kothObj !== undefined &&
    target !== undefined &&
    Math.abs(target.footY - (kothObj.activeZone.y + kothObj.activeZone.h)) <= 85 &&
    target.cx >= kothObj.activeZone.x - 80 &&
    target.cx <= kothObj.activeZone.x + kothObj.activeZone.w + 80
  const useKothNav =
    isKoth && kothObj !== undefined && (!inKothZone || kothSwitching || !targetNearZone)
  const kothPatrolOffset =
    inKothZone && !kothSwitching && !targetNearZone && kothObj !== undefined
      ? Math.sin(world.worldTime * 1.55 + fighter.slot * 2.1) * (kothObj.activeZone.w * 0.26)
      : 0
  const kothGuardX =
    useKothNav && kothObj !== undefined
      ? inKothZone && !kothSwitching && !targetNearZone
        ? target !== undefined &&
          Math.abs(target.cx - kothObj.x) <= kothObj.activeZone.w * 0.5 + 180
          ? clamp(
              target.cx + kothPatrolOffset * 0.35,
              kothObj.activeZone.x + 48,
              kothObj.activeZone.x + kothObj.activeZone.w - 48
            )
          : clamp(
              kothObj.x + kothPatrolOffset,
              kothObj.activeZone.x + 52,
              kothObj.activeZone.x + kothObj.activeZone.w - 52
            )
        : kothObj.x
      : 0
  const offstageEdgeGuard =
    !isKoth &&
    smash.difficulty === 'master' &&
    target !== undefined &&
    !target.grounded &&
    (target.cx < SMASH_MAIN_ISLAND.X0 + 30 || target.cx > SMASH_MAIN_ISLAND.X1 - 30)
  const navX = useKothNav
    ? kothGuardX
    : offstageEdgeGuard && target !== undefined
      ? clamp(target.cx, SMASH_MAIN_ISLAND.X0 + 55, SMASH_MAIN_ISLAND.X1 - 55)
      : target !== undefined
        ? target.cx
        : SMASH_MAIN_ISLAND.CENTER_X
  const navY = useKothNav
    ? kothObj.y
    : offstageEdgeGuard
      ? SMASH_MAIN_ISLAND.Y
      : target !== undefined
        ? target.footY
        : SMASH_MAIN_ISLAND.Y
  const navAbsDx = Math.abs(navX - acx)
  const navAbsDy = Math.abs(navY - aFoot)
  const combatX = target !== undefined ? target.cx : navX
  const combatY = target !== undefined ? target.footY : navY
  const dx = combatX - acx
  const absDx = Math.abs(dx)
  const absDy = Math.abs(combatY - aFoot)
  const dirToTarget: 1 | -1 = dx >= 0 ? 1 : -1

  // 2. 维持琴长按风压剑蓄力
  if (actor.heroId === 'jean' && actor.actionState === 'skill_hold') {
    if (dirToTarget > 0) input.right = true
    else input.left = true
    if (fighter.skillHoldTimer > 0) {
      input.skillHeld = true
    } else {
      input.skillHeld = false
    }
    return input
  }

  if (actor.actionState === 'hurt') return input

  // 3. 检测是否去抢道具球（结晶球满手也可顺路拾取；常规道具仅手空时拾取）
  let chaseOrbX: number | undefined
  let chaseOrbY: number | undefined
  for (let oi = 0; oi < smash.orbs.length; oi++) {
    const orb = smash.orbs[oi]
    if (orb.kind !== 'crystal' && fighter.heldOrb !== '') continue
    const od = Math.abs(orb.x - acx) + Math.abs(orb.y - (aFoot - actor.h * 0.5))
    const urgentNectar =
      orb.kind === 'nectar' &&
      (fighter.knockPct >= 85 || actor.hp <= actor.maxHp * 0.6) &&
      od < 560
    const nearCrystal = orb.kind === 'crystal' && fighter.crystalShield <= 0 && od < 260
    if (!urgentNectar && !nearCrystal && target !== undefined && absDx <= 115 && absDy <= 75) {
      continue
    }
    if (urgentNectar || nearCrystal || od < 320) {
      const reach = canReachKothOrSmashPoint(world, fighter, orb.x, orb.y)
      if (!reach.reachable) continue
      chaseOrbX = orb.x
      chaseOrbY = reach.navY
      break
    }
  }
  if (chaseOrbX !== undefined && chaseOrbY !== undefined) {
    navigatePlatformsToward(world, fighter, chaseOrbX, chaseOrbY, input, isKoth)
    return input
  }

  // 3.5 若持有道具：寻找合适战机主动发射或解放使用
  if (fighter.heldOrb !== '') {
    const ho = fighter.heldOrb
    if (ho === 'nectar') {
      let allyNeedsNectar = false
      for (let ai = 0; ai < smash.fighters.length; ai++) {
        const af = smash.fighters[ai]
        if (af.slot === fighter.slot || !af.alive || af.team !== fighter.team) continue
        const aa = getFighterView(world, af)
        const aActor = af.isPlayer ? world.player : af.actor
        if (aa === undefined || aActor === undefined) continue
        const ddx = aa.x + aa.w * 0.5 - acx
        const ddy = aa.y + aa.h - aFoot
        if (
          ddx * ddx + ddy * ddy <=
            SMASH_MATCH.NECTAR_AURA_RADIUS * SMASH_MATCH.NECTAR_AURA_RADIUS &&
          (aActor.hp <= aActor.maxHp * 0.65 || (!isKoth && af.knockPct >= 75))
        ) {
          allyNeedsNectar = true
          break
        }
      }
      if (
        allyNeedsNectar ||
        (!isKoth && fighter.knockPct >= 65) ||
        actor.hp <= actor.maxHp * 0.65 ||
        (isKoth && absDx <= 190)
      ) {
        input.interactPressed = true
      }
    } else if (ho === 'gale') {
      if (absDx <= 320 && absDy <= 140) {
        input.interactPressed = true
      }
    } else if (ho === 'bomb') {
      if (absDx >= 50 && absDx <= 420 && absDy <= 130) {
        actor.facing = dirToTarget
        input.interactPressed = true
      }
    } else if (ho === 'lance') {
      if (absDx >= 40 && absDx <= 720 && absDy <= 68) {
        actor.facing = dirToTarget
        input.interactPressed = true
      }
    }
  }

  const isBowStance =
    actor.heroId === 'tartaglia' &&
    (actor.heroRuntime as { readonly stance?: string }).stance !== 'melee'
  // 4. 平台走位接近目标/矿点（弓态公子里程稍远，其余近战贴身）
  const isKothPatrol = useKothNav && inKothZone && !kothSwitching && !targetNearZone
  const prefDist = isKothPatrol ? 4 : useKothNav ? 36 : isBowStance ? 185 : 64
  if (navAbsDy > 52 || (!actor.grounded && navY < aFoot - 8) || navAbsDx > prefDist + 20) {
    navigatePlatformsToward(world, fighter, navX, navY, input, isKoth)
  } else if (isBowStance && absDx < 86) {
    const retreatDir = -dirToTarget
    const edgeGuardX = acx + retreatDir * 50
    const minSafeX = isKoth ? 60 : SMASH_MAIN_ISLAND.X0 + 48
    const maxSafeX = isKoth ? world.currentMap.width - 60 : SMASH_MAIN_ISLAND.X1 - 48
    if (edgeGuardX >= minSafeX && edgeGuardX <= maxSafeX) {
      if (retreatDir > 0) input.right = true
      else input.left = true
    }
  }

  // 5. 体力限制闪避反应
  const isMaster = smash.difficulty === 'master'
  const nearEdge = !isKoth && (acx < SMASH_MAIN_ISLAND.X0 + 80 || acx > SMASH_MAIN_ISLAND.X1 - 80)
  if (
    fighter.evadeCdTimer <= 0 &&
    actor.dodgeCd <= 0 &&
    actor.stamina >= STAMINA_CONFIG.DODGE_COST &&
    !nearEdge &&
    isAnyThreatNearAi(world, smash, fighter) &&
    Math.random() < (isMaster ? 0.5 : 0.2)
  ) {
    if (dirToTarget > 0) input.left = true
    else input.right = true
    input.dodgePressed = true
    fighter.evadeCdTimer = isMaster ? 1.15 : 1.9
    return input
  }

  if (target === undefined) return input

  // 6. 延续连招队列
  if (fighter.pendingCombo.length > 0 && isCombatBusy(actor.actionState)) {
    const moveDef = getMoveDef(actor.actionState, actor.heroId)
    const u = moveDef.duration > 0 ? actor.actionTime / moveDef.duration : 1
    if (u >= moveDef.cancelAt * 0.85) {
      const nextBtn = fighter.pendingCombo.shift()
      if (dirToTarget > 0) input.right = true
      else input.left = true
      if (nextBtn === 'A') input.attackPressed = true
      else if (nextBtn === 'E') input.skillPressed = true
      else if (nextBtn === 'D') input.dodgePressed = true
      return input
    }
  }

  // 7. 发起主动进攻（含守崖空中陨击与破盾反制）
  if (
    !isKoth &&
    isMaster &&
    target !== undefined &&
    !target.grounded &&
    !actor.grounded &&
    target.footY - aFoot >= 24 &&
    absDx <= 115 &&
    fighter.atkCdTimer <= 0 &&
    !isCombatBusy(actor.actionState) &&
    (target.cx < SMASH_MAIN_ISLAND.X0 + 30 || target.cx > SMASH_MAIN_ISLAND.X1 - 30)
  ) {
    if (dirToTarget > 0) input.right = true
    else input.left = true
    input.down = true
    input.attackPressed = true
    fighter.atkCdTimer = 0.42
    return input
  }

  const attackRangeX = isBowStance ? 260 : 112
  if (
    fighter.atkCdTimer <= 0 &&
    absDx <= attackRangeX &&
    absDy <= 75 &&
    !isCombatBusy(actor.actionState)
  ) {
    if (dirToTarget > 0) input.right = true
    else input.left = true
    fighter.atkCdTimer = isMaster ? 0.34 : 0.68
    const safeForDash =
      isKoth || (acx >= SMASH_MAIN_ISLAND.X0 + 95 && acx <= SMASH_MAIN_ISLAND.X1 - 95)

    if (
      actor.sp >= SP_CONFIG.ULT_COST &&
      absDx <= (isBowStance ? 220 : 165) &&
      safeForDash &&
      Math.random() < (isMaster ? 0.45 : 0.24)
    ) {
      input.ultPressed = true
      return input
    }

    const rt = actor.heroRuntime as {
      readonly switchCd?: number
      readonly skillCd?: number
      readonly shieldTimer?: number
      readonly skillChainWindow?: number
    }
    if (actor.heroId === 'tartaglia') {
      const swCd = rt.switchCd ?? 0
      if (
        swCd <= 0 &&
        !target.hasNoelleShield &&
        ((isBowStance && absDx < 105) || (!isBowStance && absDx > 160)) &&
        Math.random() < 0.72
      ) {
        input.skillPressed = true
      } else {
        input.attackPressed = true
        fighter.pendingCombo = ['A', 'A']
      }
      return input
    }
    if (actor.heroId === 'noelle') {
      if (
        (rt.skillCd ?? 0) <= 0 &&
        ((rt.shieldTimer ?? 0) <= 0 || absDx < 96) &&
        Math.random() < 0.55
      ) {
        input.skillPressed = true
      } else {
        input.attackPressed = true
        fighter.pendingCombo = ['A', 'A']
      }
      return input
    }
    if (actor.heroId === 'diluc') {
      if (
        ((rt.skillCd ?? 0) <= 0 || (rt.skillChainWindow ?? 0) > 0) &&
        safeForDash &&
        (target.hasNoelleShield || Math.random() < 0.62)
      ) {
        input.skillPressed = true
        fighter.pendingCombo = ['E', 'E']
      } else {
        input.attackPressed = true
        fighter.pendingCombo = ['A', 'A']
      }
      return input
    }
    // 琴：聚怪长按 E 吹飞或蓄满破盾
    if (
      (rt.skillCd ?? 0) <= 0 &&
      absDx <= 155 &&
      safeForDash &&
      (target.hasNoelleShield || Math.random() < 0.55)
    ) {
      input.skillPressed = true
      input.skillHeld = true
      fighter.skillHoldTimer = target.hasNoelleShield ? 0.9 : isMaster ? 0.75 : 0.42
    } else {
      input.attackPressed = true
      fighter.pendingCombo = ['A', 'A']
    }
  }

  return input
}

export function stepSmashAiFighter(
  ctx: WorldContext,
  smash: SmashState,
  fighter: SmashFighterState,
  dt: number,
  onMeleeHit: SmashMeleeHitCallback,
  onUseHeldOrb?: (this: void, fighter: SmashFighterState) => void
): void {
  const { world } = ctx
  const actor = fighter.actor
  if (actor === undefined) return

  const kit = getHeroKit(fighter.heroId)
  const hookCtx = createSmashAiHookCtx(world, fighter, ctx)

  // 耐力恢复与减益计时
  if (fighter.guardBrokenTimer > 0) {
    fighter.guardBrokenTimer = Math.max(0, fighter.guardBrokenTimer - dt)
    if (fighter.guardBrokenTimer <= 0) {
      fighter.guardStamina = SMASH_MATCH.GUARD_MAX_STAMINA
    }
  } else if (fighter.guardRegenDelay > 0) {
    fighter.guardRegenDelay = Math.max(0, fighter.guardRegenDelay - dt)
  } else if (fighter.guardStamina < SMASH_MATCH.GUARD_MAX_STAMINA) {
    fighter.guardStamina = Math.min(
      SMASH_MATCH.GUARD_MAX_STAMINA,
      fighter.guardStamina + SMASH_MATCH.GUARD_REGEN_PER_SEC * dt
    )
  }

  if (fighter.dodgeChainResetTimer > 0) {
    fighter.dodgeChainResetTimer = Math.max(0, fighter.dodgeChainResetTimer - dt)
    if (fighter.dodgeChainResetTimer <= 0) fighter.dodgeChainCount = 0
  }

  actor.invulnTimer = Math.max(0, actor.invulnTimer - dt)
  actor.hurtBlinkTimer = Math.max(0, actor.hurtBlinkTimer - dt)
  actor.knockbackTimer = Math.max(0, actor.knockbackTimer - dt)
  actor.guardBlockCd = Math.max(0, actor.guardBlockCd - dt)
  actor.guardHitTimer = Math.max(0, actor.guardHitTimer - dt)
  actor.dropThroughTimer = Math.max(0, actor.dropThroughTimer - dt)
  actor.suppressCdTimer = Math.max(0, actor.suppressCdTimer - dt)
  if ((actor.dodgeHeavyTimer ?? 0) > 0) {
    actor.dodgeHeavyTimer = Math.max(0, (actor.dodgeHeavyTimer ?? 0) - dt)
  }

  if (actor.bufferTimer > 0) {
    actor.bufferTimer = Math.max(0, actor.bufferTimer - dt)
    if (actor.bufferTimer <= 0) actor.bufferedInput = ''
  }
  if (!isCombatBusy(actor.actionState)) {
    if (actor.postLightWindow > 0) actor.postLightWindow = Math.max(0, actor.postLightWindow - dt)
    if (actor.postLightWindow <= 0 && actor.comboChainContext !== 0) {
      actor.comboChainContext = 0
    }
  }

  const input = fighter.alive ? computeSmashAiInput(world, smash, fighter, dt) : createEmptyInput()
  let moveDir = 0
  if (input.left) moveDir -= 1
  if (input.right) moveDir += 1

  const prevWavesHook = world.waves.length
  const prevPrHook = world.heroProjectiles.length
  const prevFHook = world.heroFields.length
  kit.hooks.onUpdate?.(hookCtx, dt, input)
  tagSpawnedSmashEntities(world, fighter.slot, prevWavesHook, prevPrHook, prevFHook)

  if (fighter.alive) {
    if (input.interactPressed && fighter.heldOrb !== '') {
      onUseHeldOrb?.(fighter)
    }
    if (input.ultPressed) dispatchSmashAiInput(ctx, fighter, 'Q', input)
    if (input.dodgePressed) dispatchSmashAiInput(ctx, fighter, 'D', input)
    if (input.skillPressed) dispatchSmashAiInput(ctx, fighter, 'E', input)
    if (input.attackPressed) dispatchSmashAiInput(ctx, fighter, 'A', input)
  }

  const freezeHorizontal = kit.hooks.shouldFreezeHorizontal?.(actor) === true
  if (freezeHorizontal) moveDir = 0
  const lockActionTime = kit.hooks.shouldLockActionTime?.(actor) === true

  if (!fighter.alive) {
    actor.vx = 0
    actor.vy = 0
    actor.trailSamples.length = 0
    return
  }

  const aiMapId = smash.arenaMode === 'koth' ? KOTH_ARENA_MAP_ID : SMASH_ARENA_MAP_ID

  if (isCombatBusy(actor.actionState)) {
    const actionDt = lockActionTime
      ? 0
      : dt * getSmashActionPlaybackScale(actor.actionState, actor.atkSpeed, actor.heroId)
    actor.actionTime += actionDt
    const def = getMoveDef(actor.actionState, actor.heroId)
    const u = def.duration > 0 ? actor.actionTime / def.duration : 1

    if (def.allowTurn === true && kit.hooks.shouldLockTurn?.(actor) !== true && moveDir !== 0) {
      actor.facing = moveDir > 0 ? 1 : -1
    }

    // 命中窗口触发
    if (def.hits.length > 0 && def.duration > 0) {
      const sourceKind =
        def.category === 'ult' ? 'ult' : def.category === 'skill' ? 'skill' : 'attack'
      const dmgMult = kit.hooks.getOutgoingDamageMult?.(actor, actor.actionState) ?? 1
      const rangeScale = kit.hooks.getHitRangeScale?.(actor, actor.actionState) ?? 1
      for (let hi = 0; hi < def.hits.length; hi++) {
        const hit = def.hits[hi]
        if (!actor.firedHitMask[hi] && u >= hit.at) {
          actor.firedHitMask[hi] = true
          const rect = computeHitWindowRect(actor, hit, 'active', rangeScale)
          const hitAny = onMeleeHit(
            fighter,
            rect,
            hit,
            actor.actionState,
            sourceKind,
            hit.mult * dmgMult
          )
          if (hitAny && hit.sp > 0) {
            actor.sp = Math.min(actor.maxSp, actor.sp + computeSmashHitSpGain(hit.sp))
          }
        }
      }
    }

    const prevWaves = world.waves.length
    const prevPr = world.heroProjectiles.length
    const prevF = world.heroFields.length
    const stepRes = kit.hooks.onStepActiveMove?.(hookCtx, dt, actionDt, input)
    tagSpawnedSmashEntities(world, fighter.slot, prevWaves, prevPr, prevF)

    const inDefTrail =
      def.trailRange !== undefined && u >= def.trailRange[0] && u <= def.trailRange[1]
    if (inDefTrail || kit.hooks.shouldSampleTrail?.(actor, u) === true) {
      sampleTrail(actor, def.duration, dt)
    } else if (actor.trailSamples.length > 0 && actor.actionState !== 'hurt') {
      actor.trailSamples.length = 0
    }

    if (stepRes !== 'ended_early') {
      const smashAiHurtHold = shouldHoldFighterHurtPose(
        aiMapId,
        false,
        actor.actionState,
        actor.grounded,
        actor.knockbackTimer,
        false
      )
      const aiGroundHurtDone = isFighterGroundHurtDone(
        aiMapId,
        false,
        actor.actionState,
        actor.grounded,
        actor.knockbackTimer
      )
      if (smashAiHurtHold) {
        actor.actionTime = Math.min(actor.actionTime, def.duration * FIGHTER_HURT_HOLD_RATIO)
      } else if (
        actor.actionState !== 'hurt' &&
        actor.bufferedInput !== '' &&
        canSmashAiCancelInto(world, fighter, actor.bufferedInput, ctx)
      ) {
        const buffered = actor.bufferedInput
        actor.bufferedInput = ''
        actor.bufferTimer = 0
        dispatchSmashAiInput(ctx, fighter, buffered, input)
      } else if (stepRes !== 'hold' && (aiGroundHurtDone || actor.actionTime >= def.duration)) {
        if (def.endWindow === 'postAttack') actor.postLightWindow = 0.48
        else actor.comboChainContext = 0
        actor.actionState = 'idle'
        actor.actionTime = 0
        actor.isAirSpike = false
        actor.hardStun = false
        actor.dodgeHeavySwing = false
        if (actor.guardHitTimer <= 0) actor.trailSamples.length = 0
      }
    }
  } else {
    actor.actionTime += dt
    if (actor.guardHitTimer > 0) {
      sampleTrail(actor, getMoveDef(actor.actionState, actor.heroId).duration, dt)
    } else if (actor.trailSamples.length > 0) {
      actor.trailSamples.length = 0
    }
    actor.actionState = actor.knockbackTimer <= 0 && moveDir !== 0 ? 'run' : 'idle'
  }

  if (
    actor.bufferedInput !== '' &&
    (actor.knockbackTimer <= 0 || actor.knockbackTimer <= SMASH_MATCH.CLASH_CANCEL_WINDOW_SEC)
  ) {
    const buf = actor.bufferedInput as ActionInputKind
    if (canSmashAiCancelInto(world, fighter, buf, ctx)) {
      actor.bufferedInput = ''
      actor.bufferTimer = 0
      dispatchSmashAiInput(ctx, fighter, buf, input)
    }
  }

  const st = actor.actionState
  const moveDef = getMoveDef(st, actor.heroId)
  const u = moveDef.duration > 0 ? actor.actionTime / moveDef.duration : 1

  if (moveDef.invulnEndU !== undefined && u < moveDef.invulnEndU) {
    const minInv = st === 'ult' ? 0.12 : st === 'dodge' ? 0.14 * getAiDodgeInvulnMult(fighter) : 0.1
    actor.invulnTimer = Math.max(actor.invulnTimer, minInv)
  }

  // 水平速度（受击击飞期间保留空中动量，落地后按统一阻尼衰减）
  const aiSpdMult =
    fighter.galeBuffTimer > 0
      ? SMASH_MATCH.GALE_BUFF_SPEED_MULT
      : fighter.heldOrb === 'gale'
        ? SMASH_MATCH.GALE_HOLD_SPEED_MULT
        : 1
  if (actor.knockbackTimer > 0 || st === 'hurt' || (lockActionTime && !actor.grounded)) {
    const drag = getFighterHurtDrag(aiMapId, actor.grounded)
    actor.vx *= Math.max(0, 1 - dt * drag)
  } else if (kit.hooks.onStepVelocity?.(hookCtx, moveDir, u) === true) {
    // 由英雄专属钩子控制
  } else if (applyMotionVelocity(actor, moveDef, moveDir, u)) {
    // 已由招式 motion 控制
  } else if (moveDef.moveControl !== undefined) {
    const factor = actor.grounded
      ? moveDef.moveControl.groundedFactor
      : moveDef.moveControl.airFactor
    actor.vx = moveDir * actor.moveSpeed * aiSpdMult * factor
  } else if (isCombatBusy(st)) {
    actor.vx = 0
  } else {
    actor.vx = moveDir * actor.moveSpeed * aiSpdMult
    if (moveDir !== 0) actor.facing = moveDir > 0 ? 1 : -1
  }

  if (
    input.jumpPressed &&
    st !== 'ult' &&
    st !== 'burst_bow' &&
    st !== 'burst_melee' &&
    st !== 'hurt' &&
    actor.knockbackTimer <= 0 &&
    !lockActionTime &&
    !freezeHorizontal
  ) {
    if (actor.grounded && input.down && actor.standingOneWay) {
      actor.dropThroughTimer = CONFIG.PLAYER.DROP_THROUGH_SEC
      actor.grounded = false
      actor.standingOneWay = false
      actor.y += 4
    } else if (actor.grounded) {
      const hero = getHeroProto(actor.heroId)
      actor.vy = hero.jumpVel
      actor.grounded = false
      actor.standingOneWay = false
      actor.jumpsLeft = 1
    } else if (actor.jumpsLeft > 0) {
      const hero = getHeroProto(actor.heroId)
      actor.vy = hero.doubleJumpVel
      actor.jumpsLeft = 0
    }
  }

  const prevBottom = actor.y + actor.h
  const hoverRange = moveDef.hoverRange
  const inHover = hoverRange !== undefined && u >= hoverRange[0] && u <= hoverRange[1]
  if (inHover) {
    actor.vy = 0
  } else {
    actor.vy = Math.min(actor.vy + CONFIG.PLAYER.GRAVITY * dt, CONFIG.PLAYER.MAX_FALL_SPEED)
  }

  // 悬崖模式不夹紧左右墙；矿脉模式限制在地图边界内
  if (smash.arenaMode === 'koth') {
    actor.x = clamp(actor.x + actor.vx * dt, 0, world.currentMap.width - actor.w)
  } else {
    actor.x += actor.vx * dt
  }
  actor.y += actor.vy * dt
  const currBottom = actor.y + actor.h

  actor.grounded = false
  actor.standingOneWay = false
  const landedPlat = findLandingPlatform(
    world.currentMap.platforms,
    actor.x,
    actor.w,
    actor.vy,
    prevBottom,
    currBottom,
    actor.dropThroughTimer <= 0
  )
  if (landedPlat !== undefined) {
    actor.y = landedPlat.y - actor.h
    actor.vy = 0
    actor.grounded = true
    actor.standingOneWay = landedPlat.oneWay
    actor.jumpsLeft = 2
  }
}
