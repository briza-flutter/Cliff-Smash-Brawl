/**
 * 玩家可用角色原型表（自动从 HERO_KITS 汇总导出）
 */

import { DEFAULT_HERO_ID, HERO_KITS, isHeroId, PLAYABLE_HERO_IDS } from './combat_profiles'
import type { HeroId, HeroProto } from './types'

export { DEFAULT_HERO_ID, isHeroId, PLAYABLE_HERO_IDS } from './combat_profiles'
export { DILUC_PROTO } from './heroes/diluc'
export { JEAN_PROTO } from './heroes/jean'
export { NOELLE_PROTO } from './heroes/noelle'
export { TARTAGLIA_PROTO } from './heroes/tartaglia'

export const HEROES: Record<HeroId, HeroProto> = {
  tartaglia: HERO_KITS.tartaglia.proto,
  noelle: HERO_KITS.noelle.proto,
  diluc: HERO_KITS.diluc.proto,
  jean: HERO_KITS.jean.proto
}

export function getPlayableHeroIndex(heroId: string): number {
  for (let i = 0; i < PLAYABLE_HERO_IDS.length; i++) {
    if (PLAYABLE_HERO_IDS[i] === heroId) return i
  }
  return 0
}

export function getNextPlayableHeroId(currentHeroId: string): string {
  const idx = getPlayableHeroIndex(currentHeroId)
  const nextIdx = idx + 1 < PLAYABLE_HERO_IDS.length ? idx + 1 : 0
  return PLAYABLE_HERO_IDS[nextIdx]
}

export function getHeroProto(heroId: string | undefined): HeroProto {
  if (isHeroId(heroId)) return HEROES[heroId]
  return HEROES[DEFAULT_HERO_ID]
}
