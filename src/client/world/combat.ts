/**
 * 纯 PVP 战斗判定与投射物步进（精简版）
 */

import { getHeroKit, getMoveDef, type ActionStateId, type HitWindowDef } from '../characters/index'
import { CONFIG } from '../config'
import { computeHitWindowRect } from './fighter_shared'
import { createHeroHookContext } from './hero_hook_ctx'
import { mpSendWave } from './multiplayer'
import { pvpDamageProxy, pvpTriggerRiptideOnAi } from './pvp'
import { pvpCheckAiProjectileHit } from './pvp_ai'
import { computeSmashHitSpGain } from './smash/smash_rules'
import {
  smashCheckHeroProjectileHit,
  smashCheckRemoteWaveHit,
  smashCheckWaveHit,
  smashDamageProxy,
  smashExplodeItemBomb,
  smashTriggerRiptideOnSlot
} from './smash/smash_runtime'
import type { DebugHitboxRect, MonsterEntity, PlayerState, WorldContext } from './types'
import { aabbOverlap, addFloatingText, findLandingPlatform } from './utils'

type DamageSourceKind = 'attack' | 'skill' | 'ult' | 'wave'

export { computeEffectiveAtk, computeEffectiveCritRate } from './utils'

export function damageMonster(
  ctx: WorldContext,
  mIdx: number,
  mult: number,
  knockX: number,
  knockDir: 1 | -1,
  launchY = 0,
  hitstunSec: number = CONFIG.COMBAT.MONSTER_HITSTUN_SEC,
  sourceKind: DamageSourceKind = 'attack',
  srcKey = '',
  isProjectile = false
): 0 | 1 | 2 {
  const { world } = ctx
  const player = world.player
  const m: MonsterEntity | undefined = world.monsters[mIdx]
  if (m === undefined) return 0

  if (m.proto.pvpTarget === true) {
    const atkDmg = player.atk * mult
    const isCrit = Math.random() < player.crit
    const killed = pvpDamageProxy(
      ctx,
      m,
      atkDmg,
      isCrit,
      false,
      knockDir,
      knockX,
      launchY,
      hitstunSec,
      srcKey !== '' ? srcKey : player.actionState,
      undefined,
      sourceKind
    )
    return killed ? 2 : 1
  }
  if (m.proto.smashTarget === true) {
    return smashDamageProxy(
      ctx,
      mIdx,
      mult,
      knockX,
      knockDir,
      launchY,
      hitstunSec,
      sourceKind,
      srcKey !== '' ? srcKey : player.actionState,
      false,
      isProjectile
    )
  }
  return 0
}

export function spawnWave(ctx: WorldContext, mult: number, lifeSec: number): void {
  const { world } = ctx
  const player = world.player
  const wx = player.facing > 0 ? player.x + player.w : player.x - CONFIG.COMBAT.SKILL_WAVE_W
  const wy = player.y + (player.h - CONFIG.COMBAT.SKILL_WAVE_H) * 0.5
  world.waves.push({
    x: wx,
    y: wy,
    w: CONFIG.COMBAT.SKILL_WAVE_W,
    h: CONFIG.COMBAT.SKILL_WAVE_H,
    vx: player.facing * CONFIG.COMBAT.SKILL_WAVE_SPEED,
    facing: player.facing,
    mult,
    life: lifeSec,
    hitsLeft: CONFIG.COMBAT.SKILL_MAX_TARGETS,
    hitUids: {}
  })
  world.playSfx('waveCast')
  mpSendWave(ctx, wx, wy, player.facing, mult, lifeSec)
}

export function getPlayerAttackDebugRect(player: PlayerState): DebugHitboxRect | undefined {
  if (player.actionState === 'hurt') return undefined
  const move = getMoveDef(player.actionState, player.heroId)
  if (move.hits.length > 0 && move.duration > 0) {
    const u = player.actionTime / move.duration
    let chosenIdx = move.hits.length - 1
    for (let i = 0; i < move.hits.length; i++) {
      if (!player.firedHitMask[i]) {
        chosenIdx = i
        break
      }
    }
    const hit = move.hits[chosenIdx]
    const phase: DebugHitboxRect['phase'] = Math.abs(u - hit.at) <= 0.1 ? 'active' : 'windup'
    return computeHitWindowRect(player, hit, phase)
  }
  const baseHit = getMoveDef('a1', player.heroId).hits[0]
  return baseHit !== undefined ? computeHitWindowRect(player, baseHit, 'ready') : undefined
}

