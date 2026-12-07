import type { ActionStateId, HeroCombatBehavior, HeroKit, MoveBalanceDef } from './combat_types'
import { DILUC_HERO_KIT } from './heroes/diluc'
import { JEAN_HERO_KIT } from './heroes/jean'
import { NOELLE_HERO_KIT } from './heroes/noelle'
import { TARTAGLIA_HERO_KIT } from './heroes/tartaglia'
import type { HeroId, HeroPortraitSpec } from './types'

/**
 * 英雄模块注册中心与招式/行为统一查询入口
 */

export * from './combat_types'
export { DILUC_HERO_KIT, DILUC_MOVES } from './heroes/diluc'
export { JEAN_HERO_KIT, JEAN_MOVES } from './heroes/jean'
export { NOELLE_HERO_KIT, NOELLE_MOVES } from './heroes/noelle'
export { TARTAGLIA_HERO_KIT, TARTAGLIA_MOVES } from './heroes/tartaglia'

export const DEFAULT_HERO_ID: HeroId = 'tartaglia'

export const HERO_KITS: Record<HeroId, HeroKit> = {
  tartaglia: TARTAGLIA_HERO_KIT,
  noelle: NOELLE_HERO_KIT,
  diluc: DILUC_HERO_KIT,
  jean: JEAN_HERO_KIT
}

export const PLAYABLE_HERO_IDS: ReadonlyArray<HeroId> = ['tartaglia', 'noelle', 'diluc', 'jean']

export const HERO_MOVE_BALANCES: Record<HeroId, Partial<Record<string, MoveBalanceDef>>> = {
  tartaglia: TARTAGLIA_HERO_KIT.moves,
  noelle: NOELLE_HERO_KIT.moves,
  diluc: DILUC_HERO_KIT.moves,
  jean: JEAN_HERO_KIT.moves
}

export const HERO_COMBAT_BEHAVIORS: Record<HeroId, HeroCombatBehavior> = {
  tartaglia: TARTAGLIA_HERO_KIT.behavior,
  noelle: NOELLE_HERO_KIT.behavior,
  diluc: DILUC_HERO_KIT.behavior,
  jean: JEAN_HERO_KIT.behavior
}

export const HERO_PORTRAIT_DEFS: ReadonlyArray<HeroPortraitSpec> = []

export function isHeroId(heroId: string | undefined): heroId is HeroId {
  if (heroId === undefined) return false
  const table: Partial<Record<string, HeroKit>> = HERO_KITS
  return table[heroId] !== undefined
}

export function getHeroKit(heroId?: string): HeroKit {
  return isHeroId(heroId) ? HERO_KITS[heroId] : HERO_KITS[DEFAULT_HERO_ID]
}

export function isActionStateId(raw: string | undefined, heroId?: string): raw is ActionStateId {
  if (raw === undefined || raw === '') return false
  if (heroId !== undefined && isHeroId(heroId)) {
    return HERO_KITS[heroId].moves[raw] !== undefined
  }
  for (let i = 0; i < PLAYABLE_HERO_IDS.length; i++) {
    if (HERO_KITS[PLAYABLE_HERO_IDS[i]].moves[raw] !== undefined) return true
  }
  return false
}

export function getMoveDef(state: ActionStateId, heroId?: string): MoveBalanceDef {
  const kit = getHeroKit(heroId)
  return kit.moves[state] ?? kit.moves.idle
}

export function getHeroCombatBehavior(heroId?: string): HeroCombatBehavior {
  return getHeroKit(heroId).behavior
}

export function getHeroPortraitDef(heroId?: string): HeroPortraitSpec | undefined {
  return getHeroKit(heroId).portrait
}
