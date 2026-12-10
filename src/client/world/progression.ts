/**
 * 纯 PVP 角色属性重算（统一采用平衡竞技模板）
 */

import {
  computeLevelMilestoneBonuses,
  getDefaultWeaponForHero,
  getHeroKit,
  getHeroProto,
  getWeaponProto
} from '../characters/index'
import { CONFIG } from '../config'
import { syncHeroProfileFromPlayer } from './hero_profiles'
import { PVP_TEMPLATE } from './pvp_rules'
import type { MapleWorld, PlayerState } from './types'
import { clamp } from './utils'

const PVP_STAT_SCALING = {
  ATK_PER_LV: 4,
  CRIT_PER_LV: 0.01,
  CRIT_MULT_PER_LV: 0.01,
  ATK_SPEED_BASE: 0.66,
  ATK_SPEED_STEP: 0.015,
  TIER1_LV: 5,
  TIER1_SPEED_BONUS: 0.01,
  TIER2_LV: 10,
  TIER2_SPEED_BONUS: 0.01,
  TIER3_LV: 13,
  TIER3_SPEED_BONUS: 0.005,
  TIER4_LV: 15,
  TIER4_SPEED_BONUS: 0.02,
  HP_PER_LV: 25,
  DEF_PER_LV: 2,
  CRIT_RESIST_PER_LV: 0.01,
  ARMOR_TIER1_LV: 5,
  ARMOR_TIER1_SPEED_BONUS: 65,
  ARMOR_TIER1_DJUMP_BONUS: -60
} as const

export const PVP_BASE_ATK_SPEED = PVP_STAT_SCALING.ATK_SPEED_BASE
export const PVP_ARMOR_TIER1_LV = PVP_STAT_SCALING.ARMOR_TIER1_LV
export const PVP_DOUBLE_JUMP_BONUS = PVP_STAT_SCALING.ARMOR_TIER1_DJUMP_BONUS

export interface ComputedHeroStats {
  readonly maxHp: number
  readonly atk: number
  readonly def: number
  readonly crit: number
  readonly critResist: number
  readonly critMult: number
  readonly atkCapBonus: number
  readonly atkSpeed: number
  readonly moveSpeed: number
  readonly attackW: number
  readonly maxTargets: number
}

export function computeWeaponAtkSpeed(weaponLv: number): number {
  const s = PVP_STAT_SCALING
  let spd = s.ATK_SPEED_BASE + weaponLv * s.ATK_SPEED_STEP
  if (weaponLv >= s.TIER1_LV) spd += s.TIER1_SPEED_BONUS
  if (weaponLv >= s.TIER2_LV) spd += s.TIER2_SPEED_BONUS
  if (weaponLv >= s.TIER3_LV) spd += s.TIER3_SPEED_BONUS
  if (weaponLv >= s.TIER4_LV) spd += s.TIER4_SPEED_BONUS
  return spd
}

export function formatAtkSpeedPct(atkSpeed: number): number {
  return Math.round((atkSpeed / PVP_STAT_SCALING.ATK_SPEED_BASE) * 100)
}

