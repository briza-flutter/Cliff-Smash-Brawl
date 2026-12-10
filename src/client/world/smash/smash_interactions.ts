/**
 * 推崖 & 占点共享战斗交互引擎：
 * - 元素附着与反应（蒸发 / 扩散 / 结晶）
 * - 英雄互克（诺艾尔护心余晖 & 重击破盾、琴风压反射 & 合击）
 * - 立回博弈（极限闪避反击）
 * - 矿脉抢点共振晶柱敲击充能
 */

import { STAMINA_CONFIG, type HeroId } from '../../characters/index'
import { CONFIG } from '../../config'
import type { InputSnapshot, MapleWorld, PlayerState } from '../types'
import { aabbOverlap, addFloatingText, clamp } from '../utils'
import { KOTH_MATCH } from './koth_rules'
import { KOTH_ARENA_MAP_ID, SMASH_MAIN_ISLAND, SMASH_MATCH } from './smash_rules'
import type { SmashElementAura, SmashFighterState, SmashState } from './smash_types'

type AttackElem = '' | 'hydro' | 'pyro' | 'anemo' | 'geo'

function findSmashFighterBySlot(smash: SmashState, slot: number): SmashFighterState | undefined {
  for (let i = 0; i < smash.fighters.length; i++) {
    if (smash.fighters[i].slot === slot) return smash.fighters[i]
  }
  return undefined
}

function isSmashOpposing(smash: SmashState, ownerSlot: number, target: SmashFighterState): boolean {
  if (target.slot === ownerSlot || !target.alive) return false
  if (smash.matchType !== 'team') return true
  const owner = findSmashFighterBySlot(smash, ownerSlot)
  if (owner === undefined || owner.team === 'ffa') return true
  return target.team !== owner.team
}

function isSmashAllied(smash: SmashState, ownerSlot: number, target: SmashFighterState): boolean {
  if (!target.alive) return false
  if (target.slot === ownerSlot) return true
  if (smash.matchType !== 'team') return false
  const owner = findSmashFighterBySlot(smash, ownerSlot)
  if (owner === undefined || owner.team === 'ffa') return false
  return target.team === owner.team
}

export function getAttackElement(
  atkHeroId: HeroId,
  moveKey: string,
  atkActor?: PlayerState
): AttackElem {
  if (moveKey === 'item_bomb') return 'pyro'
  if (moveKey === 'item_gale') return 'anemo'
  if (atkHeroId === 'tartaglia') return 'hydro'
  if (atkHeroId === 'diluc') {
    if (
      moveKey === 'e1' ||
      moveKey === 'e2' ||
      moveKey === 'e3' ||
      moveKey === 'ult' ||
      moveKey === 'dawn_phoenix'
    ) {
      return 'pyro'
    }
    const rt = atkActor?.heroRuntime as { readonly pyroInfuseTimer?: number } | undefined
    if ((rt?.pyroInfuseTimer ?? 0) > 0 && (moveKey === 'a1' || moveKey === 'a2' || moveKey === 'a3')) {
      return 'pyro'
    }
    return ''
  }
  if (atkHeroId === 'jean') {
    if (moveKey === 'skill_blast' || moveKey === 'ult' || moveKey === 'a3') return 'anemo'
    return ''
  }
  if (atkHeroId === 'noelle') {
    if (moveKey === 'skill' || moveKey === 'ult' || moveKey === 'a3') return 'geo'
    return ''
  }
  return ''
}

export function spawnCrystalOrb(world: MapleWorld, rawX: number, rawY: number): void {
  const smash = world.smash
  let crystalCount = 0
  let firstCrystalIdx = -1
  for (let i = 0; i < smash.orbs.length; i++) {
    if (smash.orbs[i].kind === 'crystal') {
      if (firstCrystalIdx < 0) firstCrystalIdx = i
      crystalCount += 1
    }
  }
  if (crystalCount >= 2 && firstCrystalIdx >= 0) {
    smash.orbs.splice(firstCrystalIdx, 1)
  }
  const ox = clamp(rawX, 120, Math.max(240, world.currentMap.width - 120))
  const floorY = world.currentMap.platforms[0]?.y ?? 630
  const oy = clamp(rawY, 160, Math.max(200, floorY - 28))
  smash.orbs.push({
    id: smash.nextOrbId,
    kind: 'crystal',
    x: ox,
    y: oy,
    radius: SMASH_MATCH.ORB_RADIUS,
    ttl: 10.0,
    bobPhase: 0
  })
  smash.nextOrbId += 1
}

