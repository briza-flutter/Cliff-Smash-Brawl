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
import { SMASH_ARENA_MAP_ID, SMASH_BLAST, SMASH_MAIN_ISLAND, SMASH_MATCH } from './smash_rules'
import type { SmashFighterState, SmashState } from './smash_types'

const AI_BUFFER_TTL_SEC = 0.22

export type SmashMeleeHitCallback = (
  attacker: SmashFighterState,
  rect: DebugHitboxRect,
  hit: HitWindowDef,
  moveKey: string,
  sourceKind: string,
  mult: number
) => void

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
      const acx = actor.x + actor.w * 0.5
      const afootY = actor.y + actor.h
      const anchorX = acx + actor.facing * 56
      const anchorY = afootY - 26
      for (let i = 0; i < world.smash.fighters.length; i++) {
        const sf = world.smash.fighters[i]
        if (sf.slot === fighter.slot || !sf.alive) continue
        if (world.smash.matchType === 'team' && fighter.team !== 'ffa' && sf.team === fighter.team)
          continue
        const ent = sf.isPlayer ? world.player : sf.actor
        if (ent === undefined) continue
        const ecx = ent.x + ent.w * 0.5
        const efootY = ent.y + ent.h
        const dx = ecx - acx
        if (
          dx * actor.facing >= -18 &&
          dx * actor.facing <= 210 &&
          Math.abs(efootY - afootY) <= 98
        ) {
          const dvx = (anchorX - ecx) * 7.5
          const dvy = (anchorY - (efootY - ent.h * 0.5)) * 6.0 - 20
          ent.vx += (dvx - ent.vx) * Math.min(1, dt * 12)
          ent.vy += (dvy - ent.vy) * Math.min(1, dt * 10)
          ent.grounded = false
        }
      }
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
  if (actor.actionState === 'hurt') return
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
    // 尽量少追已经飞出主岛太远等待 KO 的目标，防止自己跟着跳海
    if (!fa.grounded && (cx < SMASH_MAIN_ISLAND.X0 - 210 || cx > SMASH_MAIN_ISLAND.X1 + 210)) {
      continue
    }
    const dist = Math.abs(cx - scx) + Math.abs(footY - (selfActor.y + selfActor.h)) * 0.7
    const edgeDist = Math.min(
      Math.abs(cx - SMASH_MAIN_ISLAND.X0),
      Math.abs(SMASH_MAIN_ISLAND.X1 - cx)
    )
    const edgeBonus = edgeDist < 180 ? (180 - edgeDist) * 0.45 : 0
    const score =
      f.knockPct * 1.25 + edgeBonus - dist * 0.25 + (f.slot === self.targetSlot ? 24 : 0)
    if (score > bestScore) {
      bestScore = score
      bestTarget = { slot: f.slot, cx, footY, knockPct: f.knockPct, grounded: fa.grounded }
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

function findStandingPlatform(
  platforms: readonly PlatformDef[],
  acx: number,
  aFoot: number
): PlatformDef | undefined {
  for (let i = 0; i < platforms.length; i++) {
    const pl = platforms[i]
    if (Math.abs(pl.y - aFoot) <= 8 && acx >= pl.x - 14 && acx <= pl.x + pl.w + 14) {
      return pl
    }
  }
  return undefined
}

/** 计算多平台追击导航（跳高台 / 跨台二段跳登顶 / 单向板下穿） */
function navigatePlatformsToward(
  world: MapleWorld,
  fighter: SmashFighterState,
  targetX: number,
  targetFootY: number,
  input: InputSnapshot
): void {
  const actor = fighter.actor!
  const acx = actor.x + actor.w * 0.5
  const aFoot = actor.y + actor.h
  const dy = targetFootY - aFoot
  const platforms = world.currentMap.platforms

  // 目标明显在下方且脚下为单向台 -> 穿板下落（确保落点有平台接住）
  if (dy > 52 && actor.grounded && actor.standingOneWay && fighter.dropPlatTimer <= 0) {
    if (acx >= SMASH_MAIN_ISLAND.X0 + 25 && acx <= SMASH_MAIN_ISLAND.X1 - 25) {
      input.down = true
      input.jumpPressed = true
      fighter.dropPlatTimer = 0.4
      return
    }
  }

  // 目标在高台 -> 寻找高度差合适的踏板起跳（空中继续用二段跳够到 3 层顶部高台）
  const shouldClimb = actor.grounded ? dy < -55 : dy < -6
  if (shouldClimb && fighter.dropPlatTimer <= 0) {
    const minAbove = actor.grounded ? 22 : 4
    const maxRise = actor.grounded ? 195 : 165
    let bestPlat: PlatformDef | undefined
    let bestScore = 1e9
    for (let i = 1; i < platforms.length; i++) {
      const pl = platforms[i]
      if (pl.y >= aFoot - minAbove) continue
      const rise = aFoot - pl.y
      if (rise > maxRise) continue
      const midX = pl.x + pl.w * 0.5
      const sc =
        Math.abs(pl.y - targetFootY) * 2.0 +
        Math.abs(midX - targetX) * 0.4 +
        Math.abs(midX - acx) * 0.3 +
        rise * 0.2
      if (sc < bestScore) {
        bestScore = sc
        bestPlat = pl
      }
    }
    if (bestPlat !== undefined) {
      const landX = clamp(targetX, bestPlat.x + 32, bestPlat.x + bestPlat.w - 32)
      if (actor.grounded) {
        const curPlat = findStandingPlatform(platforms, acx, aFoot)
        const targetMinX = bestPlat.x + 28
        const targetMaxX = bestPlat.x + bestPlat.w - 28
        const overlapMin = curPlat !== undefined ? Math.max(curPlat.x + 24, targetMinX) : targetMinX
        const overlapMax =
          curPlat !== undefined ? Math.min(curPlat.x + curPlat.w - 24, targetMaxX) : targetMaxX
        if (curPlat !== undefined && overlapMin > overlapMax) {
          // 跨平台斜跳（如从 2 层中翼台跳向 3 层顶部王座台）：先走到靠内侧边缘起跳，再空中二段跳跨越间隙
          if (curPlat.x + curPlat.w <= targetMinX) {
            const takeoffX = curPlat.x + curPlat.w - 22
            if (takeoffX - acx > 10) input.right = true
            else if (acx - takeoffX > 18) input.left = true
            if (acx >= curPlat.x + curPlat.w - 58 && fighter.jumpCdTimer <= 0) {
              input.right = true
              input.left = false
              input.jumpPressed = true
              fighter.jumpCdTimer = 0.28
            }
          } else {
            const takeoffX = curPlat.x + 22
            if (acx - takeoffX > 10) input.left = true
            else if (takeoffX - acx > 18) input.right = true
            if (acx <= curPlat.x + 58 && fighter.jumpCdTimer <= 0) {
              input.left = true
              input.right = false
              input.jumpPressed = true
              fighter.jumpCdTimer = 0.28
            }
          }
        } else {
          const takeoffX = curPlat !== undefined ? clamp(landX, overlapMin, overlapMax) : landX
          const dxTakeoff = takeoffX - acx
          if (dxTakeoff > 16) input.right = true
          else if (dxTakeoff < -16) input.left = true
          if (Math.abs(dxTakeoff) <= 85 && fighter.jumpCdTimer <= 0) {
            input.jumpPressed = true
            fighter.jumpCdTimer = 0.28
          }
        }
      } else {
        const dxLand = landX - acx
        if (dxLand > 14) input.right = true
        else if (dxLand < -14) input.left = true
        if (
          actor.jumpsLeft > 0 &&
          actor.vy >= -60 &&
          aFoot > bestPlat.y + 2 &&
          Math.abs(dxLand) <= 240
        ) {
          input.jumpPressed = true
        }
      }
      return
    }
  }

  // 平时走位：注意不要盲目冲出悬崖，目标如果也在主岛或救命台上再水平靠近
  const safeTargetX = clamp(targetX, SMASH_MAIN_ISLAND.X0 + 36, SMASH_MAIN_ISLAND.X1 - 36)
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
  if (!fighter.alive || actor.actionState === 'hurt' || actor.knockbackTimer > 0) return input

  fighter.thinkTimer = Math.max(0, fighter.thinkTimer - dt)
  fighter.atkCdTimer = Math.max(0, fighter.atkCdTimer - dt)
  fighter.skillHoldTimer = Math.max(0, fighter.skillHoldTimer - dt)
  fighter.strafeTimer = Math.max(0, fighter.strafeTimer - dt)
  fighter.jumpCdTimer = Math.max(0, fighter.jumpCdTimer - dt)
  fighter.dropPlatTimer = Math.max(0, fighter.dropPlatTimer - dt)
  fighter.evadeCdTimer = Math.max(0, fighter.evadeCdTimer - dt)

  // 1. 最高优先级：悬崖回场保护
  if (computeCliffRecoveryInput(world, fighter, smash.difficulty, input)) {
    return input
  }

  const target = pickSmashTarget(world, smash, fighter)
  if (target !== undefined) {
    fighter.targetSlot = target.slot
  }
  const acx = actor.x + actor.w * 0.5
  const aFoot = actor.y + actor.h
  const tx = target !== undefined ? target.cx : SMASH_MAIN_ISLAND.CENTER_X
  const ty = target !== undefined ? target.footY : SMASH_MAIN_ISLAND.Y
  const dx = tx - acx
  const absDx = Math.abs(dx)
  const absDy = Math.abs(ty - aFoot)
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

  // 3. 检测是否去抢道具球（高击飞值急需圣泉甘露，或近处有球）
  let chaseOrbX: number | undefined
  let chaseOrbY: number | undefined
  for (let oi = 0; oi < smash.orbs.length; oi++) {
    const orb = smash.orbs[oi]
    const od = Math.abs(orb.x - acx) + Math.abs(orb.y - (aFoot - actor.h * 0.5))
    const urgentNectar = orb.kind === 'nectar' && fighter.knockPct >= 95 && od < 560
    if (urgentNectar || od < 260) {
      chaseOrbX = orb.x
      chaseOrbY = orb.y + 24
      break
    }
  }
  if (chaseOrbX !== undefined && chaseOrbY !== undefined) {
    navigatePlatformsToward(world, fighter, chaseOrbX, chaseOrbY, input)
    return input
  }

  const isBowStance =
    actor.heroId === 'tartaglia' &&
    (actor.heroRuntime as { readonly stance?: string }).stance !== 'melee'
  // 4. 平台走位接近目标（弓态公子里程稍远，其余近战贴身）
  const prefDist = isBowStance ? 165 : 64
  if (absDy > 52 || (!actor.grounded && ty < aFoot - 8) || absDx > prefDist + 20) {
    navigatePlatformsToward(world, fighter, tx, ty, input)
  } else if (isBowStance && absDx < 78) {
    const retreatDir = -dirToTarget
    const edgeGuardX = acx + retreatDir * 50
    if (edgeGuardX >= SMASH_MAIN_ISLAND.X0 + 48 && edgeGuardX <= SMASH_MAIN_ISLAND.X1 - 48) {
      if (retreatDir > 0) input.right = true
      else input.left = true
    }
  }

  // 5. 体力限制闪避反应
  const isMaster = smash.difficulty === 'master'
  const nearEdge = acx < SMASH_MAIN_ISLAND.X0 + 80 || acx > SMASH_MAIN_ISLAND.X1 - 80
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

  // 7. 发起主动进攻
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
    const safeForDash = acx >= SMASH_MAIN_ISLAND.X0 + 95 && acx <= SMASH_MAIN_ISLAND.X1 - 95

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
        Math.random() < 0.62
      ) {
        input.skillPressed = true
        fighter.pendingCombo = ['E', 'E']
      } else {
        input.attackPressed = true
        fighter.pendingCombo = ['A', 'A']
      }
      return input
    }
    // 琴：聚怪长按 E 吹飞或三连风涡挑飞
    if ((rt.skillCd ?? 0) <= 0 && absDx <= 155 && safeForDash && Math.random() < 0.55) {
      input.skillPressed = true
      input.skillHeld = true
      fighter.skillHoldTimer = isMaster ? 0.75 : 0.42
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
  onMeleeHit: SmashMeleeHitCallback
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
          onMeleeHit(fighter, rect, hit, actor.actionState, sourceKind, hit.mult * dmgMult)
          if (hit.sp > 0) actor.sp = Math.min(actor.maxSp, actor.sp + hit.sp)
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
        SMASH_ARENA_MAP_ID,
        false,
        actor.actionState,
        actor.grounded,
        actor.knockbackTimer,
        false
      )
      const aiGroundHurtDone = isFighterGroundHurtDone(
        SMASH_ARENA_MAP_ID,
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
        if (actor.guardHitTimer <= 0) actor.trailSamples.length = 0
      }
    }
  } else {
    actor.actionTime += dt
    if (actor.trailSamples.length > 0) actor.trailSamples.length = 0
    actor.actionState = moveDir !== 0 ? 'run' : 'idle'
  }

  if (actor.bufferedInput !== '') {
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
  if (actor.knockbackTimer > 0 || st === 'hurt' || (lockActionTime && !actor.grounded)) {
    const drag = getFighterHurtDrag(SMASH_ARENA_MAP_ID, actor.grounded)
    actor.vx *= Math.max(0, 1 - dt * drag)
  } else if (kit.hooks.onStepVelocity?.(hookCtx, moveDir, u) === true) {
    // 由英雄专属钩子控制
  } else if (applyMotionVelocity(actor, moveDef, moveDir, u)) {
    // 已由招式 motion 控制
  } else if (moveDef.moveControl !== undefined) {
    const factor = actor.grounded
      ? moveDef.moveControl.groundedFactor
      : moveDef.moveControl.airFactor
    actor.vx = moveDir * actor.moveSpeed * factor
  } else if (isCombatBusy(st)) {
    actor.vx = 0
  } else {
    actor.vx = moveDir * actor.moveSpeed
    if (moveDir !== 0) actor.facing = moveDir > 0 ? 1 : -1
  }

  if (
    input.jumpPressed &&
    st !== 'ult' &&
    st !== 'burst_bow' &&
    st !== 'burst_melee' &&
    st !== 'hurt' &&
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

  // 注意：大乱斗模式不夹紧左右墙，允许直接飞出悬崖触发 KO
  actor.x += actor.vx * dt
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
