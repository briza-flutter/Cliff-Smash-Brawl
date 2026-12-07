/**
 * 决斗竞技场 1v1 对练 AI 运行时（可自选英雄 + 入门 / 精通双难度）
 */

import {
  getHeroKit,
  getMoveDef,
  isHeroId,
  STAMINA_CONFIG,
  type ActionInputKind,
  type ActionStateId,
  type HeroHookContext,
  type HeroId,
  type SpawnHeroFieldSpec,
  type SpawnHeroProjectileSpec
} from '../characters/index'
import { CONFIG } from '../config'
import {
  applyEnterComboWindows,
  defaultAttackTarget,
  defaultCanCancel,
  isCombatBusy
} from './action_rules'
import {
  computeHitWindowRect,
  enterFighterHurtState,
  FIGHTER_HURT_HOLD_RATIO,
  getFighterHurtDrag,
  isFighterGroundHurtDone,
  shouldHoldFighterHurtPose
} from './fighter_shared'
import {
  computePvpDamage,
  computePvpGuardDrain,
  computePvpHitstun,
  computePvpKnockSpeed,
  computePvpLaunchVy,
  computePvpVerticalHit,
  getPvpDodgeStaminaCost,
  isPvpAiBehavior,
  PVP_GLOBAL
} from './pvp_rules'
import {
  createAiActorPlaceholder,
  findDummyEntity,
  knockDownDummy,
  landDummyDamage,
  resetDummyComboState
} from './pvp'
import type {
  DebugHitboxRect,
  InputSnapshot,
  MapleWorld,
  MonsterEntity,
  PlayerState,
  PvpAiHooks,
  WorldContext
} from './types'
import { addFloatingText, clamp, findLandingPlatform } from './utils'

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

function tagSpawnedAiEntities(
  world: MapleWorld,
  wStart: number,
  pStart: number,
  fStart: number
): void {
  for (let i = wStart; i < world.waves.length; i++) world.waves[i].pvpAiOwned = true
  for (let i = pStart; i < world.heroProjectiles.length; i++) world.heroProjectiles[i].pvpAiOwned = true
  for (let i = fStart; i < world.heroFields.length; i++) world.heroFields[i].ownerSlot = 1
}

function enterAiActionState(
  world: MapleWorld,
  actor: PlayerState,
  state: ActionStateId,
  input: InputSnapshot
): void {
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
    const cost = getPvpDodgeStaminaCost(actor.heroId, state)
    actor.stamina = Math.max(0, actor.stamina - cost)
    actor.staminaRegenDelay = STAMINA_CONFIG.REGEN_DELAY_SEC
    if (kit.behavior.dodge.initInvulnSec > 0) {
      actor.invulnTimer = Math.max(actor.invulnTimer, kit.behavior.dodge.initInvulnSec)
    }
  } else if (state === 'ult') {
    actor.invulnTimer = Math.max(actor.invulnTimer, 0.25)
  }
  if (def.enterHopVy !== undefined && (def.enterHopGroundedOnly === false || actor.grounded)) {
    actor.vy = def.enterHopVy
    actor.grounded = false
  }
  const wStart = world.waves.length
  const pStart = world.heroProjectiles.length
  const fStart = world.heroFields.length
  kit.hooks.onEnterAction?.(buildAiHookContext(world, actor), state, input)
  tagSpawnedAiEntities(world, wStart, pStart, fStart)
}

