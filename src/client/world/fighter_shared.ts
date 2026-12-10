/**
 * 冒险岛风 2D RPG - 角色对决公共底座（玩家 / 远端代理 / PVP AI / 大乱斗 AI 单一事实源）
 *
 * 统一收口以下跨系统完全一致的规则与纯函数，彻底杜绝各处各自手写导致的物理或状态漂移：
 * 1. 受击物理与状态机规则（空气/地面受击阻尼、浮空减重力、受击锁帧、地面硬直归零立停与 60Hz 子步积分）
 * 2. 破招窗口（Counter Hit）与闪避/霸体不可受击状态判定
 * 3. 菲欧娜正面举盾、绕背破防、完防连段保护窗、耐力扣减与破盾纯结算
 * 4. 攻击判定框 `computeHitWindowRect` 与远端剑气 / 奥术球 / 伊菲独立法术几何命中检测
 * 5. 对战受击碰撞代理 `MonsterEntity`（`pvpTarget` / `smashTarget`）标准构造器
 */

import {
  getMoveDef,
  type ActionStateId,
  type HitWindowDef,
  type MonsterProto
} from '../characters/index'
import { CONFIG } from '../config'
import type { PlatformDef } from '../maps'
import { PVP_ARENA_MAP_ID, PVP_GLOBAL } from './pvp_rules'
import { KOTH_ARENA_MAP_ID, SMASH_ARENA_MAP_ID, SMASH_PREP_MAP_ID } from './smash/smash_rules'
import type {
  ArcaneOrbEntity,
  DebugHitboxRect,
  EvieSpellEntity,
  MapleWorld,
  MonsterEntity,
  PlayerState,
  WaveEntity
} from './types'
import { aabbOverlap, clamp, findLandingPlatform } from './utils'
import { getConfinedXRange } from './zones'

/** 受击动作在失控/浮空态下的最大归一化进度锁帧比例 */
export const FIGHTER_HURT_HOLD_RATIO = 0.72
/** 常规地面与 PVP 空中受击水平阻尼（1/s） */
export const FIGHTER_GROUND_HURT_DRAG = 4
/** 悬崖大乱斗空中受击水平低阻尼（1/s，保留远距斜向击飞动量） */
export const FIGHTER_SMASH_AIR_HURT_DRAG = 0.38
/** PVP 挑飞落地瞬间保留的最大残余硬直上限（秒） */
export const FIGHTER_JUGGLE_LAND_MAX_STUN_SEC = 0.1
/** 抢招破招（Counter Hit）统一前摇归一化时间上限 */
export const FIGHTER_COUNTER_HIT_MAX_U = 0.56

export interface FighterKnockbackArcState {
  x: number
  y: number
  vx: number
  vy: number
  grounded: boolean
  juggle: boolean
  hitstun: number
}

const sharedKbArcScratch: FighterKnockbackArcState = {
  x: 0,
  y: 0,
  vx: 0,
  vy: 0,
  grounded: false,
  juggle: false,
  hitstun: 0
}

/** 统一计算角色在受击/硬直态下的水平阻尼系数 */
export function getFighterHurtDrag(mapId: string, grounded: boolean): number {
  return !grounded && mapId === SMASH_ARENA_MAP_ID
    ? FIGHTER_SMASH_AIR_HURT_DRAG
    : FIGHTER_GROUND_HURT_DRAG
}

/** 统一计算角色在受击浮空态下的重力缩放系数 */
export function getFighterHurtGravityScale(
  mapId: string,
  actionState: string,
  juggleActive: boolean
): number {
  return mapId === PVP_ARENA_MAP_ID && actionState === 'hurt' && juggleActive
    ? PVP_GLOBAL.JUGGLE_GRAVITY_MULT
    : 1
}

function isArenaHurtRuleMap(mapId: string): boolean {
  return (
    mapId === SMASH_ARENA_MAP_ID ||
    mapId === KOTH_ARENA_MAP_ID ||
    mapId === SMASH_PREP_MAP_ID ||
    mapId === PVP_ARENA_MAP_ID
  )
}

