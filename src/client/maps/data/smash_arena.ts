import { THEME_DVALIN_ARENA } from '../themes'
import type { MapData } from '../types'

/**
 * 裂空浮岛·乱斗擂台（扩容战略版：多岛分区 + 高低差跳台 + 远端救命岛）
 *
 * 地形设计（2560 × 940）：
 * - 四周保留真实深渊 KO 边界（左 < 90 / 右 > 2470 / 下 > 880 / 上 < -140）
 * - 中央主浮岛（x:840..1720, y:630, w:880）为主战场，两侧各隔 140px 深渊设独立副岛
 * - 中上双翼平台、中央高架桥、顶部王座台与外侧远端救命台构成多路线博弈与守崖地形
 */
export const MAP_SMASH_ARENA: MapData = {
  id: 'smash_arena',
  name: '裂空浮岛·乱斗擂台',
  width: 2560,
  height: 940,
  isSafeZone: false,
  defaultSpawn: { x: 1280, groundY: 630 },
  theme: THEME_DVALIN_ARENA,
  kind: 'pvp',
  bgm: 'ch3Boss',
  shortLabel: '悬崖乱斗',
  props: [
    { type: 'wind_obelisk', x: 890, y: 630 },
    { type: 'pillar', x: 1060, y: 630 },
    { type: 'ruin_arch', x: 1280, y: 630 },
    { type: 'pillar', x: 1500, y: 630 },
    { type: 'wind_obelisk', x: 1670, y: 630 },
    { type: 'wind_obelisk', x: 560, y: 550 },
    { type: 'wind_obelisk', x: 2000, y: 550 },
    { type: 'ice_crystal', x: 295, y: 440 },
    { type: 'ice_crystal', x: 2265, y: 440 },
    { type: 'torch', x: 1000, y: 465 },
    { type: 'torch', x: 1560, y: 465 },
    { type: 'wind_obelisk', x: 1280, y: 245 }
  ],
  platforms: [
    // 中央主浮岛（880px 宽，不可穿板下落，左右外侧为 140px 深渊豁口）
    { x: 840, y: 630, w: 880, h: 48, oneWay: false },
    // 左/右独立战略副岛（隔渊对峙、抢占弹簧垫与道具点）
    { x: 420, y: 550, w: 280, h: 26, oneWay: true },
    { x: 1860, y: 550, w: 280, h: 26, oneWay: true },
    // 外侧远端救命副台（板外极限二段跳/滑步回场踏板）
    { x: 220, y: 440, w: 150, h: 20, oneWay: true },
    { x: 2190, y: 440, w: 150, h: 20, oneWay: true },
    // 中层双翼平台
    { x: 880, y: 465, w: 240, h: 20, oneWay: true },
    { x: 1440, y: 465, w: 240, h: 20, oneWay: true },
    // 中央高架桥
    { x: 1150, y: 375, w: 260, h: 20, oneWay: true },
    // 顶部王座高台（高风险高回报制高点）
    { x: 1170, y: 245, w: 220, h: 20, oneWay: true }
  ],
  npcs: [],
  spawns: [],
  portals: []
}
