/**
 * 冒险岛风 2D RPG - 按英雄维度 (`heroId`) 隔离的成长与多实例武器库 + 全账号共享金币/附魔卷轴管理
 */

import {
  DEFAULT_HERO_ID,
  getDefaultWeaponForHero,
  getWeaponProto,
  getWeaponSeasonTier,
  isHeroId,
  PLAYABLE_HERO_IDS,
  PROTECT_STONE_TIERS,
  type HeroId,
  type ProtectStoneTier
} from '../characters/index'
import { createDefaultKeybindings } from '../ui/keybindings'
import {
  cloneKeybindingProfileSet,
  cloneMobileLayoutProfile,
  createDefaultMobileLayoutProfile
} from '../ui/mobile_layout'
import type { HeroSaveProfile, MapleWorld, WeaponInstance } from './types'

const MAX_WEAPONS_PER_HERO = 10

export function createEmptyTierCounts(): Record<ProtectStoneTier, number> {
  return { 10: 0, 11: 0, 12: 0, 13: 0, 14: 0, 15: 0 }
}

/** 为指定英雄构造带初始武器实例的独立默认档案 */
export function createDefaultHeroProfile(heroId: HeroId): HeroSaveProfile {
  const starter = getDefaultWeaponForHero(heroId)
  const starterInst: WeaponInstance = {
    uid: 0,
    protoId: starter.id,
    lv: 0,
    prefixId: 0,
    suffixId: 0,
    locked: true
  }
  return {
    heroId,
    level: 1,
    exp: 0,
    nextExp: 40,
    coins: 0,
    stones: 0,
    armorLv: 0,
    armorPrefixId: 0,
    armorSuffixId: 0,
    equippedWeaponId: starter.id,
    equippedWeaponUid: 0,
    weapons: [starterInst],
    weaponLvs: { [starter.id]: 0 },
    protectStones: createEmptyTierCounts(),
    upgradeScrolls: createEmptyTierCounts(),
    reachedEndlessMilestones: {},
    claimedEndlessMilestones: {},
    reachedChallenges: {},
    claimedChallenges: {},
    equippedTitleCode: 0,
    keybindings: createDefaultKeybindings(),
    mobileLayout: createDefaultMobileLayoutProfile()
  }
}

/** 初始化全部可玩英雄的独立档案表 */
export function createInitialHeroProfiles(): Record<HeroId, HeroSaveProfile> {
  const table: Partial<Record<HeroId, HeroSaveProfile>> = {}
  for (let i = 0; i < PLAYABLE_HERO_IDS.length; i++) {
    const hid = PLAYABLE_HERO_IDS[i]
    table[hid] = createDefaultHeroProfile(hid)
  }
  return table as Record<HeroId, HeroSaveProfile>
}

export function resolveSafeHeroId(heroId: string | undefined): HeroId {
  return isHeroId(heroId) ? heroId : DEFAULT_HERO_ID
}

/** 判断指定英雄是否已达成某层深渊里程碑 */
export function isHeroMilestoneReached(world: MapleWorld, floor: number, heroId?: string): boolean {
  const hid = resolveSafeHeroId(heroId ?? world.player.heroId)
  const prof = getHeroProfile(world, hid)
  return (
    prof.reachedEndlessMilestones[floor] === true || prof.claimedEndlessMilestones[floor] === true
  )
}

/** 判断指定英雄是否已领取某层深渊里程碑奖励 */
export function isHeroMilestoneClaimed(world: MapleWorld, floor: number, heroId?: string): boolean {
  const hid = resolveSafeHeroId(heroId ?? world.player.heroId)
  return getHeroProfile(world, hid).claimedEndlessMilestones[floor] === true
}

/** 判断指定英雄是否已达成某项 Boss 挑战首通 */
export function isHeroChallengeReached(
  world: MapleWorld,
  challengeId: string,
  heroId?: string
): boolean {
  const hid = resolveSafeHeroId(heroId ?? world.player.heroId)
  const prof = getHeroProfile(world, hid)
  return (
    prof.reachedChallenges[challengeId] === true || prof.claimedChallenges[challengeId] === true
  )
}

