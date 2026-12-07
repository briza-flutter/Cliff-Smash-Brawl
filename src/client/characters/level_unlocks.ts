/**
 * 角色等级与里程碑配置（所有角色核心技能 Lv.1 全部解锁）
 */

import type { HeroId, ProtectStoneTier } from './types'

export const MAX_HERO_LEVEL = 20
export const MILESTONE_LEVELS = [5, 10, 15, 20] as const
export type MilestoneLevel = (typeof MILESTONE_LEVELS)[number]

export type HeroSkillGateId = 'attack' | 'skill' | 'ult' | 'dodge'

export interface HeroMilestoneDef {
  readonly level: MilestoneLevel
  readonly title: string
  readonly shortTag: string
  readonly summary: string
  readonly iconId: number
  readonly glyph: string
  readonly accentRgba: readonly [number, number, number, number]
}

export interface LevelMilestoneReward {
  readonly coins: number
  readonly stones: number
  readonly protectTier?: ProtectStoneTier
  readonly protectCount?: number
}

export interface LevelMilestoneBonuses {
  readonly critBonus: number
  readonly critMultBonus: number
  readonly critResistBonus: number
  readonly defBonus: number
  readonly maxHpMult: number
  readonly furyDmgMult: number
  readonly counterDmgMult: number
  readonly magicDmgMult: number
  readonly chantSpeedBonus: number
  readonly perfectGuardBonusSec: number
  readonly spiritFuryBonusSec: number
  readonly suppressCdSec: number
  readonly fionaPeakAegis: boolean
  readonly eviePeakBuff: boolean
}

export function getHeroSkillUnlockLevel(_heroId: HeroId, _gate: HeroSkillGateId): number {
  return 1
}

export function isHeroSkillUnlocked(
  _heroId: HeroId,
  _level: number,
  _gate: HeroSkillGateId
): boolean {
  return true
}

export const HERO_MILESTONES: Record<HeroId, readonly HeroMilestoneDef[]> = {
  tartaglia: [],
  noelle: [],
  diluc: [],
  jean: []
}

export function getHeroMilestones(heroId: HeroId): readonly HeroMilestoneDef[] {
  return HERO_MILESTONES[heroId]
}

export function getLevelMilestoneReward(_level: number): LevelMilestoneReward | undefined {
  return undefined
}

export function computeLevelMilestoneBonuses(
  _heroId: HeroId,
  _level: number
): LevelMilestoneBonuses {
  return {
    critBonus: 0,
    critMultBonus: 0,
    critResistBonus: 0,
    defBonus: 0,
    maxHpMult: 1,
    furyDmgMult: 1,
    counterDmgMult: 1,
    magicDmgMult: 1,
    chantSpeedBonus: 0,
    perfectGuardBonusSec: 0,
    spiritFuryBonusSec: 0,
    suppressCdSec: 32,
    fionaPeakAegis: false,
    eviePeakBuff: false
  }
}
