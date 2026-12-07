import { THEME_CRYSTAL_MINE } from '../themes'
import type { MapData } from '../types'

/**
 * 晶簇矿坑·三台争夺（矿脉抢点 2v2 专属大图：2400 × 920）
 *
 * 地形设计：
 * - 完整底层通道，不设深渊秒杀；重点在三座错落矿点（A 左低台 / B 中高台 / C 右高台）的阵地拉扯
 * - 3 个苍风弹簧垫连接底层与中高台，支持 5 秒预告提前转点、高台架炮与击退清圈
 */
export const MAP_KOTH_ARENA: MapData = {
  id: 'koth_arena',
  name: '晶簇矿坑·三台争夺',
  width: 2400,
  height: 920,
  isSafeZone: false,
  defaultSpawn: { x: 1200, groundY: 740 },
  theme: THEME_CRYSTAL_MINE,
  kind: 'pvp',
  bgm: 'ch2Boss',
  shortLabel: '矿脉抢点',
  props: [
    { type: 'torch', x: 150, y: 740 },
    { type: 'pillar', x: 320, y: 740 },
    { type: 'wind_obelisk', x: 650, y: 740 },
    { type: 'ruin_arch', x: 1200, y: 740 },
    { type: 'wind_obelisk', x: 1730, y: 740 },
    { type: 'pillar', x: 2080, y: 740 },
    { type: 'torch', x: 2250, y: 740 },
    { type: 'ice_crystal', x: 430, y: 580 },
    { type: 'torch', x: 295, y: 405 },
    { type: 'ice_crystal', x: 1200, y: 480 },
    { type: 'torch', x: 1200, y: 310 },
    { type: 'ice_crystal', x: 1970, y: 440 }
  ],
  platforms: [
    // 底层矿坑主通道
    { x: 0, y: 740, w: 2400, h: 180, oneWay: false },
    // 矿点 A（左低矿台，宽阔易拼正面）
    { x: 240, y: 580, w: 380, h: 24, oneWay: true },
    // A 点上方左翼架枪高台
    { x: 180, y: 405, w: 230, h: 20, oneWay: true },
    // 中央踏脚桥（左/右）
    { x: 690, y: 610, w: 200, h: 20, oneWay: true },
    { x: 1510, y: 610, w: 200, h: 20, oneWay: true },
    // 矿点 B（中央晶簇祭坛，四面可切入/可被击落）
    { x: 960, y: 480, w: 480, h: 26, oneWay: true },
    // B 点上方制高桥（绕后/空降奇袭）
    { x: 1050, y: 310, w: 300, h: 20, oneWay: true },
    // 矿点 C（右高脉矿台，易守难攻，弹簧垫直达）
    { x: 1780, y: 440, w: 380, h: 24, oneWay: true },
    // C 点下方右翼缓冲踏台
    { x: 1840, y: 600, w: 240, h: 20, oneWay: true }
  ],
  npcs: [],
  spawns: [],
  portals: []
}
