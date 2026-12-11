/**
 * 矿脉抢点（King of the Hill）- 纯规则常量、矿点定义与文案
 */

import { CONFIG } from '../../config'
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
  TARGET_SCORE: CONFIG.SMASH.KOTH_TARGET_SCORE,
  DURATION_SEC: CONFIG.SMASH.MATCH_DURATION_SEC,
  ZONE_ROTATE_SEC: 30,
  ZONE_PREVIEW_SEC: 5,
  CAP_RATE_PER_SEC: CONFIG.SMASH.KOTH_CAP_RATE_PER_SEC,
  RESPAWN_DELAY_SEC: CONFIG.SMASH.KOTH_RESPAWN_DELAY_SEC,
  RESPAWN_INVULN_SEC: 2.0,
  OVERTIME_SEC: 20,
  RED_SPAWN_X: 130,
  BLUE_SPAWN_X: 2270,
  SPAWN_Y: 740,
  CONTESTED_ADVANTAGE_RATE_MULT: 0,
  EJECT_BONUS_SCORE: 2,
  EJECT_CD_SEC: 4.0,
  KILL_BONUS_SCORE_NORMAL: 2,
  KILL_BONUS_SCORE_ACCEL: 3,
  KILL_BONUS_SCORE_SUDDEN: 6,
  KILL_SP_GAIN: 20,
  PILLAR_INITIAL_DELAY_SEC: 7.0,
  PILLAR_RESPAWN_DELAY_SEC: 16.0,
  PILLAR_RESPAWN_ACCEL_SEC: 12.0,
  PILLAR_RADIUS: 92,
  PILLAR_CAP_RATE_PER_SEC: 46,
  PILLAR_HIT_PROGRESS: 26,
  PILLAR_TEAM_SP_GAIN: 30,
  PILLAR_BOOST_SEC: 8.0,
  PILLAR_BOOST_CAP_MULT: 1.5,
  CANNON_TELEGRAPH_SEC: 1.2,
  CANNON_BONUS_SCORE_NORMAL: 6,
  CANNON_BONUS_SCORE_ACCEL: 9,
  CANNON_BONUS_SCORE_SUDDEN: 15,
  CANNON_BLAST_KNOCK_X: 980,
  CANNON_BLAST_LAUNCH_Y: -520,
  CANNON_BLAST_DAMAGE_RATIO: 0.24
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
    contestLeader: '',
    cannonActive: false,
    cannonTeam: '',
    cannonTargetZoneIdx: 1,
    cannonTimer: 0,
    cannonBlastFxTimer: 0,
    pillarHitFlashTimer: 0
  }
}

export const KOTH_RULE_SECTIONS: readonly SmashRuleSection[] = [
  {
    title: '● 矿脉抢点 · 唯一胜负与 7 分钟三段节奏',
    lines: [
      '1. 唯一胜利条件：率先达到 100 分获胜！敌方进圈立刻冻结涨分；击倒敌方奖 +2/+3/+6 分 & +20 能量，驱逐出圈 +2/+3/+5 分。',
      '2. 7 分钟三段节奏：5:00 起占点/伤害/击退全面 ×1.5；00:00 终局全员一击必杀(复活8s) + 占点 ×3.0！脱战 3 秒每秒回 16% HP。'
    ]
  },
  {
    title: '● 侧翼「破阵震荡炮」战术分工',
    lines: [
      '· 主矿点激活后会在侧翼刷新「破阵晶柱」：打爆或占满后，1.2 秒预警轰击主点，把敌方炸飞清圈并直加 +6/+9/+15 分 +30 能量！',
      '· 推荐 1 人进主圈冻结拖延 + 1 人绕侧开炮破阵；守点方可通过极限闪避或提前跳出圈躲避炮击。'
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
    title: '● 完美闪避、拼刀压制与战略道具',
    lines: [
      '· 闪避躲招触发【完美闪避】(下击必暴击×1.35且算重招)；近战同级拼刀弹开、重招压穿轻招；4击连击保护！',
      '· 底层 3 个弹簧垫快速抢台；拾取爆弹/飞矛/战魂/圣泉/结晶扭转团战局势！'
    ]
  }
]