export function resolveSmashElementalReaction(
  world: MapleWorld,
  attackerSlot: number,
  atkHeroId: HeroId,
  atkActor: PlayerState | undefined,
  defender: SmashFighterState,
  defActor: PlayerState,
  moveKey: string
): number {
  const elem = getAttackElement(atkHeroId, moveKey, atkActor)
  if (elem === '') return 1

  const cx = defActor.x + defActor.w * 0.5
  const cy = defActor.y + defActor.h * 0.5
  const aura: SmashElementAura = defender.elemAura

  // 1. 蒸发：水 + 火 / 火 + 水
  if ((elem === 'pyro' && aura === 'hydro') || (elem === 'hydro' && aura === 'pyro')) {
    defender.elemAura = ''
    defender.elemAuraTimer = 0
    world.heroFields.push({
      kind: 'vaporize_burst',
      x: cx,
      y: cy,
      radius: 95,
      age: 0,
      maxAge: 0.42,
      ownerSlot: -1,
      healAccum: 0
    })
    world.hitstopTimer = Math.max(world.hitstopTimer, 0.095)
    world.shakeTimer = Math.max(world.shakeTimer, 0.15)
    world.shakeAmp = Math.max(world.shakeAmp, 6.0)
    addFloatingText(world, cx, defActor.y - 34, '★ 蒸发!', 'crit')
    for (let i = 0; i < world.smash.fighters.length; i++) {
      const f = world.smash.fighters[i]
      if (f.slot === defender.slot || !isSmashOpposing(world.smash, attackerSlot, f)) continue
      const ent = f.isPlayer ? world.player : f.actor
      if (ent === undefined) continue
      const ex = ent.x + ent.w * 0.5
      const ey = ent.y + ent.h * 0.5
      const dx = ex - cx
      const dy = ey - cy
      if (dx * dx + dy * dy <= 95 * 95) {
        ent.vx += (dx >= 0 ? 1 : -1) * 165
      }
    }
    return SMASH_MATCH.VAPORIZE_MULT
  }

  // 2. 扩散：风 + 水/火
  if (elem === 'anemo' && (aura === 'hydro' || aura === 'pyro')) {
    world.heroFields.push({
      kind: 'swirl_burst',
      x: cx,
      y: cy,
      radius: SMASH_MATCH.SWIRL_RADIUS,
      age: 0,
      maxAge: 0.42,
      ownerSlot: -1,
      healAccum: 0,
      infusedElem: aura
    })
    addFloatingText(world, cx, defActor.y - 34, '✦ 扩散!', 'sp')
    for (let i = 0; i < world.smash.fighters.length; i++) {
      const f = world.smash.fighters[i]
      if (f.slot === defender.slot || !isSmashOpposing(world.smash, attackerSlot, f)) continue
      const ent = f.isPlayer ? world.player : f.actor
      if (ent === undefined) continue
      const ex = ent.x + ent.w * 0.5
      const ey = ent.y + ent.h * 0.5
      const dx = ex - cx
      const dy = ey - cy
      if (dx * dx + dy * dy <= SMASH_MATCH.SWIRL_RADIUS * SMASH_MATCH.SWIRL_RADIUS) {
        f.elemAura = aura
        f.elemAuraTimer = SMASH_MATCH.ELEM_AURA_SEC
        ent.vx += (dx >= 0 ? 1 : -1) * 150
      }
    }
    return SMASH_MATCH.SWIRL_MULT
  }

  // 3. 结晶：岩 + 水/火 -> 掉落护盾结晶球
  if (elem === 'geo' && (aura === 'hydro' || aura === 'pyro')) {
    defender.elemAura = ''
    defender.elemAuraTimer = 0
    spawnCrystalOrb(world, cx, defActor.y - 16)
    addFloatingText(world, cx, defActor.y - 34, '◆ 元素结晶!', 'loot')
    return 1
  }

  // 4. 挂上基础水/火附着
  if (elem === 'hydro' || elem === 'pyro') {
    defender.elemAura = elem
    defender.elemAuraTimer = SMASH_MATCH.ELEM_AURA_SEC
  }
  return 1
}

