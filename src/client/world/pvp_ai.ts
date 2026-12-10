/**
 * 决斗竞技场（pvp_arena）训练与 AI 对练运行时
 *
 * 完全复用占点模式（KOTH）的英雄 AI 决策、受击结算、元素反应、
 * 极限闪避、脱离闪避与 5 击连击保护，确保红门训练体验与正式占点完全一致。
 */

import { getHeroKit, getHeroProto, getMoveDef, isHeroId, STAMINA_CONFIG, type HeroId } from '../characters/index'
import { CONFIG } from '../config'
import {
  getFighterHurtDrag,
  isFighterGroundHurtDone,
  shouldHoldFighterHurtPose
} from './fighter_shared'
import { findDummyEntity, recordPvpTrainingHit, resetDummyComboState } from './pvp'
import { computePvpGuardDrain, isPvpAiBehavior, PVP_GLOBAL } from './pvp_rules'
import { KOTH_ARENA_MAP_ID } from './smash/smash_rules'
import { stepSmashAiFighter } from './smash/smash_ai'
import {
  createSmashAiActor,
  createSmashFighterEntry,
  resolveSmashAiMeleeHit,
  stepFighterOutOfCombatHeal,
  stepLocalPlayerProtection,
  stepLocalSpringAndOrbs,
  stepSmashFighterStatusTimers,
  syncSmashProxies
} from './smash/smash_runtime'
import type { SmashFighterState } from './smash/smash_types'
import type { MapleWorld, PlayerState, PvpAiHooks, WorldContext } from './types'
import { addFloatingText, clamp, findLandingPlatform, pushCombatVfx } from './utils'

const PVP_DUEL_KO_DELAY_SEC = 1.6

function resetTrainingFighterCombatState(
  f: SmashFighterState,
  actor: PlayerState,
  resetResources = true
): void {
  f.alive = true
  f.respawnInvulnTimer = 0
  f.lastAttackerSlot = -1
  f.lastHitTime = -100
  f.outOfCombatHealAccum = 0
  f.galeBuffTimer = 0
  f.nectarBuffTimer = 0
  f.heldOrb = ''
  f.guardStamina = PVP_GLOBAL.GUARD.MAX_STAMINA
  f.guardRegenDelay = 0
  f.guardBrokenTimer = 0
  f.dodgeChainCount = 0
  f.dodgeChainResetTimer = 0
  f.riptideTimer = 0
  f.elemAura = ''
  f.elemAuraTimer = 0
  f.crystalShield = 0
  f.crystalShieldTimer = 0
  f.allyGuardTimer = 0
  f.suctionHoldTimer = 0
  f.suctionOwnerSlot = -1
  f.justDodgeCounterTimer = 0
  f.justDodgeTriggered = false
  f.clashCdTimer = 0
  f.comboHitsTaken = 0
  f.comboResetTimer = 0
  f.comboProtectTimer = 0
  f.airRecoverCdTimer = 0

  actor.hp = actor.maxHp
  actor.vx = 0
  actor.vy = 0
  actor.knockbackTimer = 0
  actor.hardStun = false
  actor.hurtBlinkTimer = 0
  actor.guardBlockCd = 0
  actor.guardHitTimer = 0
  actor.attackCd = 0
  actor.suppressCdTimer = 0
  actor.actionState = 'idle'
  actor.actionTime = 0
  actor.riptideTimer = 0
  actor.comboChainContext = 0
  actor.postLightWindow = 0
  actor.bufferedInput = ''
  actor.bufferTimer = 0
  actor.firedHitMask = {}
  actor.trailSamples.length = 0
  actor.stamina = actor.maxStamina
  actor.staminaRegenDelay = 0
  actor.dodgeCd = 0
  actor.dodgeHeavyTimer = 0
  actor.dodgeHeavySwing = false
  if (resetResources) {
    actor.sp = 60
    actor.heroRuntime = getHeroKit(actor.heroId).hooks.createRuntimeState()
  }
}

