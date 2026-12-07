/**
 * 冒险岛风 2D RPG - 按英雄维度 (`heroId`) 隔离的成长与多实例武器库 + 全账号共享金币/附魔卷轴管理
 */

import {
  DEFAULT_HERO_ID,
  getDefaultWeaponForHero,
  getWeaponProto,
  isHeroId,
  PLAYABLE_HERO_IDS,
  type HeroId
} from '../characters/index'
import { createDefaultKeybindings } from '../ui/keybindings'
import {
  cloneKeybindingProfileSet,
  cloneMobileLayoutProfile,
  createDefaultMobileLayoutProfile
} from '../ui/mobile_layout'
import type { HeroSaveProfile, MapleWorld, WeaponInstance } from './types'

const MAX_WEAPONS_PER_HERO = 10

/** 为指定英雄构造带初始武器实例的独立默认档案 */
export function createDefaultHeroProfile(heroId: HeroId): HeroSaveProfile {
  const starter = getDefaultWeaponForHero(heroId)
  const starterInst: WeaponInstance = {
    uid: 0,
    protoId: starter.id,
    lv: 0,
    locked: true
  }
  return {
    heroId,
    level: 1,
    exp: 0,
    nextExp: 40,
    armorLv: 0,
    equippedWeaponId: starter.id,
    equippedWeaponUid: 0,
    weapons: [starterInst],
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
      lv: 0,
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

/** 将当前活动 `world.player` 上的镜像字段回写进 `world.heroProfiles[player.heroId]` */
export function syncHeroProfileFromPlayer(world: MapleWorld): void {
  const p = world.player
  const hid = resolveSafeHeroId(p.heroId)
  const profile = getHeroProfile(world, hid)

  profile.level = Math.max(1, Math.floor(p.level))
  profile.exp = Math.max(0, Math.floor(p.exp))
  profile.nextExp = Math.max(1, Math.floor(p.nextExp))
  profile.armorLv = Math.max(0, Math.floor(p.armorLv))

  const eqInst = findWeaponInstance(profile, p.equippedWeaponUid) ?? profile.weapons[0]
  if (eqInst !== undefined) {
    eqInst.lv = Math.max(0, Math.floor(p.weaponLv))
    profile.equippedWeaponUid = eqInst.uid
    profile.equippedWeaponId = eqInst.protoId
  }
  ensureHeroWeaponIntegrity(profile)

  profile.keybindings = cloneKeybindingProfileSet(world.keybindings)
  profile.mobileLayout = cloneMobileLayoutProfile(world.mobileLayout)
}

/** 将指定英雄档案字段加载到 `world.player` 镜像属性中（不负责重算派生战斗属性） */
export function syncPlayerFromHeroProfile(world: MapleWorld, heroId?: string): HeroSaveProfile {
  const p = world.player
  const hid = resolveSafeHeroId(heroId ?? p.heroId)
  const profile = getHeroProfile(world, hid)

  p.level = profile.level
  p.exp = profile.exp
  p.nextExp = profile.nextExp
  p.armorLv = profile.armorLv

  const eqInst = findWeaponInstance(profile, profile.equippedWeaponUid) ?? profile.weapons[0]
  p.equippedWeaponUid = eqInst.uid
  p.equippedWeaponId = eqInst.protoId
  p.weaponLv = eqInst.lv

  world.keybindings = cloneKeybindingProfileSet(profile.keybindings)
  world.mobileLayout = cloneMobileLayoutProfile(profile.mobileLayout)
  world.mobileLayoutVersion += 1
  return profile
}