export function isHeavyBreakerMove(
  moveKey: string,
  sourceKind: string,
  isAirSpike: boolean,
  isDodgeHeavy = false
): boolean {
  return (
    isAirSpike ||
    isDodgeHeavy ||
    sourceKind === 'skill' ||
    sourceKind === 'ult' ||
    moveKey === 'skill' ||
    moveKey === 'skill_hold' ||
    moveKey === 'skill_blast' ||
    moveKey === 'e1' ||
    moveKey === 'e2' ||
    moveKey === 'e3' ||
    moveKey === 'ult' ||
    moveKey === 'burst_bow' ||
    moveKey === 'burst_melee' ||
    moveKey === 'item_bomb'
  )
}

export function applyHeavyShieldBreakIfNoelle(
  world: MapleWorld,
  defActor: PlayerState,
  rawDmg: number,
  hadShieldBefore: boolean,
  isHeavy: boolean
): boolean {
  if (!hadShieldBefore || !isHeavy || defActor.heroId !== 'noelle') return false
  const nrt = defActor.heroRuntime as { shieldTimer?: number; shieldHp?: number } | undefined
  if (nrt === undefined) return false
  if ((nrt.shieldTimer ?? 0) > 0 && (nrt.shieldHp ?? 0) > 0) {
    nrt.shieldHp = (nrt.shieldHp ?? 0) - Math.max(1, rawDmg) * 1.5
    if ((nrt.shieldHp ?? 0) <= 0) {
      nrt.shieldTimer = 0
      nrt.shieldHp = 0
      world.hitstopTimer = Math.max(world.hitstopTimer, 0.13)
      world.shakeTimer = Math.max(world.shakeTimer, 0.18)
      world.shakeAmp = Math.max(world.shakeAmp, 7.5)
      addFloatingText(world, defActor.x + defActor.w * 0.5, defActor.y - 44, '✕ 重击破盾·眩晕!', 'crit')
      return true
    }
    return false
  }
  return (nrt.shieldTimer ?? 0) <= 0
}

export function applyNoelleAllyGuard(
  world: MapleWorld,
  ownerSlot: number,
  actor: PlayerState
): void {
  const acx = actor.x + actor.w * 0.5
  const acy = actor.y + actor.h * 0.5
  const r2 = SMASH_MATCH.ALLY_GUARD_RADIUS * SMASH_MATCH.ALLY_GUARD_RADIUS
  for (let i = 0; i < world.smash.fighters.length; i++) {
    const sf = world.smash.fighters[i]
    if (sf.slot === ownerSlot || !isSmashAllied(world.smash, ownerSlot, sf)) continue
    const ent = sf.isPlayer ? world.player : sf.actor
    if (ent === undefined) continue
    const dx = ent.x + ent.w * 0.5 - acx
    const dy = ent.y + ent.h * 0.5 - acy
    if (dx * dx + dy * dy <= r2) {
      sf.allyGuardTimer = Math.max(sf.allyGuardTimer, SMASH_MATCH.ALLY_GUARD_SEC)
      addFloatingText(world, ent.x + ent.w * 0.5, ent.y - 34, '◆ 护心余晖!', 'sp')
    }
  }
}

