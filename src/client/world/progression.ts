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
  const wCfg = CONFIG.UPGRADE.WEAPON
  let spd = wCfg.ATK_SPEED_BASE + weaponLv * wCfg.ATK_SPEED_STEP
  if (weaponLv >= wCfg.TIER1_LV) spd += wCfg.TIER1_SPEED_BONUS
  if (weaponLv >= wCfg.TIER2_LV) spd += wCfg.TIER2_SPEED_BONUS
  if (weaponLv >= wCfg.TIER3_LV) spd += wCfg.TIER3_SPEED_BONUS
  if (weaponLv >= wCfg.TIER4_LV) spd += wCfg.TIER4_SPEED_BONUS
  return spd
}

export function formatAtkSpeedPct(atkSpeed: number): number {
  return Math.round((atkSpeed / CONFIG.UPGRADE.WEAPON.ATK_SPEED_BASE) * 100)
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
  const wCfg = CONFIG.UPGRADE.WEAPON
  const aCfg = CONFIG.UPGRADE.ARMOR

  const levelBonusAtk = (level - 1) * 3
  const levelBonusHp = (level - 1) * 15
  const levelBonusDef = Math.floor((level - 1) / 2)
  const msBonus = computeLevelMilestoneBonuses(hero.id, level)

  const atk = Math.max(
    1,
    hero.baseAtk + levelBonusAtk + weaponLv * wCfg.ATK_PER_LV + weapon.bonusAtk
  )
  const crit = Math.max(
    0,
    hero.baseCrit + weaponLv * wCfg.CRIT_PER_LV + weapon.bonusCrit + msBonus.critBonus
  )
  const critResist = clamp(
    (hero.baseCritResist ?? CONFIG.PLAYER.BASE_CRIT_RESIST) +
      armorLv * aCfg.CRIT_RESIST_PER_LV +
      (weapon.bonusCritResist ?? 0) +
      msBonus.critResistBonus,
    0,
    0.85
  )
  const critMult = Math.max(
    1.2,
    (hero.baseCritMult ?? CONFIG.PLAYER.CRIT_MULT) +
      weaponLv * wCfg.CRIT_MULT_PER_LV +
      weapon.bonusCritMult +
      msBonus.critMultBonus
  )
  const atkCapBonus = Math.max(0, weapon.bonusAtkCap ?? 0)
  const atkSpeed = Math.max(0.65, computeWeaponAtkSpeed(weaponLv) + weapon.bonusAtkSpeed)
  const attackW = hero.attackW
  const maxTargets = hero.maxTargets

  const rawMaxHp = hero.baseHp + levelBonusHp + armorLv * aCfg.HP_PER_LV + weapon.bonusHp
  const maxHp = Math.max(40, Math.round(rawMaxHp * msBonus.maxHpMult))
  const def = Math.max(
    0,
    hero.baseDef + levelBonusDef + armorLv * aCfg.DEF_PER_LV + weapon.bonusDef + msBonus.defBonus
  )
  const moveSpeed = Math.max(
    180,
    armorLv >= aCfg.TIER1_LV ? hero.moveSpeed + aCfg.TIER1_SPEED_BONUS : hero.moveSpeed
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