/** 判断指定英雄是否已领取某项 Boss 挑战首通奖励 */
export function isHeroChallengeClaimed(
  world: MapleWorld,
  challengeId: string,
  heroId?: string
): boolean {
  const hid = resolveSafeHeroId(heroId ?? world.player.heroId)
  return getHeroProfile(world, hid).claimedChallenges[challengeId] === true
}

/** 为指定英雄武器库分配下一个可用实例 UID */
export function allocNextWeaponUid(profile: HeroSaveProfile): number {
  let maxUid = 0
  for (let i = 0; i < profile.weapons.length; i++) {
    if (profile.weapons[i].uid > maxUid) maxUid = profile.weapons[i].uid
  }
  return maxUid + 1
}

/** 查找指定英雄档案中的武器实例 */
export function findWeaponInstance(
  profile: HeroSaveProfile,
  uid: number
): WeaponInstance | undefined {
  for (let i = 0; i < profile.weapons.length; i++) {
    if (profile.weapons[i].uid === uid) return profile.weapons[i]
  }
  return undefined
}

/** 根据 weapons 列表重建兼容的 weaponLvs 映射（保留各原型最高强化等级） */
export function rebuildWeaponLvsCompat(profile: HeroSaveProfile): void {
  const map: Record<string, number> = {}
  for (let i = 0; i < profile.weapons.length; i++) {
    const inst = profile.weapons[i]
    const prev = map[inst.protoId]
    if (prev === undefined || inst.lv > prev) {
      map[inst.protoId] = inst.lv
    }
  }
  profile.weaponLvs = map
}

/** 确保指定英雄拥有有效的初始武器实例与装备索引 */
export function ensureHeroWeaponIntegrity(profile: HeroSaveProfile): void {
  const starter = getDefaultWeaponForHero(profile.heroId)
  if (!Array.isArray(profile.weapons)) {
    profile.weapons = []
  }

  // 清理非本英雄或无效原型的脏实例
  const cleaned: WeaponInstance[] = []
  let hasStarter = false
  for (let i = 0; i < profile.weapons.length; i++) {
    const inst = profile.weapons[i]
    const proto = getWeaponProto(inst.protoId)
    if (proto === undefined || proto.heroId !== profile.heroId) continue
    if (inst.uid === 0) {
      hasStarter = true
      inst.locked = true
    }
    cleaned.push(inst)
  }
  if (!hasStarter) {
    cleaned.unshift({
      uid: 0,
      protoId: starter.id,
      lv: Math.max(0, Math.floor(profile.weaponLvs[starter.id] ?? 0)),
      prefixId: 0,
      suffixId: 0,
      locked: true
    })
  }
  profile.weapons = cleaned

  let eqInst = findWeaponInstance(profile, profile.equippedWeaponUid)
  if (eqInst === undefined) {
    for (let i = 0; i < profile.weapons.length; i++) {
      if (profile.weapons[i].protoId === profile.equippedWeaponId) {
        eqInst = profile.weapons[i]
        break
      }
    }
  }
  if (eqInst === undefined) {
    eqInst = profile.weapons[0]
  }
  profile.equippedWeaponUid = eqInst.uid
  profile.equippedWeaponId = eqInst.protoId
  rebuildWeaponLvsCompat(profile)
}

/** 获取指定英雄（缺省为当前激活英雄）的独立资源与武器档案 */
export function getHeroProfile(world: MapleWorld, heroId?: string): HeroSaveProfile {
  const hid = resolveSafeHeroId(heroId ?? world.player.heroId)
  let profile = world.heroProfiles[hid]
  if (profile === undefined) {
    profile = createDefaultHeroProfile(hid)
    world.heroProfiles[hid] = profile
  }
  ensureHeroWeaponIntegrity(profile)
  return profile
}