export function applySmashGaleSuction(
  world: MapleWorld,
  ownerSlot: number,
  actor: PlayerState,
  dt: number
): void {
  const smash = world.smash
  const acx = actor.x + actor.w * 0.5
  const afootY = actor.y + actor.h
  const anchorX = acx + actor.facing * 56
  const anchorY = afootY - 26

  for (let i = 0; i < smash.fighters.length; i++) {
    const sf = smash.fighters[i]
    if (!isSmashOpposing(smash, ownerSlot, sf)) continue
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
      sf.suctionHoldTimer = 0.35
      sf.suctionOwnerSlot = ownerSlot
    }
  }

  for (let i = 0; i < world.heroProjectiles.length; i++) {
    const pr = world.heroProjectiles[i]
    if (pr.reflected === true || pr.remoteVisualOnly === true) continue
    const prOwnerSlot = pr.smashOwnerSlot ?? -1
    if (prOwnerSlot === ownerSlot) continue
    if (prOwnerSlot >= 0) {
      const prOwner = findSmashFighterBySlot(smash, prOwnerSlot)
      if (prOwner !== undefined && isSmashAllied(smash, ownerSlot, prOwner)) continue
    }
    const prCx = pr.x + pr.w * 0.5
    const prCy = pr.y + pr.h * 0.5
    const pdx = prCx - acx
    if (
      pdx * actor.facing >= -18 &&
      pdx * actor.facing <= 220 &&
      Math.abs(prCy - (afootY - 36)) <= 70
    ) {
      pr.reflected = true
      pr.smashOwnerSlot = ownerSlot
      pr.hitUids = {}
      pr.age = 0
      pr.facing = actor.facing
      if (pr.kind === 'dawn_phoenix') {
        pr.vx = actor.facing * Math.max(Math.abs(pr.vx) * 0.75, 320)
        addFloatingText(world, acx + actor.facing * 42, afootY - 62, '✦ 风火反卷!', 'sp')
      } else {
        pr.vx = actor.facing * Math.max(Math.abs(pr.vx), 540)
        pr.vy = Math.min(pr.vy, -75)
        addFloatingText(world, acx + actor.facing * 42, afootY - 62, '✦ 风压反射!', 'sp')
      }
      world.playSfx('waveCast')
    }
  }
}

export function tryJustDodgeOnHit(
  world: MapleWorld,
  defender: SmashFighterState,
  defActor: PlayerState
): boolean {
  if (
    defActor.actionState === 'dodge' &&
    defActor.actionTime <= SMASH_MATCH.JUST_DODGE_WINDOW_SEC &&
    !defender.justDodgeTriggered
  ) {
    defender.justDodgeTriggered = true
    defender.justDodgeCounterTimer = SMASH_MATCH.JUST_DODGE_COUNTER_SEC
    defActor.dodgeHeavyTimer = SMASH_MATCH.DODGE_HEAVY_SEC
    defActor.stamina = Math.min(
      defActor.maxStamina,
      defActor.stamina + SMASH_MATCH.JUST_DODGE_STAMINA_REFUND
    )
    defActor.dodgeCd = 0
    world.hitstopTimer = Math.max(world.hitstopTimer, 0.11)
    world.shakeTimer = Math.max(world.shakeTimer, 0.14)
    world.shakeAmp = Math.max(world.shakeAmp, 4.8)
    const cx = defActor.x + defActor.w * 0.5
    const cy = defActor.y + defActor.h * 0.5
    world.heroFields.push({
      kind: 'just_dodge_ring',
      x: cx,
      y: cy,
      radius: 62,
      age: 0,
      maxAge: 0.36,
      ownerSlot: -1,
      healAccum: 0
    })
    addFloatingText(world, cx, defActor.y - 32, '★ 极限闪避! 反击×1.3', 'sp')
    world.playSfx('dodgeDash')
    return true
  }
  return false
}

/** 在闪避无敌帧内成功躲过攻击时，激活「闪避重击」强化窗口 */
export function tryGrantDodgeHeavyOnInvulnHit(world: MapleWorld, defActor: PlayerState): void {
  if (defActor.actionState !== 'dodge' || defActor.invulnTimer <= 0) return
  const hadBuff = (defActor.dodgeHeavyTimer ?? 0) > 0
  defActor.dodgeHeavyTimer = SMASH_MATCH.DODGE_HEAVY_SEC
  if (!hadBuff) {
    world.hitstopTimer = Math.max(world.hitstopTimer, 0.085)
    world.shakeTimer = Math.max(world.shakeTimer, 0.1)
    world.shakeAmp = Math.max(world.shakeAmp, 4.0)
    const cx = defActor.x + defActor.w * 0.5
    addFloatingText(world, cx, defActor.y - 32, '✦ 闪避重击就绪!', 'sp')
    world.playSfx('dodgeDash')
  }
}