function stepKoActorPhysics(world: MapleWorld, actor: PlayerState, isDead: boolean, dt: number): void {
  actor.vx = 0
  actor.invulnTimer = 0
  actor.hurtBlinkTimer = 0
  actor.knockbackTimer = 0
  actor.trailSamples.length = 0
  if (isDead) {
    const defeatDur = getMoveDef('defeat', actor.heroId).duration
    if (actor.actionState !== 'defeat') {
      actor.actionState = 'defeat'
      actor.actionTime = 0
    } else {
      actor.actionTime = Math.min(defeatDur, actor.actionTime + dt)
    }
  } else if (actor.actionState !== 'idle') {
    actor.actionState = 'idle'
    actor.actionTime = 0
  }

  if (!actor.grounded) {
    const prevBottom = actor.y + actor.h
    actor.vy = Math.min(CONFIG.PLAYER.MAX_FALL_SPEED, actor.vy + CONFIG.PLAYER.GRAVITY * dt)
    actor.y += actor.vy * dt
    const plat = findLandingPlatform(
      world.currentMap.platforms,
      actor.x,
      actor.w,
      actor.vy,
      prevBottom,
      actor.y + actor.h,
      true
    )
    if (plat !== undefined) {
      actor.y = plat.y - actor.h
      actor.vy = 0
      actor.grounded = true
      actor.standingOneWay = plat.oneWay
      actor.jumpsLeft = 2
    }
  }
}

function restartPvpDuelRound(ctx: WorldContext): void {
  const { world } = ctx
  const pFighter = world.smash.fighters[0]
  const aiFighter = world.smash.fighters[1]

  const spawn = world.currentMap.defaultSpawn
  world.player.x = spawn.x - world.player.w * 0.5
  world.player.y = spawn.groundY - world.player.h
  world.player.facing = 1
  world.player.grounded = true
  world.player.standingOneWay = false
  world.player.jumpsLeft = 2
  world.player.dropThroughTimer = 0
  if (pFighter !== undefined) {
    resetTrainingFighterCombatState(pFighter, world.player, true)
    world.player.invulnTimer = 0.5
  }

  const m = findDummyEntity(world)
  if (aiFighter !== undefined && aiFighter.actor !== undefined) {
    const aiActor = aiFighter.actor
    const floorY = world.currentMap.platforms[0]?.y ?? 600
    const homeX = clamp(world.pvp.dummy.homeX, 80, world.currentMap.width - 80)
    aiActor.x = homeX - aiActor.w * 0.5
    aiActor.y = floorY - aiActor.h
    aiActor.facing = -1
    aiActor.grounded = true
    aiActor.standingOneWay = false
    aiActor.jumpsLeft = 2
    aiActor.dropThroughTimer = 0
    resetTrainingFighterCombatState(aiFighter, aiActor, true)
    aiActor.invulnTimer = 0.5
    if (m !== undefined) {
      m.x = aiActor.x
      m.y = aiActor.y
      m.hp = aiActor.hp
      m.maxHp = aiActor.maxHp
      m.hurtFlashTimer = 0
      m.hitstunTimer = 0
    }
  }

  world.pvp.ai.playerKoTimer = 0
  world.pvp.ai.thinkTimer = 0.35
  world.pvp.ai.atkCdTimer = 0.6
  world.pvp.ai.guardHoldTimer = 0
  world.pvp.ai.chantHoldTimer = 0
  world.pvp.ai.chantTargetStage = 0
  world.pvp.ai.pendingCombo = []
  world.pvp.ai.dodgeChainCount = 0
  world.pvp.ai.dodgeChainResetTimer = 0
  world.pvp.ai.evadeCdTimer = 0

  world.waves = []
  world.heroProjectiles = []
  world.heroFields = []
  world.smash.orbs = []
  world.smash.springs = []

  resetDummyComboState(world)
  world.pvp.dummy.lifeStartAt = -1
  world.pvp.dummy.guardStamina = aiFighter?.guardStamina ?? PVP_GLOBAL.GUARD.MAX_STAMINA
  world.pvp.dummy.guardBrokenTimer = 0
  syncSmashProxies(ctx)
  world.showToast('★ 新一局开始!', 'info', 1.5)
}

