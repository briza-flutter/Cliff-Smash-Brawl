/**
 * 矿脉抢点（King of the Hill）- 纯规则常量、矿点定义与文案
 */

import type { SmashRuleSection } from './smash_rules'
import type { KothMatchState } from './smash_types'

export interface KothZoneDef {
  readonly idx: 0 | 1 | 2
  readonly code: 'A' | 'B' | 'C'
  readonly label: string
  readonly x: number
  readonly w: number
  readonly y: number
  readonly h: number
}

export const KOTH_ZONES: readonly [KothZoneDef, KothZoneDef, KothZoneDef] = [
  { idx: 0, code: 'A', label: 'A·左矿脉', x: 260, w: 340, y: 440, h: 140 },
  { idx: 1, code: 'B', label: 'B·中主脉', x: 1030, w: 340, y: 340, h: 140 },
  { idx: 2, code: 'C', label: 'C·右高脉', x: 1800, w: 340, y: 300, h: 140 }
]

export const KOTH_MATCH = {
  TARGET_SCORE: 100,
  DURATION_SEC: 180,
  ZONE_ROTATE_SEC: 30,
  ZONE_PREVIEW_SEC: 5,
  CAP_RATE_PER_SEC: 4,
  RESPAWN_DELAY_SEC: 4.0,
  RESPAWN_INVULN_SEC: 2.0,
  OVERTIME_SEC: 20,
  RED_SPAWN_X: 130,
  BLUE_SPAWN_X: 2270,
  SPAWN_Y: 740,
  CONTESTED_ADVANTAGE_RATE_MULT: 0.4,
  EJECT_BONUS_SCORE: 3,
  EJECT_CD_SEC: 4.0,
  PILLAR_INITIAL_DELAY_SEC: 7.0,
  PILLAR_RESPAWN_DELAY_SEC: 16.0,
  PILLAR_RADIUS: 92,
  PILLAR_CAP_RATE_PER_SEC: 46,
  PILLAR_HIT_PROGRESS: 26,
  PILLAR_TEAM_SP_GAIN: 35,
  PILLAR_BOOST_SEC: 8.0,
  PILLAR_BOOST_CAP_MULT: 1.5
} as const

export const KOTH_SPRINGS: readonly {
  readonly x: number
  readonly y: number
  readonly w: number
}[] = [
  { x: 650, y: 740, w: 72 },
  { x: 1200, y: 740, w: 72 },
  { x: 1730, y: 740, w: 72 }
]

export const KOTH_ORB_SPAWN_POINTS: readonly { readonly x: number; readonly y: number }[] = [
  { x: 430, y: 392 },
  { x: 1200, y: 292 },
  { x: 1200, y: 505 },
  { x: 1970, y: 252 }
]

export function createInitialKothState(): KothMatchState {
  return {
    redScore: 0,
    blueScore: 0,
    activeZoneIdx: 1,
    nextZoneIdx: 0,
    zoneTimer: KOTH_MATCH.ZONE_ROTATE_SEC,
    zoneState: 'idle',
    overtime: false,
    overtimeTimer: 0,
    pillarActive: false,
    pillarZoneIdx: 0,
    pillarX: 430,
    pillarY: 580,
    pillarProgress: 0,
    pillarCapTeam: '',
    pillarSpawnTimer: KOTH_MATCH.PILLAR_INITIAL_DELAY_SEC,
    redBoostTimer: 0,
    blueBoostTimer: 0,
    contestLeader: ''
  }
}

export const KOTH_RULE_SECTIONS: readonly SmashRuleSection[] = [
  {
    title: '● 矿脉抢点 · 2v2 胜负与压制规则',
    lines: [
      '1. 采用 2v2 红蓝对抗，率先达到 100 分获胜(最长180s)；超时平分进20s加时绝杀。',
      '2. 仅单方在圈 +4分/s；2v1 占优时以 40% 速率继续压制涨分；把敌人击飞出圈立刻奖 +3 分！'
    ]
  },
  {
    title: '● 侧翼共振晶柱与转点分工',
    lines: [
      '· 主矿点激活后会在其余矿台刷新「共振晶柱」，站圈或攻击充能满即可全队 +35 能量且 8s 占点 ×1.5！',
      '· 推荐 1 名重装/控场守主点 + 1 名机动位抢晶柱或高台支援；切点前 5s 预告下一矿台。'
    ]
  },
  {
    title: '● 元素反应、技能互克与博弈',
    lines: [
      '· 水火蒸发(×1.35)、风扩散传染元素、岩结晶掉护盾；琴 E 可反射箭矢并吸附给队友合击(+22%)。',
      '· 诺艾尔 E 为队友挂护心余晖并挡箭，蓄满风压/迪卢克E3/炎弹/空中下砸可 2.5 倍击碎岩盾！'
    ]
  },
  {
    title: '● 极限闪避、拼刀、脱离与战略道具',
    lines: [
      '· 受击前 0.18s 闪避触发【极限闪避】；近战互击震退回能回体（重招压轻招）；浮空按闪避脱离闪避(3.5s CD)、5击连击保护！',
      '· 底层 3 个弹簧垫快速抢台；拾取爆弹/飞矛/战魂/圣泉/结晶扭转团战局势！'
    ]
  }
]