export function computeHeroStats(
  heroId: string,
  level: number,
  weaponLv: number,
  armorLv: number,
  weaponId?: string
): ComputedHeroStats {
  const hero = getHeroProto(heroId)
  const rawWeapon = weaponId !== undefined ? getWeaponProto(weaponId) : undefined
  const weapon =
    rawWeapon !== undefined && rawWeapon.heroId === hero.id
      ? rawWeapon
      : getDefaultWeaponForHero(hero.id)
  const s = PVP_STAT_SCALING

  const levelBonusAtk = (level - 1) * 3
  const levelBonusHp = (level - 1) * 15
  const levelBonusDef = Math.floor((level - 1) / 2)
  const msBonus = computeLevelMilestoneBonuses(hero.id, level)

  const atk = Math.max(1, hero.baseAtk + levelBonusAtk + weaponLv * s.ATK_PER_LV + weapon.bonusAtk)
  const crit = Math.max(
    0,
    hero.baseCrit + weaponLv * s.CRIT_PER_LV + weapon.bonusCrit + msBonus.critBonus
  )
  const critResist = clamp(
    (hero.baseCritResist ?? CONFIG.PLAYER.BASE_CRIT_RESIST) +
      armorLv * s.CRIT_RESIST_PER_LV +
      (weapon.bonusCritResist ?? 0) +
      msBonus.critResistBonus,
    0,
    0.85
  )
  const critMult = Math.max(
    1.2,
    (hero.baseCritMult ?? CONFIG.PLAYER.CRIT_MULT) +
      weaponLv * s.CRIT_MULT_PER_LV +
      weapon.bonusCritMult +
      msBonus.critMultBonus
  )
  const atkCapBonus = Math.max(0, weapon.bonusAtkCap ?? 0)
  const atkSpeed = Math.max(0.65, computeWeaponAtkSpeed(weaponLv) + weapon.bonusAtkSpeed)
  const attackW = hero.attackW
  const maxTargets = hero.maxTargets

  const rawMaxHp = hero.baseHp + levelBonusHp + armorLv * s.HP_PER_LV + weapon.bonusHp
  const maxHp = Math.max(40, Math.round(rawMaxHp * msBonus.maxHpMult))
  const def = Math.max(
    0,
    hero.baseDef + levelBonusDef + armorLv * s.DEF_PER_LV + weapon.bonusDef + msBonus.defBonus
  )
  const moveSpeed = Math.max(
    180,
    armorLv >= s.ARMOR_TIER1_LV ? hero.moveSpeed + s.ARMOR_TIER1_SPEED_BONUS : hero.moveSpeed
  )

  return {
    maxHp,
    atk,
    def,
    crit,
    critResist,
    critMult,
    atkCapBonus,
    atkSpeed,
    moveSpeed,
    attackW,
    maxTargets
  }
}

export function recalcPlayerStats(
  player: PlayerState,
  refillHp: boolean,
  world?: MapleWorld
): void {
  const oldMax = player.maxHp
  player.combatLevel = PVP_TEMPLATE.LEVEL
  const stats = computeHeroStats(
    player.heroId,
    PVP_TEMPLATE.LEVEL,
    PVP_TEMPLATE.WEAPON_LV,
    PVP_TEMPLATE.ARMOR_LV
  )
  const heroBonuses = getHeroKit(player.heroId).hooks.getStatBonuses?.(player)
  player.atk = stats.atk
  player.crit = Math.max(0, stats.crit + (heroBonuses?.critBonus ?? 0))
  player.critResist = clamp(stats.critResist + (heroBonuses?.critResistBonus ?? 0), 0, 0.9)
  player.critMult = stats.critMult + (heroBonuses?.critMultBonus ?? 0)
  player.atkCapBonus = Math.max(0, stats.atkCapBonus + (heroBonuses?.atkCapBonus ?? 0))
  player.atkSpeed = stats.atkSpeed + (heroBonuses?.atkSpeedBonus ?? 0)
  player.attackW = stats.attackW
  player.maxTargets = stats.maxTargets
  player.maxHp = stats.maxHp
  player.def = stats.def + (heroBonuses?.defBonus ?? 0)
  player.moveSpeed = stats.moveSpeed

  if (refillHp) {
    player.hp = player.maxHp
  } else if (player.maxHp > oldMax) {
    player.hp = Math.min(player.maxHp, player.hp + (player.maxHp - oldMax))
  } else if (player.hp > player.maxHp) {
    player.hp = player.maxHp
  }
  if (world !== undefined) {
    syncHeroProfileFromPlayer(world)
  }
}

export function grantPlayerExp(_world: MapleWorld, _expGain: number): boolean {
  return false
}

export function isNearBlacksmith(_world: MapleWorld): boolean {
  return false
}

export function isNearEnchanter(_world: MapleWorld): boolean {
  return false
}
