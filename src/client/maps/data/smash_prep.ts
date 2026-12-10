import { THEME_TOWN } from '../themes'
import type { MapData } from '../types'

/**
 * 裂空浮岛·备战大厅（悬崖大乱斗准备图）
 *
 * - 宽敞的备战主平台，供玩家在 30 秒倒计时内切换角色、查看规则、与对手热身对打
 * - 跌落平台底部会自动瞬移回主平台，无淘汰惩罚
 */
export const MAP_SMASH_PREP: MapData = {
  id: 'smash_prep',
  name: '裂空浮岛·备战大厅',
  width: 1600,
  height: 760,
  isSafeZone: false,
  defaultSpawn: { x: 800, groundY: 560 },
  theme: THEME_TOWN,
  kind: 'pvp',
  bgm: 'town',
  shortLabel: '备战大厅',
  props: [
    { type: 'wind_obelisk', x: 340, y: 560 },
    { type: 'pillar', x: 520, y: 560 },
    { type: 'ruin_arch', x: 800, y: 560 },
    { type: 'pillar', x: 1080, y: 560 },
    { type: 'wind_obelisk', x: 1260, y: 560 },
    { type: 'torch', x: 640, y: 560 },
    { type: 'torch', x: 960, y: 560 },
    { type: 'torch', x: 460, y: 425 },
    { type: 'torch', x: 1140, y: 425 }
  ],
  platforms: [
    // 宽敞备战主平台（1120px 宽）
    { x: 240, y: 560, w: 1120, h: 48, oneWay: false },
    // 左右热身跳台
    { x: 360, y: 425, w: 220, h: 20, oneWay: true },
    { x: 1020, y: 425, w: 220, h: 20, oneWay: true },
    // 中央高台
    { x: 680, y: 310, w: 240, h: 20, oneWay: true }
  ],
  npcs: [
    {
      id: 'npc_hero_switch',
      name: '备战教官 · 切换角色',
      x: 400,
      groundY: 560,
      w: 44,
      h: 70,
      action: 'open_hero_select'
    },
    {
      id: 'npc_smash_start',
      name: '竞技裁判 · 选图开战',
      x: 860,
      groundY: 560,
      w: 44,
      h: 70,
      action: 'open_smash_lobby',
      soloOnly: true
    }
  ],
  spawns: [],
  portals: [
    {
      id: 'portal_solo_pvp',
      label: '单人PVP · 决斗竞技场',
      portalSubLabel: '木桩训练 · AI 对练',
      x: 1180,
      groundY: 560,
      toMap: 'pvp_arena',
      spawnX: 460,
      spawnGroundY: 600,
      portalTint: 'crimson'
    }
  ]
}