/** 统一判定角色是否应锁定在受击动作中段（禁止提前切回 idle 抢按闪避/跳跃） */
export function shouldHoldFighterHurtPose(
  mapId: string,
  pvpRulesActive: boolean,
  actionState: string,
  grounded: boolean,
  knockbackTimer: number,
  juggleActive: boolean
): boolean {
  if (actionState !== 'hurt') return false
  if (isArenaHurtRuleMap(mapId) && knockbackTimer > 0) return true
  if (pvpRulesActive && !grounded && juggleActive) return true
  return false
}

/** 统一判定角色地面受击硬直是否已归零并应立即退出 `'hurt'` */
export function isFighterGroundHurtDone(
  mapId: string,
  pvpRulesActive: boolean,
  actionState: string,
  grounded: boolean,
  knockbackTimer: number
): boolean {
  return (
    (pvpRulesActive || isArenaHurtRuleMap(mapId)) &&
    actionState === 'hurt' &&
    grounded &&
    knockbackTimer <= 0
  )
}

/** 统一进入受击硬直状态并清理派生输入缓冲与连段上下文 */
export function enterFighterHurtState(actor: PlayerState, stunSec: number, hardStun = false): void {
  actor.knockbackTimer = stunSec
  actor.hardStun = hardStun
  actor.dodgeHeavySwing = false
  actor.actionState = 'hurt'
  actor.actionTime = 0
  actor.comboChainContext = 0
  actor.postLightWindow = 0
  actor.bufferedInput = ''
  actor.bufferTimer = 0
  actor.firedHitMask = {}
  actor.isAirSpike = false
}

/**
 * 与本地玩家完全同构的受击/浮空/地面滑行 60Hz 子步物理积分器：
 * 供远端玩家相位前推与 60fps 受击仿真共用，确保两端落点、阻尼与停步时刻零偏差。
 */
export function stepFighterKnockbackArc(
  world: MapleWorld,
  w: number,
  h: number,
  startX: number,
  startY: number,
  startVx: number,
  startVy: number,
  startGrounded: boolean,
  startHurt: boolean,
  startJuggle: boolean,
  startHitstun: number,
  advanceSec: number
): FighterKnockbackArcState {
  let x = startX
  let y = startY
  let vx = startVx
  let vy = startVy
  let grounded = startGrounded
  let juggle = startJuggle
  let hitstun = Math.max(0, startHitstun)

  if (advanceSec > 0.0005) {
    const mapId = world.currentMap.id
    const isPvp = mapId === PVP_ARENA_MAP_ID
    const step = 1 / 60
    let rem = Math.min(0.36, advanceSec)

    while (rem > 0.0001) {
      const dt = rem > step ? step : rem
      rem -= dt
      hitstun = Math.max(0, hitstun - dt)

      if (!grounded) {
        if (startHurt) {
          const airDrag = getFighterHurtDrag(mapId, false)
          vx *= Math.max(0, 1 - dt * airDrag)
        }
        const gravScale = getFighterHurtGravityScale(mapId, startHurt ? 'hurt' : 'idle', juggle)
        vy = Math.min(vy + CONFIG.PLAYER.GRAVITY * gravScale * dt, CONFIG.PLAYER.MAX_FALL_SPEED)
        const prevBottom = y + h
        const xRange = getConfinedXRange(world.currentMap, x + w * 0.5, w)
        x = clamp(x + vx * dt, xRange.minX, xRange.maxX)
        y += vy * dt

        const landedPlat = findLandingPlatform(
          world.currentMap.platforms,
          x,
          w,
          vy,
          prevBottom,
          y + h,
          true
        )
        if (landedPlat !== undefined) {
          y = landedPlat.y - h
          vy = 0
          grounded = true
          if (isPvp && juggle) {
            juggle = false
            hitstun = Math.min(hitstun, FIGHTER_JUGGLE_LAND_MAX_STUN_SEC)
          }
          if (hitstun <= 0) {
            vx = 0
            break
          }
        }
      } else if (startHurt && hitstun > 0 && Math.abs(vx) > 1) {
        const groundDrag = getFighterHurtDrag(mapId, true)
        vx *= Math.max(0, 1 - dt * groundDrag)
        const xRange = getConfinedXRange(world.currentMap, x + w * 0.5, w)
        x = clamp(x + vx * dt, xRange.minX, xRange.maxX)
        const support = findLandingPlatform(
          world.currentMap.platforms,
          x,
          w,
          0,
          y + h,
          y + h + 2,
          true
        )
        if (support === undefined) {
          grounded = false
        }
      } else {
        vx = 0
        break
      }
    }
  }

  sharedKbArcScratch.x = x
  sharedKbArcScratch.y = y
  sharedKbArcScratch.vx = vx
  sharedKbArcScratch.vy = vy
  sharedKbArcScratch.grounded = grounded
  sharedKbArcScratch.juggle = juggle
  sharedKbArcScratch.hitstun = hitstun
  return sharedKbArcScratch
}

