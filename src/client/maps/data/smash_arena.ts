import { THEME_DVALIN_ARENA } from '../themes'
import type { MapData } from '../types'

/**
 * 裂空浮岛·乱斗擂台（悬崖击飞大乱斗专属浮空舞台）
 *
 * 地形设计：
 * - 取消全宽底板，四周留出真实深渊 KO 边界（左 < 120 / 右 > 1800 / 下 > 740 / 上 < -140）
 * - 中央主浮岛（x:540..1380, y:560）为主战场，两侧设风场弹簧垫与离岸救命副台
 * - 中上双翼与顶部王座高台提供立体拉扯、高空截击与道具球争夺点位
 */
export const MAP_SMASH_ARENA: MapData = {
  id: 'smash_arena',
  name: '裂空浮岛·乱斗擂台',
  width: 1920,
  height: 820,
  isSafeZone: false,
  defaultSpawn: { x: 960, groundY: 560 },
  theme: THEME_DVALIN_ARENA,
  kind: 'pvp',
  bgm: 'ch3Boss',
  shortLabel: '悬崖乱斗',
  props: [
    { type: 'wind_obelisk', x: 628, y: 560 },
    { type: 'pillar', x: 760, y: 560 },
    { type: 'ruin_arch', x: 960, y: 560 },
    { type: 'pillar', x: 1160, y: 560 },
    { type: 'wind_obelisk', x: 1292, y: 560 },
    { type: 'ice_crystal', x: 395, y: 455 },
    { type: 'ice_crystal', x: 1525, y: 455 },
    { type: 'torch', x: 715, y: 410 },
    { type: 'torch', x: 1205, y: 410 },
    { type: 'wind_obelisk', x: 960, y: 275 }
  ],
  platforms: [
    // 中央主浮岛（720px 宽，不可穿板下落，两侧外即为深渊）
    { x: 600, y: 560, w: 720, h: 46, oneWay: false },
    // 左/右离岸救命副台（用于板外二段跳/滑步回场或远程守崖）
    { x: 310, y: 455, w: 170, h: 22, oneWay: true },
    { x: 1440, y: 455, w: 170, h: 22, oneWay: true },
    // 中上双翼平台
    { x: 610, y: 410, w: 210, h: 20, oneWay: true },
    { x: 1100, y: 410, w: 210, h: 20, oneWay: true },
    // 顶部王座高台（高风险道具争夺点）
    { x: 840, y: 275, w: 240, h: 20, oneWay: true }
  ],
  npcs: [],
  spawns: [],
  portals: []
}