export function getActionPlaybackScale(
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

export function executeAttackHitWindow(
  ctx: WorldContext,
  origin: Pick<PlayerState, 'x' | 'y' | 'w' | 'h' | 'facing' | 'weaponLv'>,
  actionState: ActionStateId,
  h: HitWindowDef,
  isProjectile = false
): void {
  const { world } = ctx
  const player = world.player
  const kit = getHeroKit(player.heroId)
  const pcx = origin.x + origin.w * 0.5
  const rangeScale = kit.hooks.getHitRangeScale?.(player, actionState) ?? 1
  const hitRect = computeHitWindowRect(origin, h, 'active', rangeScale)

  const candidates: Array<{ uid: number; dist: number; cx: number }> = []
  for (const m of world.monsters) {
    if (aabbOverlap(hitRect.x, hitRect.y, hitRect.w, hitRect.h, m.x, m.y, m.w, m.h)) {
      const mcx = m.x + m.w * 0.5
      candidates.push({ uid: m.uid, dist: Math.abs(mcx - pcx), cx: mcx })
    }
  }
  candidates.sort((a, b) => a.dist - b.dist)

  const limit = Math.min(candidates.length, h.maxTargets)
  if (limit <= 0) return

  const hitUids: Record<number, boolean> = {}
  for (let i = 0; i < limit; i++) {
    hitUids[candidates[i].uid] = true
  }

  const move = getMoveDef(actionState, player.heroId)
  const sourceKind: DamageSourceKind =
    move.category === 'ult' ? 'ult' : move.category === 'skill' ? 'skill' : 'attack'

  const heroDmgMult = kit.hooks.getOutgoingDamageMult?.(player, actionState) ?? 1

  let hadCritOrWeak = false
  let hadRealCrit = false
  for (let i = world.monsters.length - 1; i >= 0; i--) {
    const m = world.monsters[i]
    if (hitUids[m.uid]) {
      const mcx = m.x + m.w * 0.5
      let dir: 1 | -1 = h.area === 'both' ? (mcx >= pcx ? 1 : -1) : origin.facing
      let knockMag = h.knockX
      if (h.offsetX !== undefined && h.knockX < 0) {
        const anchorX = pcx + origin.facing * h.offsetX
        dir = mcx >= anchorX ? -1 : 1
        knockMag = Math.abs(h.knockX)
      }
      const ripBonus =
        m.smashSlot !== undefined && (h.triggerRiptide === true || h.applyRiptide === true)
          ? smashTriggerRiptideOnSlot(
              ctx,
              m.smashSlot,
              h.applyRiptide === true,
              h.triggerRiptide === true,
              h.consumeRiptide === true,
              sourceKind === 'ult'
            )
          : m.proto.pvpTarget === true && (h.triggerRiptide === true || h.applyRiptide === true)
            ? pvpTriggerRiptideOnAi(
                ctx,
                h.applyRiptide === true,
                h.triggerRiptide === true,
                h.consumeRiptide === true,
                sourceKind === 'ult'
              )
            : 1
      const hitRes = damageMonster(
        ctx,
        i,
        h.mult * heroDmgMult * ripBonus,
        knockMag * ripBonus,
        dir,
        h.launchY,
        h.hitstun,
        sourceKind,
        actionState,
        isProjectile
      )
      if (hitRes > 0) hadCritOrWeak = true
      if (hitRes === 2) hadRealCrit = true
    }
  }

  if (h.sp > 0) {
    const inSmash = world.smash.phase === 'fighting' || world.smash.prepSparring
    const spGain = inSmash ? computeSmashHitSpGain(h.sp) : h.sp
    player.sp = Math.min(player.maxSp, player.sp + spGain)
    addFloatingText(world, pcx, player.y - 24, `+${spGain} 能量`, 'sp')
  }

  world.playSfx(hadCritOrWeak ? 'hitCrit' : 'hitNormal')
  const baseStop = move.hitstop ?? 0.024
  world.hitstopTimer = Math.max(world.hitstopTimer, baseStop + (hadCritOrWeak ? 0.012 : 0))

  kit.hooks.onAttackHit?.(createHeroHookContext(world, undefined, ctx), actionState, hadRealCrit)
}

export function executeHitWindow(ctx: WorldContext, h: HitWindowDef): void {
  const player = ctx.world.player
  executeAttackHitWindow(ctx, player, player.actionState, h)
}

export function stepMoveHitWindows(ctx: WorldContext): void {
  const player = ctx.world.player
  const move = getMoveDef(player.actionState, player.heroId)
  if (move.hits.length === 0 || move.duration <= 0) return

  const u = player.actionTime / move.duration
  for (let i = 0; i < move.hits.length; i++) {
    if (!player.firedHitMask[i] && u >= move.hits[i].at) {
      player.firedHitMask[i] = true
      executeHitWindow(ctx, move.hits[i])
    }
  }
}

export function updateWaves(ctx: WorldContext, dt: number): void {
  const { world } = ctx
  for (let wi = world.waves.length - 1; wi >= 0; wi--) {
    const w = world.waves[wi]
    w.x += w.vx * dt
    w.life -= dt

    if (w.smashOwnerSlot !== undefined) {
      if (world.smash.phase === 'fighting') {
        smashCheckWaveHit(ctx, w)
      }
    } else if (w.pvpAiOwned === true) {
      if (world.pvp.phase === 'training' && w.pvpAiHit !== true) {
        ctx.pvpAiHooks?.checkAiWaveHit(ctx, w)
      }
    } else if (w.remoteVisualOnly !== true) {
      for (let mi = world.monsters.length - 1; mi >= 0; mi--) {
        const m = world.monsters[mi]
        if (!w.hitUids[m.uid] && w.hitsLeft > 0) {
          if (aabbOverlap(w.x, w.y, w.w, w.h, m.x, m.y, m.w, m.h)) {
            w.hitUids[m.uid] = true
            w.hitsLeft -= 1
            const isCritWave =
              damageMonster(
                ctx,
                mi,
                w.mult,
                14,
                w.facing,
                undefined,
                undefined,
                'wave',
                'wave',
                true
              ) > 0
            world.playSfx(isCritWave ? 'hitCrit' : 'hitNormal')
          }
        }
      }
    } else if (
      (world.smash.phase === 'fighting' || world.smash.prepSparring) &&
      world.smash.onlineMode &&
      w.pvpLocalHit !== true
    ) {
      smashCheckRemoteWaveHit(ctx, w)
    }

    if (w.life <= 0 || w.hitsLeft <= 0 || w.x < -100 || w.x > world.currentMap.width + 100) {
      world.waves.splice(wi, 1)
    }
  }
}

export function updateHeroProjectiles(ctx: WorldContext, dt: number): void {
  const { world } = ctx
  for (let i = world.heroProjectiles.length - 1; i >= 0; i--) {
    const pr = world.heroProjectiles[i]
    const prevBottom = pr.y + pr.h
    pr.age += dt
    pr.vy += pr.gravity * dt
    pr.x += pr.vx * dt
    pr.y += pr.vy * dt
    if (pr.hitTick > 0) pr.hitTick = Math.max(0, pr.hitTick - dt)

    let removeAfterHit = false
    if (pr.kind === 'item_bomb' && pr.vy > 0) {
      const landing = findLandingPlatform(
        world.currentMap.platforms,
        pr.x,
        pr.w,
        pr.vy,
        prevBottom,
        pr.y + pr.h,
        true
      )
      if (landing !== undefined) {
        pr.y = landing.y - pr.h
        removeAfterHit = true
        if (pr.remoteVisualOnly !== true) {
          smashExplodeItemBomb(ctx, pr.smashOwnerSlot ?? 0, pr.x + pr.w * 0.5, pr.y + pr.h * 0.5)
        } else {
          world.heroFields.push({
            kind: 'item_bomb_blast',
            x: pr.x + pr.w * 0.5,
            y: pr.y + pr.h * 0.5,
            radius: 195,
            age: 0,
            maxAge: 0.42,
            ownerSlot: -1,
            healAccum: 0
          })
        }
      }
    }
    if (!removeAfterHit && pr.remoteVisualOnly !== true) {
      if (world.smash.phase === 'fighting' || world.smash.prepSparring) {
        removeAfterHit = smashCheckHeroProjectileHit(ctx, pr)
      } else if (world.pvp.phase === 'training') {
        if (pr.pvpAiOwned === true) {
          removeAfterHit = pvpCheckAiProjectileHit(ctx, pr)
        } else {
          for (let mi = world.monsters.length - 1; mi >= 0; mi--) {
            const m = world.monsters[mi]
            if (pr.multiHitInterval !== undefined) {
              if (pr.hitTick > 0) continue
            } else if (pr.hitUids[m.uid]) {
              continue
            }
            if (aabbOverlap(pr.x, pr.y, pr.w, pr.h, m.x, m.y, m.w, m.h)) {
              pr.hitUids[m.uid] = true
              if (pr.multiHitInterval !== undefined) pr.hitTick = pr.multiHitInterval
              const ripBonus =
                m.proto.pvpTarget === true && (pr.applyRiptide === true || pr.triggerRiptide === true)
                  ? pvpTriggerRiptideOnAi(
                      ctx,
                      pr.applyRiptide === true,
                      pr.triggerRiptide === true,
                      false,
                      pr.kind === 'burst_arrow'
                    )
                  : 1
              const hitRes = damageMonster(
                ctx,
                mi,
                pr.mult * ripBonus,
                pr.knockX,
                pr.facing,
                pr.launchY,
                pr.hitstun,
                'skill',
                pr.kind,
                true
              )
              if (pr.spGain > 0) {
                world.player.sp = Math.min(world.player.maxSp, world.player.sp + pr.spGain)
              }
              world.playSfx(hitRes === 2 ? 'hitCrit' : 'hitNormal')
              if (pr.multiHitInterval === undefined) {
                removeAfterHit = true
                break
              }
            }
          }
        }
      }
    }

    if (!removeAfterHit && pr.kind === 'item_bomb' && pr.age >= pr.maxAge) {
      if (pr.remoteVisualOnly !== true) {
        smashExplodeItemBomb(ctx, pr.smashOwnerSlot ?? 0, pr.x + pr.w * 0.5, pr.y + pr.h * 0.5)
      }
      removeAfterHit = true
    }

    if (
      removeAfterHit ||
      pr.age >= pr.maxAge ||
      pr.x < -120 ||
      pr.x > world.currentMap.width + 120
    ) {
      world.heroProjectiles.splice(i, 1)
    }
  }
}

export function updateHeroFields(ctx: WorldContext, dt: number): void {
  const { world } = ctx
  for (let i = world.heroFields.length - 1; i >= 0; i--) {
    const f = world.heroFields[i]
    f.age += dt
    if (
      f.kind === 'dandelion_field' &&
      (world.smash.phase === 'fighting' || world.smash.prepSparring)
    ) {
      f.healAccum += dt
      const ownerSlot = f.ownerSlot
      let ownerTeam: string = 'ffa'
      for (let oi = 0; oi < world.smash.fighters.length; oi++) {
        if (world.smash.fighters[oi].slot === ownerSlot) {
          ownerTeam = world.smash.fighters[oi].team
          break
        }
      }
      const isKoth = world.smash.arenaMode === 'koth'
      for (let fi = 0; fi < world.smash.fighters.length; fi++) {
        const sf = world.smash.fighters[fi]
        if (!sf.alive) continue
        const ent = sf.isPlayer ? world.player : sf.actor
        if (ent === undefined) continue
        const ex = ent.x + ent.w * 0.5
        const ey = ent.y + ent.h
        const dx = ex - f.x
        const dy = Math.abs(ey - f.y)
        if (Math.abs(dx) < f.radius && dy < 95) {
          const isAlly =
            sf.slot === ownerSlot ||
            (world.smash.matchType === 'team' && ownerTeam !== 'ffa' && sf.team === ownerTeam)
          if (isAlly) {
            if (f.healAccum >= 0.5) {
              ent.hp = Math.min(ent.maxHp, ent.hp + (isKoth ? 22 : 16))
              if (!isKoth) {
                sf.knockPct = Math.max(0, sf.knockPct - 2)
              }
            }
          } else {
            const pushDir = dx >= 0 ? 1 : -1
            ent.vx += pushDir * 220 * dt
          }
        }
      }
      if (f.healAccum >= 0.5) f.healAccum = 0
    }
    if (f.age >= f.maxAge) {
      world.heroFields.splice(i, 1)
    }
  }
}