function buildAiHookContext(world: MapleWorld, actor: PlayerState): HeroHookContext {
  return {
    world,
    player: actor,
    uiBlocking: false,
    enterAction: (state, input) => enterAiActionState(world, actor, state, input),
    canCancel: (kind: ActionInputKind) => defaultCanCancel(actor, getHeroKit(actor.heroId), kind),
    playSfx: (key) => world.playSfx(key),
    floatText: (text, kind, offsetY = -26) =>
      addFloatingText(world, actor.x + actor.w * 0.5, actor.y + offsetY, text, kind),
    recalcStats: () => { },
    getPlaybackScale: () => actor.atkSpeed,
    isCombatBusy: () => isCombatBusy(actor.actionState),
    hasSameMapPeers: () => false,
    spawnHeroProjectile: (spec: SpawnHeroProjectileSpec) => {
      world.heroProjectiles.push({
        ...spec,
        age: 0,
        hitTick: 0,
        hitUids: {},
        pvpAiOwned: true
      })
    },
    spawnHeroField: (spec: SpawnHeroFieldSpec) => {
      world.heroFields.push({
        ...spec,
        age: 0,
        ownerSlot: 1,
        healAccum: 0
      })
    },
    applyGaleSuction: () => { }
  }
}

function hitPlayerFromAi(
  ctx: WorldContext,
  aiActor: PlayerState,
  dmgMult: number,
  moveKey: string,
  sourceKind: string,
  knockDir: 1 | -1,
  knockSpeed: number,
  launchVy: number,
  hitStun: number,
  guardBreak = false
): boolean {
  const { world } = ctx
  const p = world.player
  const v = world.pvp.victim
  if (p.invulnTimer > 0 || v.protectTimer > 0 || world.playerDead) return false

  const res = computePvpDamage(
    { atk: aiActor.atk, crit: aiActor.crit, critMult: aiActor.critMult, atkCapBonus: aiActor.atkCapBonus, heroId: aiActor.heroId as HeroId },
    { def: p.def, critResist: p.critResist, heroId: p.heroId as HeroId },
    dmgMult,
    moveKey,
    false
  )

  p.hurtBlinkTimer = 0.14
  addFloatingText(world, p.x + p.w * 0.5, p.y + 6, res.isCrit ? `${res.dmg}!` : `${res.dmg}`, res.isCrit ? 'crit' : 'playerHit')
  p.hp = Math.max(1, p.hp - res.dmg)
  v.comboHitsTaken += 1
  v.comboDmg += res.dmg
  v.comboGraceTimer = PVP_GLOBAL.COMBO_GRACE_SEC
  const stun = computePvpHitstun(aiActor.heroId, moveKey, hitStun)
  v.comboStun += stun

  if (v.comboDmg >= p.maxHp * PVP_GLOBAL.COMBO_DMG_CAP_RATIO || v.comboStun >= PVP_GLOBAL.COMBO_STUN_CAP_SEC) {
    v.protectTimer = Math.max(v.protectTimer, PVP_GLOBAL.PROTECT_INVULN_SEC)
    v.comboHitsTaken = 0
    v.comboDmg = 0
    v.comboStun = 0
    v.juggleActive = false
    v.juggleHits = 0
  } else {
    const kSpd = computePvpKnockSpeed(aiActor.heroId, moveKey, knockSpeed, sourceKind, launchVy, !p.grounded)
    const lVy = computePvpLaunchVy(aiActor.heroId, moveKey, launchVy)
    enterFighterHurtState(p, stun)
    p.vx = knockDir * kSpd
    const vRes = computePvpVerticalHit(!p.grounded, v.juggleActive, v.juggleHits, lVy, guardBreak)
    if (vRes.applyVy) {
      p.vy = vRes.vy
      p.grounded = false
      v.juggleActive = vRes.juggleActive
      v.juggleHits = vRes.juggleHits
    }
  }
  return true
}