function pinTrainingDummyInPlace(world: MapleWorld, actor: PlayerState): void {
  const floorY = world.currentMap.platforms[0]?.y ?? 600
  const homeX = clamp(world.pvp.dummy.homeX, 80, world.currentMap.width - 80)
  const pcx = world.player.x + world.player.w * 0.5
  actor.x = homeX - actor.w * 0.5
  actor.y = floorY - actor.h
  actor.vx = 0
  actor.vy = 0
  actor.grounded = true
  actor.standingOneWay = false
  actor.knockbackTimer = 0
  actor.actionState = 'idle'
  actor.actionTime = 0
  actor.trailSamples.length = 0
  actor.facing = pcx < homeX ? -1 : 1
}

function stepPassiveDummyPhysics(world: MapleWorld, aiActor: PlayerState, dt: number): void {
  aiActor.invulnTimer = Math.max(0, aiActor.invulnTimer - dt)
  aiActor.hurtBlinkTimer = Math.max(0, aiActor.hurtBlinkTimer - dt)
  aiActor.knockbackTimer = Math.max(0, aiActor.knockbackTimer - dt)

  const behavior = world.pvp.dummy.behavior
  if (behavior === 'stand' || behavior === 'guard') {
    pinTrainingDummyInPlace(world, aiActor)
    return
  }

  // react 模式：完全遵循 KOTH 的受击击退、空中阻尼与平台落地恢复规则
  if (aiActor.knockbackTimer > 0 || aiActor.actionState === 'hurt') {
    const drag = getFighterHurtDrag(KOTH_ARENA_MAP_ID, aiActor.grounded)
    aiActor.vx *= Math.max(0, 1 - dt * drag)
    if (Math.abs(aiActor.vx) < 2) aiActor.vx = 0
  } else {
    aiActor.vx = 0
    aiActor.facing = world.player.x + world.player.w * 0.5 < aiActor.x + aiActor.w * 0.5 ? -1 : 1
  }

  const prevBottom = aiActor.y + aiActor.h
  if (!aiActor.grounded || Math.abs(aiActor.vx) > 0.5) {
    aiActor.x = clamp(aiActor.x + aiActor.vx * dt, 24, world.currentMap.width - aiActor.w - 24)
  }
  if (!aiActor.grounded) {
    aiActor.vy = Math.min(CONFIG.PLAYER.MAX_FALL_SPEED, aiActor.vy + CONFIG.PLAYER.GRAVITY * dt)
    aiActor.y += aiActor.vy * dt
    const plat = findLandingPlatform(
      world.currentMap.platforms,
      aiActor.x,
      aiActor.w,
      aiActor.vy,
      prevBottom,
      aiActor.y + aiActor.h,
      true
    )
    if (plat !== undefined) {
      aiActor.y = plat.y - aiActor.h
      aiActor.vy = 0
      aiActor.grounded = true
      aiActor.standingOneWay = plat.oneWay
      aiActor.jumpsLeft = 2
    }
  } else {
    const support = findLandingPlatform(
      world.currentMap.platforms,
      aiActor.x,
      aiActor.w,
      0,
      aiActor.y + aiActor.h,
      aiActor.y + aiActor.h + 2,
      true
    )
    if (support === undefined) {
      aiActor.grounded = false
    }
  }

  if (
    aiActor.grounded &&
    isFighterGroundHurtDone(KOTH_ARENA_MAP_ID, false, aiActor.actionState, aiActor.grounded, aiActor.knockbackTimer) &&
    !shouldHoldFighterHurtPose(
      KOTH_ARENA_MAP_ID,
      false,
      aiActor.actionState,
      aiActor.grounded,
      aiActor.knockbackTimer,
      false
    )
  ) {
    aiActor.actionState = 'idle'
    aiActor.actionTime = 0
    aiActor.hardStun = false
  }
}

