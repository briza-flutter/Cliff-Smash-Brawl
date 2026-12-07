import { THEME_DVALIN_ARENA } from '../themes'
import type { MapData } from '../types'

/** PVP 对战竞技场 & 木桩训练场（对称地形 + 顶部安全观战/候补看台） */
export const MAP_PVP_ARENA: MapData = {
  id: 'pvp_arena',
  name: '决斗竞技场',
  width: 1560,
  height: 720,
  isSafeZone: false,
  defaultSpawn: { x: 460, groundY: 600 },
  theme: THEME_DVALIN_ARENA,
  kind: 'pvp',
  bgm: 'ch3Boss',
  shortLabel: '竞技场',
  props: [
    { type: 'pillar', x: 180, y: 600 },
    { type: 'torch', x: 340, y: 600 },
    { type: 'torch', x: 780, y: 600 },
    { type: 'torch', x: 1220, y: 600 },
    { type: 'pillar', x: 1380, y: 600 },
    { type: 'torch', x: 360, y: 455 },
    { type: 'torch', x: 1200, y: 455 },
    { type: 'torch', x: 780, y: 230 }
  ],
  platforms: [
    // 主地面
    { x: 0, y: 600, w: 1560, h: 120, oneWay: false },
    // 左右对称中层战斗平台
    { x: 240, y: 455, w: 240, h: 22, oneWay: true },
    { x: 1080, y: 455, w: 240, h: 22, oneWay: true },
    // 中央浮空平台
    { x: 640, y: 365, w: 280, h: 22, oneWay: true },
    // 顶部观战 / 候补看台
    { x: 560, y: 230, w: 440, h: 20, oneWay: true }
  ],
  npcs: [],
  spawns: [],
  portals: [
    {
      id: 'pvp_back_prep',
      label: '返回备战大厅',
      x: 92,
      groundY: 600,
      toMap: 'smash_prep',
      spawnX: 800,
      spawnGroundY: 560,
      portalTint: 'cyan'
    }
  ]
}
