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

export const THEME_FOREST: MapTheme = {
  sky: [
    [22, 59, 64, 255],
    [31, 80, 84, 255],
    [44, 107, 107, 255],
    [65, 135, 128, 255],
    [99, 168, 153, 255],
    [146, 207, 186, 255]
  ],
  sunCore: [230, 255, 242, 255],
  sunHalo1: [180, 255, 220, 72],
  sunHalo2: [150, 255, 210, 26],
  farHill: [36, 87, 73, 255],
  farHillHi: [52, 115, 96, 255],
  midHill: [25, 64, 53, 255],
  midHillHi: [38, 89, 74, 255],
  mist: [170, 245, 215, 46],
  groundTop: [66, 163, 82, 255],
  groundTopHi: [116, 219, 122, 255],
  groundTopShadow: [43, 120, 56, 255],
  groundBody: [79, 60, 49, 255],
  groundDark: [54, 39, 31, 255],
  groundLight: [105, 82, 68, 255],
  platTop: [78, 181, 96, 255],
  platHi: [123, 227, 136, 255],
  platBody: [99, 72, 54, 255],
  platDark: [61, 43, 31, 255],
  cloud: [205, 255, 235, 72],
  cloudShadow: [140, 220, 195, 46],
  particle: [175, 255, 160, 215]
}

export const THEME_BOSS: MapTheme = {
  sky: [
    [24, 16, 41, 255],
    [38, 23, 61, 255],
    [58, 34, 84, 255],
    [84, 46, 105, 255],
    [115, 59, 112, 255],
    [150, 78, 118, 255]
  ],
  sunCore: [255, 209, 184, 255],
  sunHalo1: [255, 130, 120, 64],
  sunHalo2: [255, 100, 130, 26],
  farHill: [45, 26, 64, 255],
  farHillHi: [66, 40, 92, 255],
  midHill: [31, 17, 46, 255],
  midHillHi: [49, 28, 71, 255],
  mist: [215, 120, 175, 42],
  groundTop: [122, 75, 102, 255],
  groundTopHi: [166, 107, 140, 255],
  groundTopShadow: [84, 48, 69, 255],
  groundBody: [61, 45, 64, 255],
  groundDark: [38, 26, 41, 255],
  groundLight: [82, 62, 87, 255],
  platTop: [140, 90, 116, 255],
  platHi: [181, 123, 152, 255],
  platBody: [74, 54, 77, 255],
  platDark: [44, 30, 46, 255],
  cloud: [255, 155, 185, 52],
  cloudShadow: [180, 90, 140, 32],
  particle: [255, 165, 80, 215]
}

/** 奔狼领 · 凛冬神坛（北风狼王战斗房主题） */
export const THEME_WOLF_ARENA: MapTheme = {
  sky: [
    [10, 17, 34, 255],
    [14, 25, 48, 255],
    [20, 36, 66, 255],
    [27, 49, 86, 255],
    [36, 64, 108, 255],
    [48, 84, 134, 255]
  ],
  sunCore: [224, 245, 255, 255],
  sunHalo1: [125, 211, 252, 76],
  sunHalo2: [56, 189, 248, 30],
  farHill: [26, 44, 74, 255],
  farHillHi: [60, 96, 142, 255],
  midHill: [18, 31, 56, 255],
  midHillHi: [42, 70, 110, 255],
  mist: [165, 232, 255, 44],
  groundTop: [96, 165, 216, 255],
  groundTopHi: [186, 230, 253, 255],
  groundTopShadow: [52, 98, 148, 255],
  groundBody: [36, 49, 74, 255],
  groundDark: [22, 31, 49, 255],
  groundLight: [56, 77, 112, 255],
  platTop: [125, 200, 245, 255],
  platHi: [210, 244, 255, 255],
  platBody: [45, 63, 94, 255],
  platDark: [25, 36, 56, 255],
  cloud: [186, 230, 253, 46],
  cloudShadow: [96, 145, 205, 30],
  particle: [125, 238, 255, 220]
}

/** 风龙废墟 · 苍风高塔（风魔龙战斗房主题） */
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

/** 菌冠幽林深处（花蘑菇王前哨 · 暮紫孢子森主题） */
export const THEME_MUSH: MapTheme = {
  sky: [
    [28, 18, 52, 255],
    [42, 27, 74, 255],
    [60, 38, 98, 255],
    [82, 52, 122, 255],
    [106, 68, 145, 255],
    [134, 86, 166, 255]
  ],
  sunCore: [253, 230, 138, 255],
  sunHalo1: [244, 114, 182, 68],
  sunHalo2: [192, 132, 252, 26],
  farHill: [54, 34, 82, 255],
  farHillHi: [88, 56, 126, 255],
  midHill: [38, 24, 62, 255],
  midHillHi: [68, 44, 102, 255],
  mist: [216, 180, 254, 42],
  groundTop: [96, 58, 128, 255],
  groundTopHi: [168, 112, 214, 255],
  groundTopShadow: [58, 34, 84, 255],
  groundBody: [52, 34, 48, 255],
  groundDark: [32, 20, 32, 255],
  groundLight: [82, 54, 74, 255],
  platTop: [120, 74, 154, 255],
  platHi: [196, 148, 234, 255],
  platBody: [62, 42, 58, 255],
  platDark: [38, 24, 36, 255],
  cloud: [233, 213, 255, 44],
  cloudShadow: [126, 86, 168, 28],
  particle: [249, 168, 212, 220]
}

/** 库汉夜营 · 围炉启程（星夜群山 + 暖橙营火主题） */
export const THEME_CAMP_NIGHT: MapTheme = {
  sky: [
    [9, 13, 28, 255],
    [13, 20, 42, 255],
    [19, 29, 58, 255],
    [28, 41, 76, 255],
    [40, 52, 86, 255],
    [56, 62, 92, 255]
  ],
  sunCore: [238, 244, 255, 255],
  sunHalo1: [164, 198, 246, 62],
  sunHalo2: [110, 148, 212, 24],
  farHill: [22, 32, 54, 255],
  farHillHi: [36, 50, 78, 255],
  midHill: [17, 25, 42, 255],
  midHillHi: [28, 40, 62, 255],
  mist: [255, 186, 112, 26],
  groundTop: [46, 68, 52, 255],
  groundTopHi: [72, 98, 68, 255],
  groundTopShadow: [28, 44, 36, 255],
  groundBody: [42, 32, 26, 255],
  groundDark: [24, 18, 16, 255],
  groundLight: [64, 48, 36, 255],
  platTop: [88, 64, 44, 255],
  platHi: [124, 92, 62, 255],
  platBody: [54, 38, 26, 255],
  platDark: [32, 22, 16, 255],
  cloud: [148, 174, 218, 34],
  cloudShadow: [78, 98, 142, 22],
  particle: [255, 196, 98, 220]
}
