/**
 * 悬崖击飞大乱斗（Cliff Smash Brawl）- 纯规则常量与击飞公式
 */

import { isHeroId, type HeroId } from '../../characters/index'
import { clamp } from '../utils'
import type { SmashOrbKind } from './smash_types'

export const SMASH_PREP_MAP_ID = 'smash_prep'
export const SMASH_ARENA_MAP_ID = 'smash_arena'
export const KOTH_ARENA_MAP_ID = 'koth_arena'
export const SMASH_PREP_COUNTDOWN_SEC = 15
export const ARENA_MAP_ROLL_SEC = 2.6
export const ARENA_HERO_PICK_SEC = 15.0

export function isArenaBattleMapId(mapId: string): boolean {
  return mapId === SMASH_ARENA_MAP_ID || mapId === KOTH_ARENA_MAP_ID
}

export const SMASH_BLAST = {
  LEFT: 90,
  RIGHT: 2470,
  BOTTOM: 880,
  TOP: -140
} as const

export const SMASH_MAIN_ISLAND = {
  X0: 840,
  X1: 1720,
  Y: 630,
  CENTER_X: 1280
} as const

export const SMASH_MATCH = {
  COUNTDOWN_SEC: 3.0,
  MATCH_END_RETURN_SEC: 10,
  DURATION_SEC: 120,
  RESPAWN_DELAY_SEC: 1.2,
  RESPAWN_INVULN_SEC: 1.8,
  RESPAWN_Y: 205,
  KO_CREDIT_WINDOW_SEC: 10.0,
  HP_BREAK_BONUS_PCT: 40,
  HP_BREAK_STUN_SEC: 1.2,
  SPRING_VY: -780,
  SPRING_CD_SEC: 3.5,
  ORB_INITIAL_DELAY_SEC: 5.0,
  ORB_SPAWN_INTERVAL_SEC: 10.5,
  MAX_ORBS: 3,
  ORB_TTL_SEC: 22.0,
  ORB_RADIUS: 24,
  MAX_KNOCK_PCT: 300,
  GALE_DURATION_SEC: 10.0,
  GALE_MULT: 1.55,
  GALE_DMG_MULT: 1.3,
  GALE_HOLD_SPEED_MULT: 1.15,
  GALE_BUFF_SPEED_MULT: 1.25,
  BOMB_RADIUS: 195,
  BOMB_ADD_PCT: 42,
  BOMB_KOTH_DAMAGE: 360,
  LANCE_ADD_PCT: 32,
  LANCE_KOTH_DAMAGE: 280,
  LANCE_SPEED: 1080,
  LANCE_STUN_SEC: 0.9,
  NECTAR_HEAL_PCT: 65,
  NECTAR_HP_RATIO: 0.5,
  NECTAR_KOTH_HEAL_RATIO: 0.45,
  NECTAR_BUFF_SEC: 4.5,
  NECTAR_DMG_REDUCE: 0.75,
  NECTAR_AURA_RADIUS: 220,
  NECTAR_SP_GAIN: 20,
  NECTAR_ALLY_SP_GAIN: 12,
  NECTAR_HOLD_SP_PER_SEC: 4,
  GALE_ACTIVATE_SP_GAIN: 12,
  INITIAL_SP: 0,
  HIT_SP_MULT: 0.55,
  OUT_OF_COMBAT_HEAL_DELAY_SEC: 5.0,
  OUT_OF_COMBAT_HEAL_RATIO_PER_SEC: 0.06,
  OUT_OF_COMBAT_HEAL_TICK_SEC: 1.0,
  GUARD_MAX_STAMINA: 100,
  GUARD_REGEN_PER_SEC: 24,
  GUARD_REGEN_DELAY_SEC: 1.1,
  GUARD_BREAK_STUN_SEC: 1.2,
  GUARD_BLOCK_PCT_RATIO: 0.2,
  GUARD_BREAK_BONUS_PCT: 25
} as const

/** 职业体重抗击飞系数（越重越稳） */
export const SMASH_HERO_WEIGHT: Record<HeroId, number> = {
  noelle: 0.88,
  diluc: 0.94,
  jean: 1.0,
  tartaglia: 0.98
}

