/**
 * 悬崖击飞大乱斗（Cliff Smash Brawl）- 纯规则常量与击飞公式
 */

import { isHeroId, type HeroId } from '../../characters/index'
import { CONFIG } from '../../config'
import { clamp } from '../utils'
import type { MatchPaceStage, SmashOrbKind } from './smash_types'

export const SMASH_PREP_MAP_ID = 'smash_prep'
export const SMASH_ARENA_MAP_ID = 'smash_arena'
export const KOTH_ARENA_MAP_ID = 'koth_arena'
export const SMASH_PREP_COUNTDOWN_SEC = CONFIG.SMASH.ONLINE_PREP_COUNTDOWN_SEC
export const ARENA_MAP_ROLL_SEC = 3.6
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
  DEFAULT_STOCKS: CONFIG.SMASH.DEFAULT_STOCKS,
  COUNTDOWN_SEC: 3.0,
  MATCH_END_RETURN_SEC: 10,
  DURATION_SEC: CONFIG.SMASH.MATCH_DURATION_SEC,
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
  OUT_OF_COMBAT_HEAL_DELAY_SEC: CONFIG.SMASH.OUT_OF_COMBAT_HEAL_DELAY_SEC,
  OUT_OF_COMBAT_HEAL_RATIO_PER_SEC: CONFIG.SMASH.OUT_OF_COMBAT_HEAL_RATIO_PER_SEC,
  OUT_OF_COMBAT_HEAL_TICK_SEC: CONFIG.SMASH.OUT_OF_COMBAT_HEAL_TICK_SEC,
  GUARD_MAX_STAMINA: 100,
  GUARD_REGEN_PER_SEC: 24,
  GUARD_REGEN_DELAY_SEC: 1.1,
  GUARD_BREAK_STUN_SEC: 1.2,
  GUARD_BLOCK_PCT_RATIO: 0.2,
  GUARD_BREAK_BONUS_PCT: 25,
  ELEM_AURA_SEC: 6.0,
  VAPORIZE_MULT: 1.35,
  SWIRL_MULT: 1.18,
  SWIRL_RADIUS: 175,
  CRYSTAL_SHIELD_SEC: 8.0,
  CRYSTAL_DMG_REDUCE: 0.55,
  CRYSTAL_KNOCK_REDUCE: 0.45,
  ALLY_GUARD_SEC: 2.5,
  ALLY_GUARD_RADIUS: 240,
  ALLY_GUARD_DMG_REDUCE: 0.8,
  ALLY_GUARD_KNOCK_REDUCE: 0.75,
  COOP_SUCTION_MULT: 1.22,
  JUST_DODGE_WINDOW_SEC: 0.18,
  JUST_DODGE_STAMINA_REFUND: 22,
  JUST_DODGE_COUNTER_SEC: 2.5,
  JUST_DODGE_COUNTER_MULT: 1.3,
  CLASH_CD_SEC: 0.55,
  CLASH_PUSH_VX: 440,
  CLASH_PUSH_VY: -175,
  CLASH_RECOIL_SEC: 0.22,
  CLASH_INVULN_SEC: 0.24,
  CLASH_CANCEL_WINDOW_SEC: 0.12,
  CLASH_SP_REWARD: 10,
  CLASH_STAMINA_REWARD: 15,
  CLASH_HEAVY_WIN_MULT: 1.15,
  DODGE_HEAVY_SEC: 2.2,
  DODGE_HEAVY_CLASH_MULT: 1.35,
  AIR_SPIKE_VY: 560,
  EDGE_PRESSURE_SP_MULT: 1.5,
  WEATHER_INTERVAL_SEC: 24.0,
  WEATHER_WARN_SEC: 3.5,
  WEATHER_DURATION_SEC: 7.0,
  WEATHER_WIND_PUSH_VX: 85,
  WEATHER_WIND_KNOCK_MULT: 1.3,
  LEAD_KO_TEAM_SP: 25,
  COMBO_RESET_SEC: 1.35,
  COMBO_PROTECT_HITS: 4,
  COMBO_PROTECT_INVULN_SEC: 0.95,
  AIR_RECOVER_MIN_HURT_SEC: 0.16,
  AIR_RECOVER_CD_SEC: 3.5,
  AIR_RECOVER_INVULN_SEC: 0.42,
  AIR_RECOVER_UP_VY: -210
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

