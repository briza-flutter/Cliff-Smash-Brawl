/**
 * 冒险岛风 2D RPG - PVP 规则与调参层（纯数据 + 纯函数）
 *
 * 所有 PVP 专用数值都集中在本文件，PVE 招式表与怪物数值不受影响：
 * - `PVP_TEMPLATE`：均衡模式统一的等级 / 强化模板
 * - `PVP_GLOBAL`：全局受击、连段保护、格挡耐力规则
 * - `PVP_HERO_TUNING`：按英雄的输出 / 承伤 / 生命系数
 * - `PVP_MOVE_TUNING`：按招式的伤害 / 硬直 / 击退覆盖
 *
 * 本模块不依赖 combat / map_loader / multiplayer，可被任意世界子系统安全引用。
 */

import { isHeroId, type HeroId } from '../characters/index'
import { CONFIG } from '../config'
import type {
  PlayerState,
  PvpAiDifficulty,
  PvpDummyBehavior,
  PvpMatchType,
  PvpStatMode,
  PvpTeamSlot
} from './types'
import { clamp, computeEffectiveAtk, computeEffectiveCritRate, randRange } from './utils'

/** PVP 对战 / 训练地图 ID */
export const PVP_ARENA_MAP_ID = 'pvp_arena'

/** 木桩代理怪物原型 ID */
export const PVP_DUMMY_PROTO_ID = 'pvp_dummy'

/** PVP 对局节奏与防御平衡规则常量 */
export const PVP_MATCH = {
  /** 开场倒计时（秒） */
  COUNTDOWN_SEC: 3.0,
  /** 单回合限时（秒） */
  ROUND_DURATION_SEC: 90.0,
  /** 回合结束展示停顿（秒） */
  ROUND_END_SEC: 2.5,
  /** 结算面板自动回到候补区的等待时长（秒） */
  MATCH_END_RETURN_SEC: 12.0,
  /** 组队 / 1v1 赛制（先胜 2 局，BO3） */
  TEAM_WINS_NEEDED: 2,
  /** 剩余不足该秒数时激活边缘缩圈，逼迫交战 */
  SHRINK_START_SEC: 20.0,
  /** 缩圈最大单侧内缩像素 */
  SHRINK_MAX_INSET: 360,
  /** 处于缩圈毒雾外每秒扣除的最大生命比例 */
  SHRINK_DPS_RATIO: 0.08,
  /** 压制大招单次释放对同一玩家造成的总伤害上限（占目标最大生命比例） */
  SUPPRESS_HP_CAP_RATIO: 0.3,
  /** 兰连续闪避时的无敌帧递减系数（超过数组长度取末项） */
  DODGE_DECAY_MULTS: [1.0, 0.65, 0.35, 0.0] as readonly number[],
  /** 两次闪避间隔超过该秒数时重置连闪计数 */
  DODGE_CHAIN_RESET_SEC: 1.6,
  /** PVP / AI对练每次无敌闪避（滑步/冰封）消耗的战斗体力（上限同 GUARD.MAX_STAMINA = 100） */
  DODGE_STAMINA_COST: 30,
  /** 菲欧娜 PVP 按下 E 举盾起手消耗的体力（防鬼畜连点白嫖完防） */
  FIONA_GUARD_ENTER_COST: 8,
  /** 菲欧娜 PVP 按住 E 持续举盾每秒流逝的体力（防无限原地铁桶） */
  FIONA_GUARD_HOLD_DRAIN_PER_SEC: 14,
  /** 菲欧娜 PVP 空举盾后再次触发完美防御的内置冷却（秒，完防成功立即重置） */
  FIONA_PERFECT_SPAM_CD_SEC: 1.4,
  /** 菲欧娜 PVP 完美防御成功时返还的体力奖励 */
  FIONA_PERFECT_STAMINA_REFUND: 12,
  /** 菲欧娜 PVP 释放 [3] 格挡偏移消耗的体力（偏移成功全额返还） */
  FIONA_DEFLECT_STAMINA_COST: 15,
  /** 菲欧娜 PVP 正面盾防朝向容差（像素；攻击源在菲欧娜背后超过该距离即视为绕背破防） */
  FIONA_BACKSTAB_SLACK_PX: 10,
  /** 主动「紧急受身」脱离连招消耗的战斗体力与冷却时长（秒） */
  ESCAPE_STAMINA_COST: 55,
  ESCAPE_CD_SEC: 9.0,
  /** 至少承受该段数连击后才允许主动交紧急受身（保证进攻方起手至少稳定拿到 2 段收益） */
  ESCAPE_MIN_COMBO_HITS: 2,
  /** 紧急受身赋予的无敌帧时长（秒） */
  ESCAPE_INVULN_SEC: 0.45,
  /** 菲欧娜完美格挡的耐力消耗倍率（大幅降低完防损耗，并在保护窗内免疫同招后续多段削盾） */
  PERFECT_GUARD_DRAIN_MULT: 0.45,
  /** 菲欧娜普通举盾在极短连击窗（guardBlockCd）内承受高频多段时的耐力与穿透折减倍率 */
  MULTI_HIT_GUARD_DECAY: 0.25,
  /** 观战 / 候补看台落点 */
  SPECTATOR_BALCONY_X: 780,
  SPECTATOR_BALCONY_GROUND_Y: 230
} as const