export function getSmashHeroWeight(heroId: string | undefined): number {
  return isHeroId(heroId) ? SMASH_HERO_WEIGHT[heroId] : 1.0
}

export function computeSmashHitSpGain(rawSp: number): number {
  if (rawSp <= 0) return 0
  return Math.max(1, Math.round(rawSp * SMASH_MATCH.HIT_SP_MULT))
}

/**
 * 计算单次命中的击飞值增量（Δ%）
 * 直接读取既有招式表 mult 与 sourceKind，不硬编码每个技能单独数值。
 */
export function computeSmashKnockDelta(
  moveMult: number,
  sourceKind: string,
  isCrit: boolean,
  isCounter: boolean,
  hasGaleBuff: boolean,
  isBlocked: boolean,
  isMultiHit: boolean
): number {
  const basePct = clamp(Math.round(moveMult * 10), 4, 28)
  let typeMult = 1.0
  if (sourceKind === 'attack') {
    typeMult = 0.85
  } else if (sourceKind === 'skill') {
    typeMult = 1.1
  } else if (sourceKind === 'ult') {
    typeMult = 1.25
  }
  let raw = basePct * typeMult
  if (isMultiHit && sourceKind === 'ult') {
    raw = Math.min(10, raw)
  }
  if (isCrit) raw *= 1.2
  if (isCounter) raw *= 1.15
  if (hasGaleBuff) raw *= SMASH_MATCH.GALE_MULT

  if (isBlocked) {
    return Math.max(1, Math.round(raw * SMASH_MATCH.GUARD_BLOCK_PCT_RATIO))
  }
  return Math.max(1, Math.round(raw))
}

export function computeSmashLaunchVelocity(
  _attackerHeroId: string,
  defenderHeroId: string,
  _moveKey: string,
  knockX: number,
  launchY: number,
  sourceKind: string,
  newKnockPct: number,
  hasGaleBuff: boolean
): { readonly vx: number; readonly vy: number; readonly hitstun: number } {
  const absK = Math.abs(knockX)
  let baseVx: number
  if (sourceKind === 'attack') {
    baseVx = clamp(160 + absK * 1.35, 160, 320)
  } else if (sourceKind === 'ult') {
    baseVx = clamp(320 + absK * 1.4, 320, 560)
  } else {
    baseVx = clamp(240 + absK * 1.35, 240, 480)
  }

  const pctScale = 0.78 + newKnockPct / 82 + (newKnockPct > 100 ? (newKnockPct - 100) / 140 : 0)
  const weightMult = getSmashHeroWeight(defenderHeroId)
  const buffMult = hasGaleBuff ? SMASH_MATCH.GALE_MULT : 1.0
  const vx = clamp(baseVx * pctScale * weightMult * buffMult, 140, 1420)

  let vy = 0
  if (launchY < 0) {
    vy = -clamp(Math.abs(launchY) * 0.72 + newKnockPct * 1.35, 220, 540)
  } else if (sourceKind !== 'attack' || newKnockPct >= 45) {
    vy = -clamp(160 + newKnockPct * 1.45, 160, 420)
  }

  const hitstun =
    sourceKind === 'attack'
      ? clamp(0.18 + newKnockPct / 480, 0.18, 0.42)
      : clamp(0.32 + newKnockPct / 210, 0.32, 0.95)
  return { vx, vy, hitstun }
}

export type SmashKnockTier = 'safe' | 'warn' | 'danger' | 'lethal'

export function getSmashKnockTier(knockPct: number): SmashKnockTier {
  if (knockPct >= 160) return 'lethal'
  if (knockPct >= 100) return 'danger'
  if (knockPct >= 50) return 'warn'
  return 'safe'
}

export function formatSmashStocks(stocks: number, maxStocks: number): string {
  const aliveDots = Math.max(0, Math.min(maxStocks, stocks))
  let s = ''
  for (let i = 0; i < aliveDots; i++) s += '●'
  for (let i = aliveDots; i < maxStocks; i++) s += '○'
  return s
}

