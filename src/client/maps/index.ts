/**
 * 地图注册表（纯 PVP：备战大厅 + 悬崖击飞乱斗擂台）
 */

import { MAP_SMASH_ARENA } from './data/smash_arena'
import { MAP_SMASH_PREP } from './data/smash_prep'
import type { MapData } from './types'

export * from './types'
export * from './themes'

/** 默认出生准备图 */
export const START_MAP_ID = 'smash_prep'

export const MAPS: Record<string, MapData> = {
  [MAP_SMASH_PREP.id]: MAP_SMASH_PREP,
  [MAP_SMASH_ARENA.id]: MAP_SMASH_ARENA
}
