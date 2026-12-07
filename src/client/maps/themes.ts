/**
 * 冒险岛风 2D RPG - 场景主题调色板库
 * 新增场景可直接复用已有主题，或在此新增一套主题
 */

import type { MapTheme } from './types'

export const THEME_TOWN: MapTheme = {
  sky: [
    [47, 132, 199, 255],
    [66, 156, 217, 255],
    [97, 180, 232, 255],
    [135, 204, 242, 255],
    [176, 224, 250, 255],
    [216, 241, 255, 255]
  ],
  sunCore: [255, 249, 214, 255],
  sunHalo1: [255, 245, 180, 90],
  sunHalo2: [255, 240, 160, 36],
  farHill: [90, 163, 130, 255],
  farHillHi: [120, 191, 155, 255],
  midHill: [63, 130, 98, 255],
  midHillHi: [83, 156, 120, 255],
  mist: [220, 246, 255, 56],
  groundTop: [86, 184, 71, 255],
  groundTopHi: [133, 232, 107, 255],
  groundTopShadow: [60, 140, 50, 255],
  groundBody: [122, 82, 56, 255],
  groundDark: [89, 57, 36, 255],
  groundLight: [148, 103, 73, 255],
  platTop: [212, 149, 83, 255],
  platHi: [235, 179, 115, 255],
  platBody: [148, 93, 52, 255],
  platDark: [92, 54, 27, 255],
  cloud: [255, 255, 255, 225],
  cloudShadow: [205, 232, 250, 178],
  particle: [255, 248, 170, 190]
}

/** 裂空浮岛·乱斗擂台主题 */
export const THEME_DVALIN_ARENA: MapTheme = {
  sky: [
    [8, 22, 34, 255],
    [11, 33, 48, 255],
    [15, 46, 65, 255],
    [22, 63, 84, 255],
    [32, 86, 106, 255],
    [47, 114, 132, 255]
  ],
  sunCore: [204, 251, 241, 255],
  sunHalo1: [94, 234, 212, 74],
  sunHalo2: [45, 212, 191, 28],
  farHill: [18, 50, 68, 255],
  farHillHi: [42, 98, 116, 255],
  midHill: [13, 38, 52, 255],
  midHillHi: [31, 74, 92, 255],
  mist: [153, 246, 228, 40],
  groundTop: [45, 168, 152, 255],
  groundTopHi: [126, 242, 220, 255],
  groundTopShadow: [28, 108, 102, 255],
  groundBody: [30, 48, 62, 255],
  groundDark: [18, 30, 41, 255],
  groundLight: [48, 76, 96, 255],
  platTop: [56, 189, 174, 255],
  platHi: [167, 243, 228, 255],
  platBody: [34, 62, 78, 255],
  platDark: [20, 38, 50, 255],
  cloud: [167, 243, 228, 44],
  cloudShadow: [78, 155, 155, 28],
  particle: [94, 248, 218, 215]
}

/** 晶簇矿坑·三台争夺主题（深邃琥珀紫晶地下矿洞） */
export const THEME_CRYSTAL_MINE: MapTheme = {
  sky: [
    [12, 10, 24, 255],
    [18, 15, 34, 255],
    [25, 21, 46, 255],
    [34, 28, 58, 255],
    [45, 36, 72, 255],
    [58, 46, 88, 255]
  ],
  sunCore: [253, 224, 132, 255],
  sunHalo1: [245, 158, 11, 68],
  sunHalo2: [168, 85, 247, 32],
  farHill: [28, 22, 48, 255],
  farHillHi: [58, 44, 92, 255],
  midHill: [20, 16, 36, 255],
  midHillHi: [44, 34, 72, 255],
  mist: [192, 132, 252, 34],
  groundTop: [98, 72, 146, 255],
  groundTopHi: [167, 139, 250, 255],
  groundTopShadow: [58, 42, 92, 255],
  groundBody: [36, 30, 52, 255],
  groundDark: [20, 16, 30, 255],
  groundLight: [56, 46, 80, 255],
  platTop: [217, 148, 44, 255],
  platHi: [253, 224, 118, 255],
  platBody: [74, 52, 38, 255],
  platDark: [42, 28, 22, 255],
  cloud: [196, 181, 253, 30],
  cloudShadow: [109, 40, 217, 24],
  particle: [251, 191, 36, 210]
}