export function getSmashOrbLabel(kind: SmashOrbKind): string {
  if (kind === 'bomb') return '✦ 高爆炎弹'
  if (kind === 'lance') return '◈ 雷晶飞矛'
  if (kind === 'gale') return '★ 狂风战魂'
  return '◆ 圣泉宝瓶'
}

export function getSmashOrbShortVerb(kind: SmashOrbKind): string {
  if (kind === 'bomb') return '投掷'
  if (kind === 'lance') return '发射'
  if (kind === 'gale') return '解放'
  return '饮用'
}

export function getSmashOrbDetailDesc(kind: SmashOrbKind): string {
  if (kind === 'bomb') {
    return '按[F]/道具钮向前抛投烈焰爆弹，命中或落地触发195px大爆炸，高伤+强击飞震退周围敌人！'
  }
  if (kind === 'lance') {
    return '按[F]/道具钮直线超高速发射雷晶飞矛，贯穿远距狙击敌人，造成强力击飞与0.9s麻痹硬直！'
  }
  if (kind === 'gale') {
    return '持握即+15%移速；按[F]/道具钮释放狂风震波进入10s超载：击飞×1.55、伤害×1.30、移速+25%！'
  }
  return '持握每秒+4能量；按[F]/道具钮饮用展开220px圣泉光环：清65%击飞值/大幅回血(矿坑奶队友)+4.5s减伤25%！'
}

export interface SmashRuleSection {
  readonly title: string
  readonly lines: readonly string[]
}

/** 玩法与击飞规则页签文本（仅使用白名单 BMP 符号） */
export const SMASH_RULE_SECTIONS: readonly SmashRuleSection[] = [
  {
    title: '● 胜负与双轨击溃规则（方案 A）',
    lines: [
      '1. 受击会同时扣减「血量 HP」并累积「击飞值 %」（最高 300%）；跌出四向深渊边界算 KO。',
      '2. 若血量率先被打空，触发【破防击溃】：眩晕 1.2s、立即暴增 +40% 击飞值，随后血量回满！',
      '3. 连续 5 秒未受击将进入脱战回血，每秒恢复 6% 最大生命值；能量主要通过命中敌人与圣泉道具积攒。',
      '4. 默认每人 3 命，120 秒内最后存活者胜出；超时按 剩余命数 > KO数 > 低击飞值 判定。'
    ]
  },
  {
    title: '● 击飞值计算、体力条与闪避',
    lines: [
      '· 增量公式：基础(倍率×10) × 招式系数(普攻0.85 / 战技1.10 / 大招1.25)，暴击×1.20、破招×1.15。',
      '· 体力条上限 100，每次闪避消耗 35 体力并附带无敌帧，防止无限闪避！',
      '· 色阶提示：0~49% 白(安全) · 50~99% 金(警戒) · 100~159% 橙(危险) · 160%+ 红(斩杀)。'
    ]
  },
  {
    title: '● 战略大图机关与主动道具（按 F 使用）',
    lines: [
      '· 2560px 大图设 4 个苍风弹簧垫；每 10.5 秒最多刷新 3 个道具球，拾取后自带周身特效，按 F 或点道具槽发射/触发！',
      '· ✦高爆炎弹(抛投大爆破) · ◈雷晶飞矛(超高速远程狙击麻痹) · ★狂风战魂(风压震退+10s超载) · ◆圣泉宝瓶(清65%击飞+群奶减伤)。'
    ]
  },
  {
    title: '● 四位参战角色定位（已平衡调优）',
    lines: [
      '· 达达利亚(体重0.98)：远距水弓风筝+近战双刃，断流引爆兼具高血伤与强击飞！',
      '· 诺艾尔(体重0.88)：E护心铠4.5s岩盾(有180点耐久可击碎，CD 8.5s)，Q大扫除6s黄金巨剑。',
      '· 迪卢克(体重0.94)：E逆焰3连突进挑飞，Q黎明不死鸟中远距火凤压制+6s火附魔。',
      '· 琴(体重1.00)：E风压剑蓄力吸人吹飞(受击打断)，Q蒲公英领域持续回血/降击飞并弹退敌人。'
    ]
  }
]