export function hitKothPillarIfOverlap(
  world: MapleWorld,
  team: string,
  rect: { readonly x: number; readonly y: number; readonly w: number; readonly h: number }
): boolean {
  if (
    world.currentMap.id !== KOTH_ARENA_MAP_ID ||
    world.smash.arenaMode !== 'koth' ||
    (team !== 'red' && team !== 'blue')
  ) {
    return false
  }
  const k = world.smash.koth
  if (!k.pillarActive) return false
  if (!aabbOverlap(rect.x, rect.y, rect.w, rect.h, k.pillarX - 38, k.pillarY - 108, 76, 108)) {
    return false
  }
  if (k.pillarCapTeam === '' || k.pillarCapTeam === team) {
    k.pillarCapTeam = team
    k.pillarProgress = Math.min(100, k.pillarProgress + KOTH_MATCH.PILLAR_HIT_PROGRESS)
  } else {
    k.pillarProgress = Math.max(0, k.pillarProgress - KOTH_MATCH.PILLAR_HIT_PROGRESS)
    if (k.pillarProgress <= 0) {
      k.pillarCapTeam = team
    }
  }
  addFloatingText(world, k.pillarX, k.pillarY - 96, '◆ 晶柱充能!', 'sp')
  world.playSfx('hitNormal')
  return true
}

export interface ComboMitigationResult {
  readonly dmgMult: number
  readonly stunMult: number
  readonly launchVyMult: number
  readonly triggeredProtect: boolean
}

/** 2v2 集火减伤：短时间内受第 2 名不同敌人攻击时触发 0.6 倍伤害保护 */
export function evaluateMultiAttackerReduction(
  world: MapleWorld,
  defender: SmashFighterState,
  attackerSlot: number
): number {
  if (
    defender.lastAttackerSlot >= 0 &&
    defender.lastAttackerSlot !== attackerSlot &&
    world.worldTime - defender.lastHitTime <= CONFIG.COMBAT.MULTI_ATTACKER_WINDOW_SEC
  ) {
    defender.multiAttackerTimer = CONFIG.COMBAT.MULTI_ATTACKER_WINDOW_SEC
  }
  return defender.multiAttackerTimer > 0 ? CONFIG.COMBAT.MULTI_ATTACKER_DMG_MULT : 1
}

export function evaluateSmashComboProtection(
  world: MapleWorld,
  defender: SmashFighterState,
  defActor: PlayerState
): ComboMitigationResult {
  defender.comboHitsTaken += 1
  defender.comboResetTimer = SMASH_MATCH.COMBO_RESET_SEC

  if (defender.comboHitsTaken >= SMASH_MATCH.COMBO_PROTECT_HITS) {
    defender.comboHitsTaken = 0
    defender.comboResetTimer = 0
    defender.comboProtectTimer = SMASH_MATCH.COMBO_PROTECT_INVULN_SEC
    defActor.invulnTimer = Math.max(defActor.invulnTimer, SMASH_MATCH.COMBO_PROTECT_INVULN_SEC)
    return { dmgMult: 0.45, stunMult: 0, launchVyMult: 0, triggeredProtect: true }
  }
  if (defender.comboHitsTaken === 3) {
    return { dmgMult: 0.6, stunMult: 0.68, launchVyMult: 0.6, triggeredProtect: false }
  }
  if (defender.comboHitsTaken === 2) {
    return { dmgMult: 0.8, stunMult: 0.88, launchVyMult: 0.85, triggeredProtect: false }
  }
  return { dmgMult: 1, stunMult: 1, launchVyMult: 1, triggeredProtect: false }
}

