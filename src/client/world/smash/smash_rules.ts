/**
 * 悬崖击飞大乱斗（Cliff Smash Brawl）- 纯规则常量与击飞公式
 */

import { isHeroId, type HeroId } from '../../characters/index'
import { clamp } from '../utils'
import type { SmashOrbKind } from './smash_types'

export const SMASH_PREP_MAP_ID = 'smash_prep'
export const SMASH_ARENA_MAP_ID = 'smash_arena'
export const SMASH_PREP_COUNTDOWN_SEC = 30

export const SMASH_BLAST = {
  LEFT: 210,
  RIGHT: 1710,
  BOTTOM: 720,
  TOP: -100
} as const

export const SMASH_MAIN_ISLAND = {
  X0: 600,
  X1: 1320,
  Y: 560,
  CENTER_X: 960
} as const

export const SMASH_MATCH = {
  COUNTDOWN_SEC: 3.0,
  MATCH_END_RETURN_SEC: 10,
  DURATION_SEC: 120,
  RESPAWN_DELAY_SEC: 1.2,
  RESPAWN_INVULN_SEC: 1.8,
  RESPAWN_Y: 185,
  KO_CREDIT_WINDOW_SEC: 10.0,
  SPRING_VY: -780,
  SPRING_CD_SEC: 3.5,
  ORB_SPAWN_INTERVAL_SEC: 18.0,
  MAX_ORBS: 2,
  ORB_TTL_SEC: 16.0,
  ORB_RADIUS: 22,
  MAX_KNOCK_PCT: 300,
  GALE_DURATION_SEC: 10.0,
  GALE_MULT: 1.45,
  BOMB_RADIUS: 150,
  BOMB_ADD_PCT: 28,
  NECTAR_HEAL_PCT: 40,
  GUARD_MAX_STAMINA: 100,
  GUARD_REGEN_PER_SEC: 24,
  GUARD_REGEN_DELAY_SEC: 1.1,
  GUARD_BREAK_STUN_SEC: 1.2,
  GUARD_BLOCK_PCT_RATIO: 0.2,
  GUARD_BREAK_BONUS_PCT: 25
} as const

/** 职业体重抗击飞系数（越重越稳） */
export const SMASH_HERO_WEIGHT: Record<HeroId, number> = {
  noelle: 0.84,
  diluc: 0.94,
  jean: 1.0,
  tartaglia: 1.04
}

export function getSmashHeroWeight(heroId: string | undefined): number {
  return isHeroId(heroId) ? SMASH_HERO_WEIGHT[heroId] : 1.0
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
  if (kind === 'gale') return '★ 狂风神力'
  if (kind === 'bomb') return '✦ 冲击爆弹'
  return '◈ 圣泉甘露'
}

export interface SmashRuleSection {
  readonly title: string
  readonly lines: readonly string[]
}

/** 玩法与击飞规则页签文本（仅使用白名单 BMP 符号） */
export const SMASH_RULE_SECTIONS: readonly SmashRuleSection[] = [
  {
    title: '● 胜负与 KO 规则',
    lines: [
      '1. 血条不会致死，受击只累积「击飞值 %」（最高 300%）。',
      '2. 击飞值越高，挨打飞得越远；跌出左/右/下/上四向边界才算 KO。',
      '3. 默认每人 3 命，120 秒内最后存活者胜出；超时按 剩余命数 > KO数 > 低击飞值 判定。'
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
    title: '● 地图机关与道具球',
    lines: [
      '· 主岛左右内侧各设 1 个苍风弹簧垫，踩踏直接高跃上台（CD 3.5s）。',
      '· 每 18 秒随机刷新道具球：★狂风神力(10s 击飞×1.45)、✦冲击爆弹(范围+28%炸飞)、◈圣泉甘露(减40%击飞值)。'
    ]
  },
  {
    title: '● 四位原神参战角色',
    lines: [
      '· 达达利亚(体重1.04)：E切换水弓/双刃，断流印记引爆水爆；弓Q返能、近战Q清场。',
      '· 诺艾尔(体重0.84)：最稳重甲！E护心铠6s抗击退岩盾，Q大扫除8s超长黄金巨剑。',
      '· 迪卢克(体重0.94)：E逆焰之刃3连突进挑飞爆推，Q黎明全图不死鸟+6s火附魔。',
      '· 琴(体重1.00)：E风压剑长按吸人一炮吹飞，Q蒲公英之风6s领域弹退敌方并降击飞值。'
    ]
  }
]