/**
 * 均衡模式统一模板：
 * - Lv.20：全部技能与里程碑解锁，三职业招式表完整
 * - 武器 +13：攻速 1.00 的手感基准线
 * - 防具 +13、默认武器、无附魔
 */
export const PVP_TEMPLATE = {
  LEVEL: 20,
  WEAPON_LV: 13,
  ARMOR_LV: 13
} as const

export const PVP_GLOBAL = {
  /** 招式表硬直 → 玩家地面真实受击硬直的换算倍率 */
  HITSTUN_MULT: 1.75,
  HITSTUN_MIN_SEC: 0.16,
  HITSTUN_MAX_SEC: 0.62,
  /** 击退速度换算上限 */
  KNOCK_SPEED_PER_UNIT: 1.5,
  KNOCK_SPEED_MAX: 310,
  KNOCK_MULT: 1.0,
  /** 击飞初速度倍率与上限（保证上挑高度约 1.25 身位、滞空约 0.8s 可稳定接浮空连招） */
  LAUNCH_MULT: 1.18,
  LAUNCH_MAX_VY: -520,
  /** 浮空受击态重力缩放（放缓下落节奏，留出跳砍/地面拾连窗口） */
  JUGGLE_GRAVITY_MULT: 0.78,
  /** 对浮空目标使用非挑飞普攻/派生追击时的基础向上托举初速度 */
  JUGGLE_POP_VY: -248,
  /** 每次浮空追击的托举衰减步长与保底比例（防止无限浮空连） */
  JUGGLE_DECAY_STEP: 0.14,
  JUGGLE_MIN_DECAY: 0.36,
  /** 破招（Counter Hit：抓对手出招前摇）伤害加成、硬直加成与小浮空初速度 */
  COUNTER_HIT_DMG_MULT: 1.12,
  COUNTER_HIT_STUN_MULT: 1.28,
  COUNTER_HIT_LAUNCH_VY: -215,
  /**
   * 连段保护：同一套连招内累计伤害达到 最大生命 × COMBO_DMG_CAP_RATIO，
   * 或累计硬直达到 COMBO_STUN_CAP_SEC 时，受击方强制受身并获得短暂无敌。
   * 触发保护的那一击仍全额结算。
   */
  COMBO_DMG_CAP_RATIO: 0.38,
  COMBO_STUN_CAP_SEC: 2.8,
  /** 脱离硬直且落地后超过该时长未再受击，视为连段结束 */
  COMBO_GRACE_SEC: 0.48,
  /** 受身无敌时长 */
  PROTECT_INVULN_SEC: 1.0,
  GUARD: {
    MAX_STAMINA: 100,
    /** 每 1.0 招式倍率削减的格挡耐力 */
    DRAIN_PER_MULT: 24,
    /** 重击 / 追击类招式的削盾倍率 */
    HEAVY_DRAIN_MULT: 1.5,
    /** 格挡成功时穿透的伤害比例 */
    CHIP_RATIO: 0.1,
    /** 破盾后的硬直与无法举盾时长 */
    BREAK_STUN_SEC: 1.2,
    /** 停止受击多久后开始回复耐力，以及每秒回复量 */
    REGEN_DELAY_SEC: 1.2,
    REGEN_PER_SEC: 22
  },
  DUMMY: {
    /** 未受击超过该时长自动回满并归位 */
    IDLE_RESET_SEC: 4.0,
    /** 击倒后重置等待时长 */
    RESPAWN_SEC: 1.5
  }
} as const