export function applySmashComboProtectEscape(
  world: MapleWorld,
  defActor: PlayerState,
  knockDir: 1 | -1
): void {
  const cx = defActor.x + defActor.w * 0.5
  const cy = defActor.y + defActor.h * 0.5
  defActor.knockbackTimer = 0
  defActor.hardStun = false
  defActor.dodgeHeavySwing = false
  defActor.actionState = 'idle'
  defActor.actionTime = 0
  defActor.isAirSpike = false
  defActor.trailSamples.length = 0

  const escapeDir: 1 | -1 =
    world.smash.arenaMode === 'smash' ? (cx < SMASH_MAIN_ISLAND.CENTER_X ? 1 : -1) : knockDir
  defActor.vx = escapeDir * (world.smash.arenaMode === 'smash' ? 180 : 220)
  defActor.vy = -260
  defActor.grounded = false
  defActor.jumpsLeft = Math.max(defActor.jumpsLeft, 1)

  world.heroFields.push({
    kind: 'just_dodge_ring',
    x: cx,
    y: cy,
    radius: 72,
    age: 0,
    maxAge: 0.45,
    ownerSlot: -1,
    healAccum: 0
  })
  world.hitstopTimer = Math.max(world.hitstopTimer, 0.065)
  addFloatingText(world, cx, defActor.y - 36, '◆ 连击脱身!', 'sp')
  world.playSfx('doubleJump')
}

export function trySmashAirRecoveryDodge(
  world: MapleWorld,
  fighter: SmashFighterState,
  actor: PlayerState,
  input: InputSnapshot,
  enterDodge: () => void
): boolean {
  if (actor.actionState !== 'hurt') return false
  if (actor.hardStun === true) return false
  if (actor.grounded && fighter.comboHitsTaken < 2) return false
  if (actor.actionTime < SMASH_MATCH.AIR_RECOVER_MIN_HURT_SEC && fighter.comboHitsTaken < 2) {
    return false
  }
  const cx = actor.x + actor.w * 0.5
  if (fighter.airRecoverCdTimer > 0) {
    if (fighter.isPlayer) {
      world.playSfx('uiError')
      addFloatingText(
        world,
        cx,
        actor.y - 36,
        `脱离冷却 ${fighter.airRecoverCdTimer.toFixed(1)}s`,
        'info'
      )
    }
    return true
  }
  if (actor.stamina < STAMINA_CONFIG.DODGE_COST) {
    if (fighter.isPlayer) {
      world.playSfx('uiError')
      addFloatingText(world, cx, actor.y - 36, '体力不足', 'info')
    }
    return true
  }

  let recoverDir: 1 | -1
  if (input.left && !input.right) recoverDir = -1
  else if (input.right && !input.left) recoverDir = 1
  else if (world.smash.arenaMode === 'smash') {
    recoverDir = cx < SMASH_MAIN_ISLAND.CENTER_X ? 1 : -1
  } else {
    recoverDir = actor.facing
  }

  actor.facing = recoverDir
  actor.knockbackTimer = 0
  actor.hardStun = false
  actor.isAirSpike = false
  fighter.comboHitsTaken = 0
  fighter.comboResetTimer = 0
  fighter.airRecoverCdTimer = SMASH_MATCH.AIR_RECOVER_CD_SEC

  enterDodge()

  actor.invulnTimer = Math.max(actor.invulnTimer, SMASH_MATCH.AIR_RECOVER_INVULN_SEC)
  actor.vy = SMASH_MATCH.AIR_RECOVER_UP_VY
  actor.vx = recoverDir * 520
  actor.grounded = false
  actor.jumpsLeft = Math.max(actor.jumpsLeft, 1)

  world.heroFields.push({
    kind: 'just_dodge_ring',
    x: cx,
    y: actor.y + actor.h * 0.5,
    radius: 58,
    age: 0,
    maxAge: 0.34,
    ownerSlot: -1,
    healAccum: 0
  })
  addFloatingText(world, cx, actor.y - 34, '★ 脱离闪避!', 'sp')
  return true
}