function syncDummyTrainingState(ctx: WorldContext): void {
  const { world } = ctx
  const ai = world.pvp.ai
  const smash = world.smash
  const m = findDummyEntity(world)
  const behavior = world.pvp.dummy.behavior
  const isAi = isPvpAiBehavior(behavior)
  ai.active = isAi && m !== undefined
  if (m === undefined) {
    smash.fighters = []
    return
  }

  const rawTargetHero = isAi ? ai.heroId : world.pvp.dummy.heroId
  const targetHero: HeroId = isHeroId(rawTargetHero) ? rawTargetHero : 'noelle'
  const pHero: HeroId = isHeroId(world.player.heroId) ? world.player.heroId : 'tartaglia'

  world.waves = []
  world.heroProjectiles = []
  world.heroFields = []

  smash.phase = 'none'
  smash.arenaMode = 'koth'
  smash.matchType = 'team'
  smash.difficulty = behavior === 'ai_master' ? 'master' : 'entry'
  smash.springs = []
  smash.orbs = []
  smash.koth.pillarActive = false

  const aiActor = createSmashAiActor(targetHero, m.x + m.w * 0.5, m.y + m.h, -1)
  aiActor.standingOneWay = false
  aiActor.sp = 60
  ;(ai as { actor: PlayerState }).actor = aiActor
  ai.difficulty = smash.difficulty
  ai.lastDummyBehavior =
    behavior === 'stand' || behavior === 'guard' || behavior === 'react' ? behavior : 'react'
  ai.thinkTimer = 0.2
  ai.atkCdTimer = 0.45
  ai.playerKoTimer = 0

  const pName = world.player.heroName !== '' ? world.player.heroName : getHeroProto(pHero).name
  const oppLabel = isAi
    ? `${getHeroProto(targetHero).name} · AI`
    : `${getHeroProto(targetHero).name}木桩`

  const pFighter = createSmashFighterEntry(
    0,
    true,
    pHero,
    pName,
    99,
    undefined,
    undefined,
    undefined,
    false,
    'red'
  )
  const aiFighter = createSmashFighterEntry(
    1,
    false,
    targetHero,
    oppLabel,
    99,
    aiActor,
    m.uid,
    undefined,
    false,
    'blue'
  )
  smash.fighters = [pFighter, aiFighter]
  m.smashSlot = 1
  m.hp = aiActor.hp
  m.maxHp = aiActor.maxHp
  world.pvp.dummy.guardStamina = aiFighter.guardStamina
  world.pvp.dummy.guardBrokenTimer = 0
  syncSmashProxies(ctx)
}

