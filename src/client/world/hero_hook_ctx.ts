/**
 * HeroKit 钩子上下文构造与通用 HUD 视图投影兜底
 */

import {
  getHeroKit,
  getMoveDef,
  type ActionInputKind,
  type ActionStateId,
  type HeroHookContext,
  type HeroHudView,
  type SpawnHeroFieldSpec,
  type SpawnHeroProjectileSpec
} from '../characters/index'
import { hasSameMapPeers } from './multiplayer'
import { mpSendHeroField, mpSendHeroProjectile } from './mp_projectiles'
import { recalcPlayerStats } from './progression'
import { PVP_ARENA_MAP_ID } from './pvp_rules'
import { applySmashGaleSuction } from './smash/smash_interactions'
import type { InputSnapshot, MapleWorld, WorldContext } from './types'
import { addFloatingText } from './utils'

export interface HeroHookContextOverrides {
  readonly uiBlocking?: boolean
  readonly enterAction?: (this: void, state: ActionStateId, input: InputSnapshot) => void
  readonly canCancel?: (this: void, kind: ActionInputKind) => boolean
  readonly getPlaybackScale?: (this: void, state: ActionStateId) => number
  readonly applyGaleSuction?: (this: void, dt: number) => void
}

const noopEnterAction = (_state: ActionStateId, _input: InputSnapshot): void => {}
const alwaysFalseCancel = (_kind: ActionInputKind): boolean => false
const defaultPlaybackScale = (_state: ActionStateId): number => 1

export function createHeroHookContext(
  world: MapleWorld,
  overrides?: HeroHookContextOverrides,
  worldCtx?: WorldContext
): HeroHookContext {
  const player = world.player
  const resolveLocalOwnerSlot = (): number => {
    for (let i = 0; i < world.smash.fighters.length; i++) {
      if (world.smash.fighters[i].isPlayer) {
        return world.smash.fighters[i].slot
      }
    }
    return 0
  }
  return {
    world,
    player,
    uiBlocking: overrides?.uiBlocking ?? false,
    enterAction: overrides?.enterAction ?? noopEnterAction,
    canCancel: overrides?.canCancel ?? alwaysFalseCancel,
    playSfx(key): void {
      world.playSfx(key)
    },
    floatText(text, kind, offsetY = -26): void {
      addFloatingText(world, player.x + player.w * 0.5, player.y + offsetY, text, kind)
    },
    recalcStats(refillHp = false): void {
      recalcPlayerStats(player, refillHp, world)
    },
    getPlaybackScale: overrides?.getPlaybackScale ?? defaultPlaybackScale,
    isCombatBusy(): boolean {
      return (
        player.actionState !== 'idle' &&
        player.actionState !== 'run' &&
        player.actionState !== 'jump'
      )
    },
    hasSameMapPeers(): boolean {
      return hasSameMapPeers(world)
    },
    spawnHeroProjectile(spec: SpawnHeroProjectileSpec): void {
      const ownerSlot = resolveLocalOwnerSlot()
      world.heroProjectiles.push({
        ...spec,
        age: 0,
        hitTick: 0,
        hitUids: {},
        ownerPid: world.mp.localPid,
        smashOwnerSlot: ownerSlot
      })
      if (worldCtx !== undefined) {
        mpSendHeroProjectile(worldCtx, spec)
      }
    },
    spawnHeroField(spec: SpawnHeroFieldSpec): void {
      const ownerSlot = resolveLocalOwnerSlot()
      world.heroFields.push({
        ...spec,
        age: 0,
        ownerSlot,
        healAccum: 0
      })
      if (worldCtx !== undefined) {
        mpSendHeroField(worldCtx, spec, ownerSlot)
      }
    },
    applyGaleSuction(dt: number): void {
      if (overrides?.applyGaleSuction !== undefined) {
        overrides.applyGaleSuction(dt)
        return
      }
      let ownerSlot = 0
      for (let i = 0; i < world.smash.fighters.length; i++) {
        if (world.smash.fighters[i].isPlayer) {
          ownerSlot = world.smash.fighters[i].slot
          break
        }
      }
      if (
        world.smash.phase === 'fighting' ||
        world.smash.prepSparring ||
        (world.currentMap.id === PVP_ARENA_MAP_ID && world.pvp.phase === 'training')
      ) {
        applySmashGaleSuction(world, ownerSlot, player, dt)
        return
      }
      const pcx = player.x + player.w * 0.5
      const pfootY = player.y + player.h
      const anchorX = pcx + player.facing * 56
      const anchorY = pfootY - 26
      for (let i = 0; i < world.monsters.length; i++) {
        const m = world.monsters[i]
        const mcx = m.x + m.w * 0.5
        const mfootY = m.y + m.h
        const dx = mcx - pcx
        if (
          dx * player.facing >= -18 &&
          dx * player.facing <= 210 &&
          Math.abs(mfootY - pfootY) <= 98
        ) {
          const dvx = (anchorX - mcx) * 7.5
          const dvy = (anchorY - (mfootY - m.h * 0.5)) * 6.0 - 20
          m.vx += (dvx - m.vx) * Math.min(1, dt * 12)
          m.vy += (dvy - m.vy) * Math.min(1, dt * 10)
          m.grounded = false
        }
      }
    }
  }
}

export function buildHeroHudView(world: MapleWorld): HeroHudView {
  const p = world.player
  const kit = getHeroKit(p.heroId)
  if (kit.hooks.buildHudView !== undefined) {
    return kit.hooks.buildHudView(createHeroHookContext(world))
  }
  const move = getMoveDef(p.actionState, p.heroId)
  const cat = move.category
  const hud = kit.behavior.hud
  return {
    inAttack: cat === 'attack',
    inSkill: cat === 'skill',
    inDodge: cat === 'dodge' || p.actionState === 'dodge',
    attackTitle: hud.attack,
    skillTitle: hud.skill,
    skillCd: 0,
    skillMaxCd: kit.behavior.skillCdSec,
    ultTitle: hud.ult,
    dodgeTitle: hud.dodge,
    dodgeCd: p.dodgeCd,
    statusTiles: []
  }
}