/** 按英雄的 PVP 系数（1.0 = 不调整） */
export interface PvpHeroTuning {
  /** 造成伤害倍率 */
  readonly dmgDealtMult: number
  /** 承受伤害倍率 */
  readonly dmgTakenMult: number
  /** 最大生命倍率 */
  readonly hpMult: number
}

/** 按招式的 PVP 覆盖（缺省项 = 1.0） */
export interface PvpMoveTuning {
  readonly dmgMult?: number
  readonly hitstunMult?: number
  readonly knockMult?: number
  readonly launchMult?: number
}

const NEUTRAL_HERO_TUNING: PvpHeroTuning = { dmgDealtMult: 1, dmgTakenMult: 1, hpMult: 1 }
const NEUTRAL_MOVE_TUNING: PvpMoveTuning = {}

/**
 * 四位角色 PVP 平衡调参（基于 scripts/pvp-balance.mjs 4×4 击杀时间矩阵）：
 * - 达达利亚：高机动水弓/双刃双形态与断流爆发，略降直伤倍率平衡高暴击与射程优势
 * - 诺艾尔：重甲岩盾坦辅，高血高防配霸体护盾，略收输出系数保持坦克定位
 * - 迪卢克：重剑火系爆发战士，无盾无奶但高攻重击，保持标准 1.0 输出基准
 * - 琴：高移速控制与蒲公英领域续航，略微调整输出系数平衡全能风场压制力
 */
export const PVP_HERO_TUNING: Record<HeroId, PvpHeroTuning> = {
  tartaglia: { dmgDealtMult: 1.0, dmgTakenMult: 0.96, hpMult: 1.0 },
  noelle: { dmgDealtMult: 0.96, dmgTakenMult: 0.98, hpMult: 1.0 },
  diluc: { dmgDealtMult: 1.0, dmgTakenMult: 1.0, hpMult: 1.0 },
  jean: { dmgDealtMult: 0.98, dmgTakenMult: 1.0, hpMult: 1.0 }
}

export const PVP_MOVE_TUNING: Record<HeroId, Partial<Record<string, PvpMoveTuning>>> = {
  tartaglia: {},
  noelle: {},
  diluc: {},
  jean: {}
}

export function getPvpHeroTuning(heroId: string | undefined): PvpHeroTuning {
  return isHeroId(heroId) ? PVP_HERO_TUNING[heroId] : NEUTRAL_HERO_TUNING
}

export function getPvpMoveTuning(heroId: string | undefined, moveKey: string): PvpMoveTuning {
  if (!isHeroId(heroId)) return NEUTRAL_MOVE_TUNING
  return PVP_MOVE_TUNING[heroId][moveKey] ?? NEUTRAL_MOVE_TUNING
}

export function getPvpStatModeLabel(mode: PvpStatMode): string {
  return mode === 'balanced' ? '均衡' : '真实'
}

export function getPvpMatchTypeLabel(matchType: PvpMatchType): string {
  return matchType === 'team' ? '组队' : '混战'
}

export function getPvpTeamSlotLabel(slot: PvpTeamSlot): string {
  if (slot === 'red') return '红队'
  if (slot === 'blue') return '蓝队'
  if (slot === 'ffa') return '参战'
  return '观战'
}

export function isPvpAiBehavior(behavior: PvpDummyBehavior): boolean {
  return behavior === 'ai_entry' || behavior === 'ai_master'
}

export function getPvpAiDifficultyLabel(diff: PvpAiDifficulty): string {
  return diff === 'master' ? '精通·全技追踪' : '入门'
}

export function getPvpDummyBehaviorLabel(behavior: PvpDummyBehavior): string {
  if (behavior === 'stand') return '站桩'
  if (behavior === 'react') return '实战受击'
  if (behavior === 'guard') return '持盾'
  if (behavior === 'ai_entry') return 'AI·入门'
  return 'AI·精通'
}

export type PvpAttackerStats = Pick<
  PlayerState,
  'heroId' | 'atk' | 'crit' | 'critMult' | 'atkCapBonus'