export function createPvpAiHooks(): PvpAiHooks {
  return {
    syncFromDummy(ctx) {
      syncDummyTrainingState(ctx)
    },

    syncPlayerFighter(ctx) {
      const { world } = ctx
      const f0 = world.smash.fighters[0]
      if (f0 === undefined || !f0.isPlayer) {
        ctx.pvpAiHooks?.syncFromDummy(ctx)
        return
      }
      const pHero: HeroId = isHeroId(world.player.heroId) ? world.player.heroId : 'tartaglia'
      f0.heroId = pHero
      f0.name = world.player.heroName !== '' ? world.player.heroName : getHeroProto(pHero).name
      resetTrainingFighterCombatState(f0, world.player)
      world.waves = []
      world.heroProjectiles = []
      world.heroFields = []
    },

    onBeforeTrainingHit(ctx, defender, defActor, mult, sourceKind, moveKey) {
      const { world } = ctx
      if (defender.isPlayer) return false
      if (world.pvp.dummy.behavior !== 'guard' || defender.guardBrokenTimer > 0) return false

      const drain = computePvpGuardDrain(mult, sourceKind, moveKey)
      defender.guardStamina = Math.max(0, defender.guardStamina - drain)
      defender.guardRegenDelay = PVP_GLOBAL.GUARD.REGEN_DELAY_SEC
      world.pvp.dummy.guardStamina = defender.guardStamina
      world.pvp.stats.blockedHits += 1
      pushCombatVfx(
        world,
        'shield_block',
        defActor.x + defActor.w * 0.5,
        defActor.y + defActor.h * 0.5,
        52,
        0.34
      )
      world.playSfx('hitNormal')
      if (defender.guardStamina <= 0) {
        defender.guardBrokenTimer = PVP_GLOBAL.GUARD.BREAK_STUN_SEC
        world.pvp.dummy.guardBrokenTimer = defender.guardBrokenTimer
        world.pvp.stats.guardBreaks += 1
        pushCombatVfx(
          world,
          'shield_break',
          defActor.x + defActor.w * 0.5,
          defActor.y + defActor.h * 0.5,
          64,
          0.4
        )
        addFloatingText(world, defActor.x + defActor.w * 0.5, defActor.y - 16, '破盾!', 'crit')
        world.playSfx('hitCrit')
      }
      return true
    },

    onAfterTrainingHit(ctx, defender, defActor, moveKey, dmg, isCrit, killed) {
      const { world } = ctx
      const isAiDuel = isPvpAiBehavior(world.pvp.dummy.behavior)
      if (!defender.isPlayer) {
        if (world.pvp.dummy.behavior === 'stand' && !killed) {
          pinTrainingDummyInPlace(world, defActor)
        }
        recordPvpTrainingHit(world, moveKey, dmg, isCrit, killed)
        if (killed) {
          resetDummyComboState(world)
          if (isAiDuel) {
            defender.alive = false
            defActor.hp = 0
            defActor.vx = 0
            defActor.actionState = 'defeat'
            defActor.actionTime = 0
            defActor.hurtBlinkTimer = 0
            defActor.knockbackTimer = 0
            defActor.trailSamples.length = 0
            const pFighter = world.smash.fighters[0]
            if (pFighter !== undefined) pFighter.respawnInvulnTimer = PVP_DUEL_KO_DELAY_SEC + 0.5
            world.pvp.ai.playerKoTimer = PVP_DUEL_KO_DELAY_SEC
            addFloatingText(
              world,
              defActor.x + defActor.w * 0.5,
              defActor.y - 26,
              '★ 击杀获胜!',
              'sp'
            )
            world.showToast('★ 本局获胜！即将重新开始...', 'info', PVP_DUEL_KO_DELAY_SEC)
          } else {
            resetTrainingFighterCombatState(defender, defActor, false)
            defActor.invulnTimer = 0.55
            addFloatingText(
              world,
              defActor.x + defActor.w * 0.5,
              defActor.y - 26,
              '★ 击杀重置!',
              'sp'
            )
          }
        }
      } else if (killed) {
        world.pvp.ai.aiWins += 1
        if (isAiDuel) {
          defender.alive = false
          defActor.hp = 0
          defActor.vx = 0
          defActor.actionState = 'defeat'
          defActor.actionTime = 0
          defActor.hurtBlinkTimer = 0
          defActor.knockbackTimer = 0
          defActor.trailSamples.length = 0
          const aiFighter = world.smash.fighters[1]
          if (aiFighter !== undefined) aiFighter.respawnInvulnTimer = PVP_DUEL_KO_DELAY_SEC + 0.5
          world.pvp.ai.playerKoTimer = PVP_DUEL_KO_DELAY_SEC
          addFloatingText(
            world,
            defActor.x + defActor.w * 0.5,
            defActor.y - 26,
            '✕ 败北!',
            'crit'
          )
          world.showToast('✕ 本局败北！即将重新开始...', 'warn', PVP_DUEL_KO_DELAY_SEC)
        } else {
          resetTrainingFighterCombatState(defender, defActor, false)
          defActor.invulnTimer = 1.0
          addFloatingText(
            world,
            defActor.x + defActor.w * 0.5,
            defActor.y - 26,
            '★ 败北重置!',
            'sp'
          )
        }
      }
    },

    stepAi(ctx, dt) {
      const { world } = ctx
      if (world.pvp.phase !== 'training') return
      const m = findDummyEntity(world)
      if (m === undefined) return

      if (world.smash.fighters.length < 2 || world.smash.fighters[1].actor === undefined) {
        syncDummyTrainingState(ctx)
        if (world.smash.fighters.length < 2 || world.smash.fighters[1].actor === undefined) return
      }

      const smash = world.smash
      smash.arenaMode = 'koth'
      smash.matchType = 'team'
      smash.difficulty = world.pvp.dummy.behavior === 'ai_master' ? 'master' : 'entry'

      const pFighter = smash.fighters[0]
      const aiFighter = smash.fighters[1]
      const aiActor = aiFighter.actor!

      if (isHeroId(world.player.heroId)) {
        pFighter.heroId = world.player.heroId
      }

      if (world.pvp.ai.playerKoTimer > 0) {
        world.pvp.ai.playerKoTimer = Math.max(0, world.pvp.ai.playerKoTimer - dt)
        if (world.pvp.ai.playerKoTimer <= 0) {
          restartPvpDuelRound(ctx)
          return
        }
        stepKoActorPhysics(world, aiActor, !aiFighter.alive, dt)
        syncSmashProxies(ctx)
        m.x = aiActor.x
        m.y = aiActor.y
        m.hurtFlashTimer = 0
        m.hitstunTimer = 0
        m.hp = aiActor.hp
        m.maxHp = aiActor.maxHp
        return
      }

      for (let oi = smash.orbs.length - 1; oi >= 0; oi--) {
        smash.orbs[oi].ttl -= dt
        smash.orbs[oi].bobPhase += dt * 3.2
        if (smash.orbs[oi].ttl <= 0) {
          smash.orbs.splice(oi, 1)
        }
      }

      stepLocalPlayerProtection(world, pFighter, dt)
      stepSmashFighterStatusTimers(pFighter, world.player, dt)
      if (pFighter.riptideTimer > 0) pFighter.riptideTimer = Math.max(0, pFighter.riptideTimer - dt)
      world.player.riptideTimer = pFighter.riptideTimer
      stepLocalSpringAndOrbs(ctx, pFighter, world.player, true)

      stepSmashFighterStatusTimers(aiFighter, aiActor, dt)
      if (aiFighter.riptideTimer > 0) aiFighter.riptideTimer = Math.max(0, aiFighter.riptideTimer - dt)
      aiActor.riptideTimer = aiFighter.riptideTimer

      if (aiFighter.guardBrokenTimer > 0) {
        aiFighter.guardBrokenTimer = Math.max(0, aiFighter.guardBrokenTimer - dt)
        if (aiFighter.guardBrokenTimer <= 0) {
          aiFighter.guardStamina = PVP_GLOBAL.GUARD.MAX_STAMINA
        }
      } else if (aiFighter.guardRegenDelay > 0) {
        aiFighter.guardRegenDelay = Math.max(0, aiFighter.guardRegenDelay - dt)
      } else if (aiFighter.guardStamina < PVP_GLOBAL.GUARD.MAX_STAMINA) {
        aiFighter.guardStamina = Math.min(
          PVP_GLOBAL.GUARD.MAX_STAMINA,
          aiFighter.guardStamina + PVP_GLOBAL.GUARD.REGEN_PER_SEC * dt
        )
      }

      if (isPvpAiBehavior(world.pvp.dummy.behavior)) {
        stepFighterOutOfCombatHeal(world, aiFighter, aiActor, dt)
        if (aiActor.dodgeCd > 0) aiActor.dodgeCd = Math.max(0, aiActor.dodgeCd - dt)
        if (aiActor.staminaRegenDelay > 0) {
          aiActor.staminaRegenDelay = Math.max(0, aiActor.staminaRegenDelay - dt)
        } else if (aiActor.stamina < aiActor.maxStamina) {
          aiActor.stamina = Math.min(
            aiActor.maxStamina,
            aiActor.stamina + STAMINA_CONFIG.REGEN_PER_SEC * dt
          )
        }
        stepSmashAiFighter(ctx, smash, aiFighter, dt, (atkF, rect, hit, moveKey, sourceKind, mult) =>
          resolveSmashAiMeleeHit(ctx, atkF, rect, hit, moveKey, sourceKind, mult)
        )
        stepLocalSpringAndOrbs(ctx, aiFighter, aiActor, true)
      } else {
        stepPassiveDummyPhysics(world, aiActor, dt)
      }

      world.pvp.dummy.guardStamina = aiFighter.guardStamina
      world.pvp.dummy.guardBrokenTimer = aiFighter.guardBrokenTimer
      syncSmashProxies(ctx)
      m.hurtFlashTimer = aiActor.hurtBlinkTimer
      m.hitstunTimer = aiActor.knockbackTimer
      m.hp = aiActor.hp
      m.maxHp = aiActor.maxHp
    }
  }
}