/** 将当前活动 `world.player` 上的镜像字段回写进 `world.heroProfiles[player.heroId]` 与共享金币 */
export function syncHeroProfileFromPlayer(world: MapleWorld): void {
  const p = world.player
  const hid = resolveSafeHeroId(p.heroId)
  const profile = getHeroProfile(world, hid)

  // 金币全角色共享：以当前 player.coins 回写至 world.sharedCoins
  world.sharedCoins = Math.max(0, Math.floor(p.coins))
  profile.coins = world.sharedCoins

  profile.level = Math.max(1, Math.floor(p.level))
  profile.exp = Math.max(0, Math.floor(p.exp))
  profile.nextExp = Math.max(1, Math.floor(p.nextExp))
  profile.stones = Math.max(0, Math.floor(p.stones))
  profile.armorLv = Math.max(0, Math.floor(p.armorLv))
  profile.armorPrefixId = Math.max(0, Math.floor(p.armorPrefixId))
  profile.armorSuffixId = Math.max(0, Math.floor(p.armorSuffixId))

  const eqInst = findWeaponInstance(profile, p.equippedWeaponUid) ?? profile.weapons[0]
  if (eqInst !== undefined) {
    eqInst.lv = Math.max(0, Math.floor(p.weaponLv))
    eqInst.prefixId = Math.max(0, Math.floor(p.weaponPrefixId))
    eqInst.suffixId = Math.max(0, Math.floor(p.weaponSuffixId))
    profile.equippedWeaponUid = eqInst.uid
    profile.equippedWeaponId = eqInst.protoId
  }
  ensureHeroWeaponIntegrity(profile)

  for (let i = 0; i < PROTECT_STONE_TIERS.length; i++) {
    const tier: ProtectStoneTier = PROTECT_STONE_TIERS[i]
    profile.protectStones[tier] = Math.max(0, Math.floor(p.protectStones[tier] ?? 0))
    profile.upgradeScrolls[tier] = Math.max(0, Math.floor(p.upgradeScrolls[tier] ?? 0))
  }
  profile.keybindings = cloneKeybindingProfileSet(world.keybindings)
  profile.mobileLayout = cloneMobileLayoutProfile(world.mobileLayout)
}

/** 将指定英雄档案字段与全账号共享金币加载到 `world.player` 镜像属性中（不负责重算派生战斗属性） */
export function syncPlayerFromHeroProfile(world: MapleWorld, heroId?: string): HeroSaveProfile {
  const p = world.player
  const hid = resolveSafeHeroId(heroId ?? p.heroId)
  const profile = getHeroProfile(world, hid)

  p.level = profile.level
  p.exp = profile.exp
  p.nextExp = profile.nextExp
  // 全角色共享金币
  p.coins = Math.max(0, Math.floor(world.sharedCoins))
  profile.coins = p.coins
  p.stones = profile.stones
  p.armorLv = profile.armorLv
  p.armorPrefixId = profile.armorPrefixId
  p.armorSuffixId = profile.armorSuffixId

  const eqInst = findWeaponInstance(profile, profile.equippedWeaponUid) ?? profile.weapons[0]
  p.equippedWeaponUid = eqInst.uid
  p.equippedWeaponId = eqInst.protoId
  p.weaponLv = eqInst.lv
  p.weaponPrefixId = eqInst.prefixId
  p.weaponSuffixId = eqInst.suffixId

  p.weaponLvs = {}
  for (const wid in profile.weaponLvs) {
    const lv = profile.weaponLvs[wid]
    if (lv !== undefined) {
      p.weaponLvs[wid] = lv
    }
  }

  for (let i = 0; i < PROTECT_STONE_TIERS.length; i++) {
    const tier: ProtectStoneTier = PROTECT_STONE_TIERS[i]
    p.protectStones[tier] = profile.protectStones[tier] ?? 0
    p.upgradeScrolls[tier] = profile.upgradeScrolls[tier] ?? 0
  }
  world.keybindings = cloneKeybindingProfileSet(profile.keybindings)
  world.mobileLayout = cloneMobileLayoutProfile(profile.mobileLayout)
  world.mobileLayoutVersion += 1
  return profile
}

/** 向全账号共享附魔卷轴背包发放卷轴 */
export function grantEnchantScroll(_world: MapleWorld, _enchantId: number, _count = 1): boolean {
  return false
}

export interface HeroResourcePatch {
  readonly coins?: number
  readonly stones?: number
  readonly protectTier?: ProtectStoneTier
  readonly protectCount?: number
  readonly scrollTier?: ProtectStoneTier
  readonly scrollCount?: number
  readonly weaponId?: string
  readonly enchantId?: number
  readonly enchantCount?: number
}