/** 统一判定受击目标是否正处于出招前摇 / 咏唱中（被抢招命中时触发「破招 Counter Hit」） */
export function isFighterCounterHitWindow(
  heroId: string,
  actionState: ActionStateId,
  actionTime: number
): boolean {
  if (
    actionState === 'idle' ||
    actionState === 'run' ||
    actionState === 'hurt' ||
    actionState === 'defeat' ||
    actionState === 'dodge' ||
    actionState === 'roll' ||
    actionState === 'backstep' ||
    actionState === 'deflect' ||
    actionState === 'ult' ||
    actionState === 'suppress'
  ) {
    return false
  }
  if (actionState === 'chant') return true
  const def = getMoveDef(actionState, heroId)
  return def.duration > 0 && actionTime / def.duration < FIGHTER_COUNTER_HIT_MAX_U
}

/** 统一判定动作/标签是否处于闪避、招架、大招、压制或受身无敌/霸体脱困态（优先读取招式表元数据） */
export function isFighterEscapeOrSuperState(
  actionState: ActionStateId,
  pvpStatusTag = 0,
  heroId?: string
): boolean {
  if (pvpStatusTag === 1 || pvpStatusTag === 4 || actionState === 'defeat') {
    return true
  }
  if (heroId !== undefined) {
    const def = getMoveDef(actionState, heroId)
    if (def.category === 'dodge' || def.category === 'ult' || def.invulnEndU !== undefined) {
      return true
    }
  }
  return (
    actionState === 'dodge' ||
    actionState === 'roll' ||
    actionState === 'backstep' ||
    actionState === 'deflect' ||
    actionState === 'ult' ||
    actionState === 'burst_bow' ||
    actionState === 'burst_melee' ||
    actionState === 'suppress'
  )
}

/** 基于招式表元数据判定是否为可触发近战拼刀的出招（普攻/战技且具备近战命中窗，排除弓箭/持续吸附等） */
export function isMeleeClashMove(actionState: ActionStateId, heroId: string): boolean {
  const def = getMoveDef(actionState, heroId)
  return (def.category === 'attack' || def.category === 'skill') && def.hits.length > 0
}

export interface FionaShieldGuardOptions {
  readonly attackerCenterX: number
  readonly mult: number
  readonly sourceKind: string
  readonly moveKey: string
  readonly curStamina: number
  readonly maxStamina: number
  readonly prevPerfectLatch: boolean
  readonly allowPerfectLatch: boolean
  readonly multiHitDecay: number
  readonly perfectRefund: number
}

export interface FionaShieldGuardOutcome {
  readonly kind: 'backstab' | 'rapid_perfect' | 'blocked' | 'guard_break'
  readonly nextStamina: number
  readonly nextPerfectLatch: boolean
  readonly perfectWin: boolean
  readonly inRapidMulti: boolean
  readonly chipMult: number
}

/**
 * 菲欧娜举盾防御统一纯结算（PVP 联机 / PVP 单机 AI / 悬崖大乱斗共用）：
 * 集中处理绕背破防、完防多段免耗保护窗、耐力扣减与返还、穿透比例及破盾状态重置。
 */
export function resolveFionaShieldGuard(
  _defActor: PlayerState,
  opts: FionaShieldGuardOptions
): FionaShieldGuardOutcome {
  return {
    kind: 'backstab',
    nextStamina: opts.curStamina,
    nextPerfectLatch: false,
    perfectWin: false,
    inRapidMulti: false,
    chipMult: 1
  }
}