>

export interface PvpDefenderStats {
  readonly heroId: string
  readonly def: number
  readonly critResist: number
}

export interface PvpDamageResult {
  readonly dmg: number
  readonly isCrit: boolean
}

/**
 * PVP 统一伤害结算：与 PVE 共用攻防上限与暴击 / 暴抗公式，
 * 再叠加 PVP 全局缩放、英雄系数与招式覆盖。
 */
export function computePvpDamage(
  attacker: PvpAttackerStats,
  defender: PvpDefenderStats,
  moveMult: number,
  moveKey: string,
  forceCrit = false
): PvpDamageResult {
  const atkTuning = getPvpHeroTuning(attacker.heroId)
  const defTuning = getPvpHeroTuning(defender.heroId)
  const moveTuning = getPvpMoveTuning(attacker.heroId, moveKey)
  const effAtk = computeEffectiveAtk(attacker.atk, defender.def, attacker.atkCapBonus)
  const effCrit = computeEffectiveCritRate(
    attacker.crit,
    defender.critResist,
    CONFIG.COMBAT.PVP_MAX_EFFECTIVE_CRIT,
    CONFIG.COMBAT.PVP_MIN_EFFECTIVE_CRIT
  )
  const isCrit = forceCrit || Math.random() < effCrit
  let raw =
    effAtk *
    moveMult *
    (moveTuning.dmgMult ?? 1) *
    atkTuning.dmgDealtMult *
    defTuning.dmgTakenMult *
    randRange(0.92, 1.08) *
    CONFIG.COMBAT.PVP_DMG_SCALE
  if (isCrit) {
    raw *= attacker.critMult
  }
  return { dmg: Math.max(1, Math.floor(raw + 0.5)), isCrit }
}

/** 招式表硬直换算为玩家受击硬直（秒） */
export function computePvpHitstun(
  attackerHeroId: string,
  moveKey: string,
  baseHitstunSec: number
): number {
  const moveTuning = getPvpMoveTuning(attackerHeroId, moveKey)
  return clamp(
    baseHitstunSec * PVP_GLOBAL.HITSTUN_MULT * (moveTuning.hitstunMult ?? 1),
    PVP_GLOBAL.HITSTUN_MIN_SEC,
    PVP_GLOBAL.HITSTUN_MAX_SEC
  )
}

/**
 * 招式表击退量换算为受击方水平击退速度（像素/秒，恒为非负）：
 * - 轻击（light）与上挑起手技保持紧凑贴身位移，避免自己把对手推远断连；
 * - 浮空追击期间进一步收紧水平推力，确保空中连段稳定衔接；
 * - 终结重击（永芳踢 / 圣盾猛击 / 裂地 / 火球终段）保留大击退爽感。
 */
export function computePvpKnockSpeed(
  attackerHeroId: string,
  moveKey: string,
  knockX: number,
  sourceKind = 'heavy',
  launchY = 0,
  targetAirborne = false
): number {
  const moveTuning = getPvpMoveTuning(attackerHeroId, moveKey)
  const absK = Math.abs(knockX)
  let speed: number
  if (sourceKind === 'attack') {
    speed = clamp(42 + absK * 0.62, 42, 95)
    if (targetAirborne) speed *= 0.55
  } else if (launchY <= -260 && absK <= 65) {
    speed = clamp(36 + absK * 1.05, 36, 96)
  } else {
    speed = clamp(95 + absK * 0.92, 95, PVP_GLOBAL.KNOCK_SPEED_MAX)
    if (targetAirborne && launchY === 0) speed *= 0.68
  }
  return speed * PVP_GLOBAL.KNOCK_MULT * (moveTuning.knockMult ?? 1)
}

/** 招式表击飞初速度换算（输入为负值向上，返回同号） */
export function computePvpLaunchVy(
  attackerHeroId: string,
  moveKey: string,
  launchY: number
): number {
  if (launchY >= 0) return 0
  const moveTuning = getPvpMoveTuning(attackerHeroId, moveKey)
  return Math.max(
    PVP_GLOBAL.LAUNCH_MAX_VY,
    launchY * PVP_GLOBAL.LAUNCH_MULT * (moveTuning.launchMult ?? 1)
  )
}

