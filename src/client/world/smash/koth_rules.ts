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
  SPAWN_Y: 740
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
    overtimeTimer: 0
  }
}

export const KOTH_RULE_SECTIONS: readonly SmashRuleSection[] = [
  {
    title: '● 矿脉抢点 · 2v2 胜负规则',
    lines: [
      '1. 采用 2v2 红蓝组队对抗，率先达到 100 分的队伍获胜（单局最长 180 秒）。',
      '2. 若超时平分，进入 20 秒加时绝杀：率先取得净领先的一方直接获胜！'
    ]
  },
  {
    title: '● 30 秒矿点轮换与占点判定',
    lines: [
      '· A(左低台) / B(中主台) / C(右高台) 每 30 秒轮换激活，切换前 5 秒提前预告下一个点位。',
      '· 圈内仅有一方存活单位时 +4 分/秒；双方同时在圈内进入【争夺中】并暂停加分！'
    ]
  },
  {
    title: '● 血量击杀、4 秒复活与地形配合',
    lines: [
      '· 本模式启用标准血量与攻防伤害，血量归零阵亡后在本方出生点等待 4 秒复活（2 秒无敌）。',
      '· 连续 5 秒未受击将进入脱战回血，每秒恢复 6% 最大生命值，拉扯撤退可重整状态！',
      '· 利用诺艾尔岩盾/琴领域守圈、或用重击把敌人踹下高台，制造 4 秒无干扰占点窗口！'
    ]
  },
  {
    title: '● 地图弹簧垫、道具拾取与转点策略',
    lines: [
      '· 底层 3 个苍风弹簧垫可弹射抢台；每 10.5 秒在 A/B/C 上方与中路刷新战略道具，拾取后自带光效按 F 发射/使用！',
      '· 高爆炎弹与雷晶飞矛可轰飞/麻痹守圈敌人；狂风战魂暴走强攻，圣泉宝瓶范围奶队友+减伤逆转团战！'
    ]
  }
]