function stepAiComboAndHits(ctx: WorldContext, actor: PlayerState, dt: number): void {
  const { world } = ctx
  const kit = getHeroKit(actor.heroId)
  const p = world.player
  const pcx = p.x + p.w * 0.5
  const acx = actor.x + actor.w * 0.5
  const move = getMoveDef(actor.actionState, actor.heroId)
  const wStart = world.waves.length
  const pStart = world.heroProjectiles.length
  const fStart = world.heroFields.length
  const hookCtx = buildAiHookContext(world, actor)

  if (isCombatBusy(actor.actionState)) {
    const actionDt = dt * actor.atkSpeed
    actor.actionTime += actionDt
    const dur = Math.max(0.05, move.duration)
    const u = actor.actionTime / dur
    const hits = move.hits
    for (let i = 0; i < hits.length; i++) {
      const h = hits[i]
      if (actor.firedHitMask[i] !== true && u >= h.at) {
        actor.firedHitMask[i] = true
        const rect: DebugHitboxRect = computeHitWindowRect(actor, h, 'active')
        if (rect.x < p.x + p.w && rect.x + rect.w > p.x && rect.y < p.y + p.h && rect.y + rect.h > p.y) {
          const dir: 1 | -1 = pcx >= acx ? 1 : -1
          hitPlayerFromAi(ctx, actor, h.mult, actor.actionState, 'heavy', dir, h.knockX, h.launchY, h.hitstun, false)
        }
      }
    }
    const stepRes = kit.hooks.onStepActiveMove?.(hookCtx, dt, actionDt, createEmptyInput())
    if (stepRes === 'ended_early' || actor.actionTime >= dur) {
      actor.actionState = 'idle'
      actor.actionTime = 0
    }
  }
  tagSpawnedAiEntities(world, wStart, pStart, fStart)
}