export interface GrantHeroResourceResult {
  readonly targetHeroId: HeroId
  /** 武器库已满时自动折算为金币与强化石（常规拾取与盲盒入口已前置拦截，要求玩家手动分解） */
  readonly duplicateWeapon: boolean
  readonly coinBonus: number
  readonly stoneBonus: number
  readonly newWeaponUid?: number
}

/** 判断指定英雄的武器库是否已满（满仓时应提醒玩家按 V 手动分解旧武器，绝不自动篡改背包） */
export function isHeroWeaponBagFull(world: MapleWorld, heroId?: string): boolean {
  const targetHeroId = resolveSafeHeroId(heroId ?? world.player.heroId)
  return getHeroProfile(world, targetHeroId).weapons.length >= MAX_WEAPONS_PER_HERO
}

/**
 * 向指定 `heroId` 发放资源/武器（金币与附魔卷轴自动进入全账号共享池；
 * 同名武器在武器库未满时作为全新独立实例入库，方便贴不同附魔）。
 */
export function grantHeroResource(
  world: MapleWorld,
  heroId: string | undefined,
  patch: HeroResourcePatch
): GrantHeroResourceResult {
  const targetHeroId = resolveSafeHeroId(heroId ?? world.player.heroId)
  if (resolveSafeHeroId(world.player.heroId) === targetHeroId) {
    syncHeroProfileFromPlayer(world)
  } else {
    world.sharedCoins = Math.max(0, Math.floor(world.player.coins))
  }
  const profile = getHeroProfile(world, targetHeroId)

  if (patch.coins !== undefined && patch.coins > 0) {
    world.sharedCoins += Math.floor(patch.coins)
  }
  if (patch.stones !== undefined && patch.stones > 0) {
    profile.stones += Math.floor(patch.stones)
  }
  if (
    patch.protectTier !== undefined &&
    patch.protectCount !== undefined &&
    patch.protectCount > 0
  ) {
    profile.protectStones[patch.protectTier] =
      (profile.protectStones[patch.protectTier] ?? 0) + Math.floor(patch.protectCount)
  }
  if (patch.scrollTier !== undefined && patch.scrollCount !== undefined && patch.scrollCount > 0) {
    profile.upgradeScrolls[patch.scrollTier] =
      (profile.upgradeScrolls[patch.scrollTier] ?? 0) + Math.floor(patch.scrollCount)
  }
  if (patch.enchantId !== undefined && patch.enchantId > 0) {
    grantEnchantScroll(world, patch.enchantId, patch.enchantCount ?? 1)
  }

  let duplicateWeapon = false
  let coinBonus = 0
  let stoneBonus = 0
  let newWeaponUid: number | undefined = undefined
  if (patch.weaponId !== undefined) {
    const wProto = getWeaponProto(patch.weaponId)
    if (wProto !== undefined && wProto.heroId === targetHeroId) {
      if (profile.weapons.length >= MAX_WEAPONS_PER_HERO) {
        // 绝不自动修改或删除玩家背包内的已有武器；若绕过前置检查触发满仓，仅做兜底折算
        duplicateWeapon = true
        const seasonTier = getWeaponSeasonTier(wProto)
        coinBonus = 150 + seasonTier * 180
        stoneBonus = 3 + seasonTier * 4
        world.sharedCoins += coinBonus
        profile.stones += stoneBonus
      } else {
        const uid = allocNextWeaponUid(profile)
        profile.weapons.push({
          uid,
          protoId: wProto.id,
          lv: 0,
          prefixId: 0,
          suffixId: 0,
          locked: false
        })
        newWeaponUid = uid
        rebuildWeaponLvsCompat(profile)
      }
    }
  }

  world.player.coins = world.sharedCoins
  profile.coins = world.sharedCoins
  if (resolveSafeHeroId(world.player.heroId) === targetHeroId) {
    syncPlayerFromHeroProfile(world, targetHeroId)
  }

  return {
    targetHeroId,
    duplicateWeapon,
    coinBonus,
    stoneBonus,
    ...(newWeaponUid !== undefined ? { newWeaponUid } : {})
  }
}