/**
 * 计算 PVP 命中后的垂直速度与浮空状态：
 * - 地面挑飞或破招（Counter Hit）进入浮空受击态（juggleActive）；
 * - 对已浮空目标用普攻/技能追击时给予递减向上托举（Juggle Pop），支持连贯空中/拾连追击且避免无限连。
 */
export function computePvpVerticalHit(
  wasAirborne: boolean,
  wasJuggleActive: boolean,
  prevJuggleHits: number,
  launchVy: number,
  isCounterHit: boolean
): { applyVy: boolean; vy: number; juggleActive: boolean; juggleHits: number } {
  const decay = Math.max(
    PVP_GLOBAL.JUGGLE_MIN_DECAY,
    1 - prevJuggleHits * PVP_GLOBAL.JUGGLE_DECAY_STEP
  )
  if (wasAirborne || wasJuggleActive) {
    const basePop =
      launchVy < -140
        ? launchVy * Math.max(0.52, 1 - prevJuggleHits * 0.11)
        : PVP_GLOBAL.JUGGLE_POP_VY * decay
    return {
      applyVy: true,
      vy: Math.max(PVP_GLOBAL.LAUNCH_MAX_VY, basePop),
      juggleActive: true,
      juggleHits: prevJuggleHits + 1
    }
  }
  if (launchVy < 0) {
    return {
      applyVy: true,
      vy: launchVy,
      juggleActive: launchVy <= -150,
      juggleHits: 0
    }
  }
  if (isCounterHit) {
    return {
      applyVy: true,
      vy: PVP_GLOBAL.COUNTER_HIT_LAUNCH_VY,
      juggleActive: true,
      juggleHits: 0
    }
  }
  return { applyVy: false, vy: 0, juggleActive: false, juggleHits: 0 }
}

/** PVP 压制技单次伤害上限判定结果 */
export interface PvpSuppressCapResult {
  readonly cappedOut: boolean
  readonly dmg: number
}

/**
 * PVP 压制技单次释放总伤上限（占目标最大生命 `SUPPRESS_HP_CAP_RATIO`）：
 * 同一攻击者在连续命中窗口内共享累积值，避免多段 5.5s 强控直接秒杀对手。
 */
export function applyPvpSuppressDamageCap(
  v: { suppressAttackerPid: number; suppressDmgAccum: number; suppressResetTimer: number },
  attackerPid: number,
  targetMaxHp: number,
  rawDmg: number
): PvpSuppressCapResult {
  if (v.suppressAttackerPid !== attackerPid) {
    v.suppressAttackerPid = attackerPid
    v.suppressDmgAccum = 0
  }
  v.suppressResetTimer = 2.0
  const cap = Math.max(1, Math.round(targetMaxHp * PVP_MATCH.SUPPRESS_HP_CAP_RATIO))
  const rem = Math.max(0, cap - v.suppressDmgAccum)
  if (rem <= 0) {
    return { cappedOut: true, dmg: 0 }
  }
  const dmg = Math.min(rawDmg, rem)
  v.suppressDmgAccum += dmg
  return { cappedOut: false, dmg }
}

/**
 * PVP 动作进入时消耗的战斗体力：
 * - 菲欧娜 `[1] 战斗翻滚` 无无敌帧，0 体力消耗；`E 举盾` 起手微耗体力，`[3] 格挡偏移` 消耗体力（成功返还）；
 * - 利斯塔 / 伊菲 `E 闪避` 具备无敌帧，消耗固定体力。
 */
export function getPvpDodgeStaminaCost(_heroId: string, state: string): number {
  return state === 'dodge' ? PVP_MATCH.DODGE_STAMINA_COST : 0
}

export function isPvpFionaFrontGuard(
  _defenderCenterX: number,
  _defenderFacing: 1 | -1,
  _attackerCenterX: number
): boolean {
  return false
}

export function computePvpGuardDrain(moveMult: number, sourceKind: string, _moveKey = ''): number {
  const g = PVP_GLOBAL.GUARD
  if (sourceKind === 'ult') return g.MAX_STAMINA
  if (sourceKind === 'skill') return moveMult * g.DRAIN_PER_MULT * g.HEAVY_DRAIN_MULT
  return moveMult * g.DRAIN_PER_MULT
}