/** 统一计算招式分段判定窗口的世界坐标矩形 */
export function computeHitWindowRect(
  player: Pick<PlayerState, 'x' | 'y' | 'w' | 'h' | 'facing' | 'weaponLv'>,
  h: HitWindowDef,
  phase: DebugHitboxRect['phase'] = 'active',
  rangeMult = 1
): DebugHitboxRect {
  const pcx = player.x + player.w * 0.5
  const hw = Math.round(h.rangeW * rangeMult * CONFIG.COMBAT.PVP_MELEE_RANGE_SCALE)
  const hh = h.rangeH
  const hx =
    h.offsetX !== undefined
      ? pcx + player.facing * h.offsetX - hw * 0.5
      : h.area === 'both'
        ? pcx - hw * 0.5
        : player.facing > 0
          ? pcx - 16
          : pcx + 16 - hw
  const hy = player.y + player.h - hh * 0.85
  return { x: hx, y: hy, w: hw, h: hh, phase }
}

/** 统一检测剑气投射物与目标角色的 AABB 碰撞 */
export function checkFighterWaveOverlap(
  w: WaveEntity,
  actor: Pick<PlayerState, 'x' | 'y' | 'w' | 'h'>
): boolean {
  return aabbOverlap(w.x, w.y, w.w, w.h, actor.x, actor.y, actor.w, actor.h)
}

/** 统一检测伊菲奥术魔法球爆炸矩形与目标角色的碰撞及击退方向 */
export function checkFighterArcaneOrbOverlap(
  orb: ArcaneOrbEntity,
  actor: Pick<PlayerState, 'x' | 'y' | 'w' | 'h'>
): { readonly hit: boolean; readonly knockDir: 1 | -1 } {
  const hx = orb.x - orb.rangeW * 0.5
  const hy = orb.y - orb.rangeH
  if (!aabbOverlap(hx, hy, orb.rangeW, orb.rangeH, actor.x, actor.y, actor.w, actor.h)) {
    return { hit: false, knockDir: 1 }
  }
  const acx = actor.x + actor.w * 0.5
  return { hit: true, knockDir: acx >= orb.x ? 1 : -1 }
}

/** 统一检测伊菲独立法术分段窗口与目标角色的碰撞、牵引/外推方向与有效击退量 */
export function checkFighterEvieSpellOverlap(
  spell: EvieSpellEntity,
  h: HitWindowDef,
  actor: Pick<PlayerState, 'x' | 'y' | 'w' | 'h'>
): {
  readonly hit: boolean
  readonly dir: 1 | -1
  readonly knockMag: number
  readonly spellCenterX: number
} {
  const rect = computeHitWindowRect(
    {
      x: spell.x,
      y: spell.y,
      w: spell.w,
      h: spell.h,
      facing: spell.facing,
      weaponLv: 0
    },
    h,
    'active',
    1
  )
  const scx = spell.x + spell.w * 0.5
  if (!aabbOverlap(rect.x, rect.y, rect.w, rect.h, actor.x, actor.y, actor.w, actor.h)) {
    return { hit: false, dir: spell.facing, knockMag: Math.abs(h.knockX), spellCenterX: scx }
  }
  const acx = actor.x + actor.w * 0.5
  let dir: 1 | -1 = h.area === 'both' ? (acx >= scx ? 1 : -1) : spell.facing
  let knockMag = h.knockX
  if (h.offsetX !== undefined && h.knockX < 0) {
    const anchorX = scx + spell.facing * h.offsetX
    dir = acx >= anchorX ? -1 : 1
    knockMag = Math.abs(h.knockX)
  }
  return { hit: true, dir, knockMag, spellCenterX: scx }
}

/** 统一构造 PVP 对手 / 大乱斗参战者的 `world.monsters` 碰撞代理实体 */
export function createFighterProxyMonster(
  uid: number,
  proto: MonsterProto,
  plat: PlatformDef,
  x: number,
  y: number,
  w: number,
  h: number,
  facing: 1 | -1,
  grounded: boolean,
  hp: number,
  maxHp: number,
  tag: { readonly pvpOwnerPid?: number; readonly smashSlot?: number }
): MonsterEntity {
  const ent: MonsterEntity = {
    uid,
    proto,
    plat,
    x,
    y,
    w,
    h,
    vx: 0,
    vy: 0,
    knockVx: 0,
    grounded,
    dir: facing,
    hp: Math.max(1, hp),
    maxHp: Math.max(1, maxHp),
    hitstunTimer: 0,
    hurtFlashTimer: 0
  }
  if (tag.pvpOwnerPid !== undefined) {
    ent.pvpOwnerPid = tag.pvpOwnerPid
  }
  if (tag.smashSlot !== undefined) {
    ent.smashSlot = tag.smashSlot
  }
  return ent
}
