/**
 * 冒险岛风 2D RPG - 按英雄归属的多武器原型表（自动从 HERO_KITS 汇总导出）
 */

import { DEFAULT_HERO_ID, HERO_KITS, isHeroId, PLAYABLE_HERO_IDS } from './combat_profiles'
import type { HeroId, WeaponBossTier, WeaponProto, WeaponRarity } from './types'

export type { WeaponBossTier, WeaponProto, WeaponRarity }

export const HERO_WEAPONS: Record<HeroId, readonly WeaponProto[]> = {
  tartaglia: HERO_KITS.tartaglia.weapons,
  noelle: HERO_KITS.noelle.weapons,
  diluc: HERO_KITS.diluc.weapons,
  jean: HERO_KITS.jean.weapons
}

const WEAPON_BY_ID: Record<string, WeaponProto> = {}
for (let hi = 0; hi < PLAYABLE_HERO_IDS.length; hi++) {
  const heroList = HERO_WEAPONS[PLAYABLE_HERO_IDS[hi]]
  for (let i = 0; i < heroList.length; i++) {
    WEAPON_BY_ID[heroList[i].id] = heroList[i]
  }
}

export function getWeaponsForHero(heroId: string | undefined): readonly WeaponProto[] {
  const hid: HeroId = isHeroId(heroId) ? heroId : DEFAULT_HERO_ID
  return HERO_WEAPONS[hid]
}

export function getDefaultWeaponForHero(heroId: string | undefined): WeaponProto {
  return getWeaponsForHero(heroId)[0]
}

export function getWeaponProto(weaponId: string | undefined): WeaponProto | undefined {
  if (weaponId === undefined || weaponId === '') return undefined
  return WEAPON_BY_ID[weaponId]
}

export function getWeaponBySlotIndex(
  heroId: string | undefined,
  slotIndex: number
): WeaponProto | undefined {
  const list = getWeaponsForHero(heroId)
  for (let i = 0; i < list.length; i++) {
    if (list[i].slotIndex === slotIndex) return list[i]
  }
  return undefined
}

export interface BossWeaponDropMatch {
  readonly weapon: WeaponProto
  readonly chance: number
}

/** 武器所属区域阶位（0 初始 / 1 第一季弓手村三王同级 / 2 第二季莫洛班双王同级） */
export function getWeaponSeasonTier(w: WeaponProto | undefined): number {
  if (w === undefined || w.bossTier <= 0) return 0
  if (w.bossTier <= 3) return 1
  return 2
}

export function formatWeaponBonusSummary(w: WeaponProto): string {
  const parts: string[] = []
  if (w.bonusAtk > 0) parts.push(`+${w.bonusAtk}攻`)
  if ((w.bonusAtkCap ?? 0) > 0) parts.push(`+${w.bonusAtkCap}破限`)
  if (w.bonusCrit > 0) parts.push(`+${Math.round(w.bonusCrit * 100)}%暴`)
  if (w.bonusCritMult > 0) parts.push(`+${Math.round(w.bonusCritMult * 100)}%爆伤`)
  if (w.bonusAtkSpeed > 0) parts.push(`+${Math.round(w.bonusAtkSpeed * 100)}%攻速`)
  if (w.bonusHp > 0) parts.push(`+${w.bonusHp}血`)
  if (w.bonusDef > 0) parts.push(`+${w.bonusDef}防`)
  if ((w.bonusCritResist ?? 0) > 0)
    parts.push(`+${Math.round((w.bonusCritResist ?? 0) * 100)}%暴抗`)
  return parts.length > 0 ? parts.join(' · ') : '均衡初始属性'
}