function stepAiDecisionAndPhysics(ctx: WorldContext, actor: PlayerState, m: MonsterEntity, dt: number): void {
  const { world } = ctx
  const ai = world.pvp.ai
  const p = world.player
  const isMaster = ai.difficulty === 'master'
  const pcx = p.x + p.w * 0.5
  const acx = actor.x + actor.w * 0.5
  const dx = pcx - acx
  const absDx = Math.abs(dx)
  const dy = (p.y + p.h) - (actor.y + actor.h)

  if (actor.hurtBlinkTimer > 0) actor.hurtBlinkTimer = Math.max(0, actor.hurtBlinkTimer - dt)
  if (actor.invulnTimer > 0) actor.invulnTimer = Math.max(0, actor.invulnTimer - dt)
  if (actor.riptideTimer > 0) actor.riptideTimer = Math.max(0, actor.riptideTimer - dt)
  if (actor.staminaRegenDelay > 0) actor.staminaRegenDelay = Math.max(0, actor.staminaRegenDelay - dt)
  else actor.stamina = Math.min(actor.maxStamina, actor.stamina + STAMINA_CONFIG.REGEN_PER_SEC * dt)
  actor.sp = Math.min(actor.maxSp, actor.sp + 2.5 * dt)
  getHeroKit(actor.heroId).hooks.onUpdate?.(buildAiHookContext(world, actor), dt, createEmptyInput())

  if (actor.knockbackTimer > 0) {
    actor.knockbackTimer = Math.max(0, actor.knockbackTimer - dt)
    if (
      actor.grounded &&
      isFighterGroundHurtDone(world.currentMap.id, true, actor.actionState, actor.grounded, actor.knockbackTimer) &&
      !shouldHoldFighterHurtPose(world.currentMap.id, true, actor.actionState, actor.grounded, actor.knockbackTimer, false)
    ) {
      actor.actionState = 'idle'
    }
  } else if (!isCombatBusy(actor.actionState)) {
    actor.facing = dx >= 0 ? 1 : -1
    ai.thinkTimer = Math.max(0, ai.thinkTimer - dt)
    ai.atkCdTimer = Math.max(0, ai.atkCdTimer - dt)
    ai.jumpCdTimer = Math.max(0, ai.jumpCdTimer - dt)
    ai.evadeCdTimer = Math.max(0, ai.evadeCdTimer - dt)

    const input = createEmptyInput()
    const desiredDist = actor.heroId === 'tartaglia' ? 160 : 62
    if (absDx > desiredDist + 16) {
      if (dx > 0) input.right = true
      else input.left = true
    } else if (isMaster && absDx < desiredDist - 26 && actor.heroId === 'tartaglia') {
      if (dx > 0) input.left = true
      else input.right = true
    }

    if (isMaster && dy < -70 && actor.grounded && ai.jumpCdTimer <= 0) {
      input.jumpPressed = true
      ai.jumpCdTimer = 0.85
    }

    if (ai.atkCdTimer <= 0 && absDx <= (actor.heroId === 'tartaglia' ? 210 : 72) && Math.abs(dy) < 95) {
      const hookCtx = buildAiHookContext(world, actor)
      const kit = getHeroKit(actor.heroId)
      const roll = Math.random()
      if (isMaster && actor.sp >= 100 && roll < 0.16) {
        input.ultPressed = true
        if (kit.hooks.onTryInput?.(hookCtx, 'Q', input) !== true) {
          enterAiActionState(world, actor, 'ult', input)
        }
        ai.atkCdTimer = 0.9
      } else if (actor.sp >= 25 && roll < (isMaster ? 0.38 : 0.2)) {
        input.skillPressed = true
        if (kit.hooks.onTryInput?.(hookCtx, 'E', input) !== true) {
          enterAiActionState(world, actor, 'skill', input)
        }
        ai.atkCdTimer = isMaster ? 0.6 : 1.05
      } else {
        input.attackPressed = true
        if (kit.hooks.onDispatchAction?.(hookCtx, 'A', input) !== true) {
          enterAiActionState(world, actor, defaultAttackTarget(actor), input)
        }
        ai.atkCdTimer = isMaster ? 0.32 : 0.65
      }
    }

    if (!isCombatBusy(actor.actionState)) {
      if (input.left) {
        actor.vx = -actor.moveSpeed * (isMaster ? 0.96 : 0.75)
        actor.actionState = actor.grounded ? 'run' : 'jump'
      } else if (input.right) {
        actor.vx = actor.moveSpeed * (isMaster ? 0.96 : 0.75)
        actor.actionState = actor.grounded ? 'run' : 'jump'
      } else {
        actor.vx = 0
        if (actor.grounded) actor.actionState = 'idle'
      }
      if (input.jumpPressed && actor.jumpsLeft > 0) {
        actor.vy = -480
        actor.grounded = false
        actor.jumpsLeft -= 1
      }
    }
  }

  stepAiComboAndHits(ctx, actor, dt)

  const prevBottom = actor.y + actor.h
  if (actor.knockbackTimer > 0) {
    const drag = getFighterHurtDrag(world.currentMap.id, actor.grounded)
    actor.vx *= Math.pow(0.001, dt * (drag * 0.12))
  }
  actor.x += actor.vx * dt
  actor.x = clamp(actor.x, 12, world.currentMap.width - actor.w - 12)
  if (!actor.grounded) {
    actor.vy = Math.min(CONFIG.PLAYER.MAX_FALL_SPEED, actor.vy + CONFIG.PLAYER.GRAVITY * dt)
    actor.y += actor.vy * dt
    const plat = findLandingPlatform(world.currentMap.platforms, actor.x, actor.w, actor.vy, prevBottom, actor.y + actor.h, false)
    if (plat !== undefined) {
      actor.y = plat.y - actor.h
      actor.vy = 0
      actor.grounded = true
      actor.jumpsLeft = 2
    }
  }

  m.x = actor.x
  m.y = actor.y
  m.vx = actor.vx
  m.vy = actor.vy
  m.grounded = actor.grounded
  m.dir = actor.facing
  m.hitstunTimer = actor.knockbackTimer
  m.hurtFlashTimer = actor.hurtBlinkTimer
}

export function pvpCheckAiProjectileHit(
  ctx: WorldContext,
  pr: import('./types').HeroProjectileEntity
): boolean {
  const { world } = ctx
  const p = world.player
  if (pr.hitUids[-1]) return false
  if (pr.x < p.x + p.w && pr.x + pr.w > p.x && pr.y < p.y + p.h && pr.y + pr.h > p.y) {
    pr.hitUids[-1] = true
    if (pr.applyRiptide === true) {
      p.riptideTimer = 10
      addFloatingText(world, p.x + p.w * 0.5, p.y - 14, '断流', 'sp')
    }
    hitPlayerFromAi(
      ctx,
      world.pvp.ai.actor,
      pr.mult,
      pr.kind,
      'skill',
      pr.facing,
      pr.knockX,
      pr.launchY,
      pr.hitstun,
      false
    )
    return pr.multiHitInterval === undefined
  }
  return false
}