export function getMatchPaceStage(matchTimer: number): MatchPaceStage {
  if (matchTimer <= 0) return 2
  if (matchTimer <= CONFIG.SMASH.ACCEL_REMAIN_SEC) return 1
  return 0
}

export function formatMatchClock(sec: number): string {
  const total = Math.max(0, Math.ceil(sec))
  const m = Math.floor(total / 60)
  const s = total % 60
  const mStr = m < 10 ? `0${m}` : `${m}`
  const sStr = s < 10 ? `0${s}` : `${s}`
  return `${mStr}:${sStr}`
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
  if (kind === 'crystal') return '◆ 元素结晶'
  return '◆ 圣泉宝瓶'
}

export function getSmashOrbShortVerb(kind: SmashOrbKind): string {
  if (kind === 'bomb') return '投掷'
  if (kind === 'lance') return '发射'
  if (kind === 'gale') return '解放'
  if (kind === 'crystal') return '护盾'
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
  if (kind === 'crystal') {
    return '触碰即刻获得8s元素结晶护盾：抵挡下一次攻击的45%伤害与55%击飞！'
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
    title: '● 2v2 红蓝推崖规则 · 7分钟三段节奏',
    lines: [
      '1. 唯一胜利条件：清空敌方全部命数（默认 5 命）！受击累积击飞值 %，跌出四向深渊边界算 KO。',
      '2. 7 分钟三段节奏：剩余 5:00 起伤害/击飞/回能全面 ×1.5；00:00 终局全员压为 1 命且受击 300% 一击飞出界！',
      '3. 血量打空触发【破防击溃】：眩晕1.2s、+40%击飞值并回满血；脱战3秒每秒回16%HP；击杀 ★ 皇冠全队 +25 SP。'
    ]
  },
  {
    title: '● 极限闪避、拼刀、脱离与连击保护',
    lines: [
      '· 极限闪避：受击前 0.18s 内闪避返 22 体力、重置冷却，下一次攻击变为 1.3 倍暴击反击！',
      '· 拼刀震开与下砸：同级近战互击震退弹开并各回 10 能量/15 体力(震退后段可用闪避/E 取消抢招)，重招直接压穿轻招；空中按「下 + 普攻」发动陨击重砸。',
      '· 脱离闪避与保护：浮空或连受 2 击按闪避可立即脱离受击(CD 3.5s)；连受 4 击强制触发 0.95s 金身保护！'
    ]
  },
  {
    title: '● 角色元素反应与技能物理互克',
    lines: [
      '· 水火蒸发(×1.35强击飞)、风扩散传染附着(×1.18)、岩结晶掉落一次性减伤护盾球！',
      '· 琴 E 可吸附队友合击(+22%伤害)并反射飞行道具，Q 蒲公英领域可火染灼烧/水染回能；',
      '· 诺艾尔开 E 为附近队友提供 2.5s 护心余晖减伤并拦截箭矢，重击(A3/E3/蓄满E/大招)可 2.5 倍破盾！'
    ]
  },
  {
    title: '● 气象事件、副岛秘宝与悬崖压制',
    lines: [
      '· 每 24 秒触发气象事件：单向狂风(顺风击飞×1.30)或左右副岛降临高能秘宝；在主岛外压制命中额外 +50% 能量！',
      '· ✦高爆炎弹 · ◈雷晶飞矛 · ★狂风战魂 · ◆圣泉宝瓶(清击飞/奶队友) · ◆元素结晶(触碰即得护盾)。'
    ]
  }
]