export function createPvpAiHooks(): PvpAiHooks {
  return {
    syncFromDummy(ctx) {
      const { world } = ctx
      const ai = world.pvp.ai
      const m = findDummyEntity(world)
      const isAi = isPvpAiBehavior(world.pvp.dummy.behavior)
      ai.active = isAi && m !== undefined
      if (!ai.active || m === undefined) {
        return
      }
      const hid: HeroId = isHeroId(ai.heroId) ? ai.heroId : 'noelle'
      const fresh = createAiActorPlaceholder(hid)
      fresh.x = m.x
      fresh.y = m.y
        ; (ai as { actor: PlayerState }).actor = fresh
      ai.difficulty = world.pvp.dummy.behavior === 'ai_master' ? 'master' : 'entry'
      ai.thinkTimer = 0.2
      ai.atkCdTimer = 0.5
    },
    stepAi(ctx, dt) {
      const { world } = ctx
      if (world.pvp.phase !== 'training' || !world.pvp.ai.active) return
      const m = findDummyEntity(world)
      if (m === undefined) return
      stepAiDecisionAndPhysics(ctx, world.pvp.ai.actor, m, dt)
    },
    onProxyHit(ctx, mult, knockX, knockDir, launchY, hitstunSec, sourceKind, srcKey, forceCrit) {
      const { world } = ctx
      const actor = world.pvp.ai.actor
      const m = findDummyEntity(world)
      const d = world.pvp.dummy
      if (m === undefined || d.protectTimer > 0) return 0
      const p = world.player
      const dmgRes = computePvpDamage(
        { atk: p.atk, crit: p.crit, critMult: p.critMult, atkCapBonus: p.atkCapBonus, heroId: p.heroId as HeroId },
        { def: actor.def, critResist: actor.critResist, heroId: actor.heroId as HeroId },
        mult,
        srcKey,
        forceCrit
      )
      const killed = landDummyDamage(ctx, m, dmgRes.dmg, dmgRes.isCrit, srcKey)
      actor.hp = m.hp
      if (killed) {
        resetDummyComboState(world)
      } else {
        d.comboHitsTaken += 1
        d.comboDmg += dmgRes.dmg
        d.comboGraceTimer = PVP_GLOBAL.COMBO_GRACE_SEC
        const stun = computePvpHitstun(p.heroId, srcKey, hitstunSec)
        d.comboStun += stun
        if (d.comboDmg >= actor.maxHp * PVP_GLOBAL.COMBO_DMG_CAP_RATIO || d.comboStun >= PVP_GLOBAL.COMBO_STUN_CAP_SEC) {
          knockDownDummy(world, m)
        } else {
          const kSpd = computePvpKnockSpeed(p.heroId, srcKey, knockX, sourceKind, launchY, !actor.grounded)
          const lVy = computePvpLaunchVy(p.heroId, srcKey, launchY)
          enterFighterHurtState(actor, stun)
          actor.vx = knockDir * kSpd
          const vRes = computePvpVerticalHit(!actor.grounded, d.juggleActive, d.juggleHits, lVy, false)
          if (vRes.applyVy) {
            actor.vy = vRes.vy
            actor.grounded = false
            d.juggleActive = vRes.juggleActive
            d.juggleHits = vRes.juggleHits
          }
        }
      }
      return killed ? 2 : 0
    },
    checkAiWaveHit(ctx, w) {
      const { world } = ctx
      const actor = world.pvp.ai.actor
      const p = world.player
      if (w.x < p.x + p.w && w.x + w.w > p.x && w.y < p.y + p.h && w.y + w.h > p.y) {
        w.pvpAiHit = true
        hitPlayerFromAi(ctx, actor, w.mult, 'wave', 'wave', w.facing, 140, -140, 0.28)
      }
    },
    checkAiOrbHit() { },
    checkAiSpellHit() { }
  }
}
