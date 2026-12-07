/**
 * 场景装饰物 · 第一季（库汉 / 蘑菇林地 / 奔狼领 / 风龙废墟）
 */

import type { Rgba, Season1PropType } from '../maps/types'
import { pushRect, type RectCursor } from '../scene_rects'
import type { PropDrawer } from './types'

const C_STONE_BASE: Rgba = [140, 131, 122, 255]
const C_WALL_MAIN: Rgba = [235, 217, 190, 255]
const C_WALL_EAVE: Rgba = [191, 167, 134, 255]
const C_WALL_SHADE: Rgba = [209, 188, 157, 255]
const C_BEAM: Rgba = [120, 76, 44, 255]
const C_BEAM_DARK: Rgba = [99, 61, 34, 255]
const C_CHIMNEY: Rgba = [140, 83, 71, 255]
const C_CHIMNEY_CAP: Rgba = [110, 62, 52, 255]
const C_ROOF_1: Rgba = [168, 60, 47, 255]
const C_ROOF_2: Rgba = [199, 76, 60, 255]
const C_ROOF_3: Rgba = [219, 94, 77, 255]
const C_ROOF_4: Rgba = [235, 113, 96, 255]
const C_STEP: Rgba = [163, 153, 142, 255]
const C_DOOR_OUT: Rgba = [110, 63, 32, 255]
const C_DOOR_IN: Rgba = [135, 81, 45, 255]
const C_KNOB: Rgba = [255, 210, 87, 255]
const C_WIN_FRAME: Rgba = [110, 69, 38, 255]
const C_WIN_GLOW: Rgba = [255, 226, 133, 255]

const C_TRUNK_ROOT: Rgba = [89, 55, 31, 255]
const C_TRUNK: Rgba = [110, 71, 43, 255]
const C_TRUNK_HI: Rgba = [135, 90, 56, 255]
const C_TRUNK_SHADE: Rgba = [79, 49, 27, 255]
const C_LEAF_SHADOW_1: Rgba = [34, 94, 51, 255]
const C_LEAF_SHADOW_2: Rgba = [41, 112, 60, 255]
const C_LEAF_MID_1: Rgba = [47, 130, 68, 255]
const C_LEAF_MID_2: Rgba = [61, 161, 85, 255]
const C_LEAF_MID_3: Rgba = [84, 189, 107, 255]
const C_LEAF_HI: Rgba = [126, 224, 140, 255]

const C_LAMP_HALO_1: Rgba = [255, 230, 130, 62]
const C_LAMP_BASE: Rgba = [52, 60, 74, 255]
const C_LAMP_POLE: Rgba = [67, 77, 94, 255]
const C_LAMP_CAP: Rgba = [45, 52, 64, 255]
const C_LAMP_BULB: Rgba = [255, 234, 138, 255]
const C_LAMP_CORE: Rgba = [255, 255, 255, 255]

const C_SIGN_POST: Rgba = [99, 62, 36, 255]
const C_SIGN_FRAME: Rgba = [143, 93, 50, 255]
const C_SIGN_BOARD: Rgba = [209, 151, 92, 255]

const C_BUSH_DARK: Rgba = [42, 110, 56, 255]
const C_BUSH_MID: Rgba = [57, 143, 73, 255]
const C_BUSH_HI: Rgba = [84, 184, 98, 255]

const C_FLOWER_STEM: Rgba = [61, 153, 73, 255]
const C_FLOWER_PETAL: Rgba = [255, 212, 82, 255]
const C_FLOWER_CORE: Rgba = [255, 120, 71, 255]

const C_SHROOM_STEM: Rgba = [239, 224, 197, 255]
const C_SHROOM_CAP: Rgba = [209, 67, 63, 255]
const C_SHROOM_HI: Rgba = [227, 93, 89, 255]
const C_SHROOM_DOT: Rgba = [255, 248, 235, 255]

const C_PILLAR_BASE: Rgba = [74, 60, 82, 255]
const C_PILLAR_BODY: Rgba = [97, 79, 107, 255]
const C_PILLAR_HI: Rgba = [122, 101, 133, 255]
const C_PILLAR_SHADE: Rgba = [70, 55, 79, 255]

const C_TORCH_HALO_2: Rgba = [255, 130, 45, 42]
const C_TORCH_HALO_1: Rgba = [255, 175, 65, 64]
const C_TORCH_POLE: Rgba = [77, 58, 77, 255]
const C_TORCH_CUP: Rgba = [46, 34, 48, 255]
const C_TORCH_FLAME: Rgba = [255, 128, 36, 255]
const C_TORCH_CORE: Rgba = [255, 224, 102, 255]

const C_FROST_BASE: Rgba = [48, 66, 98, 255]
const C_FROST_BODY: Rgba = [74, 102, 142, 255]
const C_FROST_HI: Rgba = [125, 178, 228, 255]
const C_FROST_SHADE: Rgba = [38, 52, 79, 255]
const C_FROST_SNOW: Rgba = [216, 240, 255, 255]

const C_ICE_DARK: Rgba = [30, 82, 165, 255]
const C_ICE_MID: Rgba = [56, 189, 248, 235]
const C_ICE_CORE: Rgba = [207, 250, 254, 255]

const C_WIND_BASE: Rgba = [32, 52, 68, 255]
const C_WIND_BODY: Rgba = [50, 84, 106, 255]
const C_WIND_HI: Rgba = [86, 134, 158, 255]
const C_WIND_HALO: Rgba = [45, 212, 191, 64]
const C_WIND_CORE: Rgba = [153, 246, 228, 255]
const C_MOSS_DARK: Rgba = [26, 94, 84, 255]
const C_MOSS_BRIGHT: Rgba = [52, 168, 146, 255]

function drawTreeProp(cursor: RectCursor, x: number, y: number): void {
  pushRect(cursor, x - 16, y - 10, 32, 10, C_TRUNK_ROOT)
  pushRect(cursor, x - 11, y - 96, 22, 92, C_TRUNK)
  pushRect(cursor, x - 7, y - 92, 6, 84, C_TRUNK_HI)
  pushRect(cursor, x + 4, y - 80, 5, 72, C_TRUNK_SHADE)
  pushRect(cursor, x - 48, y - 138, 96, 52, C_LEAF_SHADOW_1)
  pushRect(cursor, x - 36, y - 170, 72, 40, C_LEAF_SHADOW_2)
  pushRect(cursor, x - 44, y - 144, 86, 48, C_LEAF_MID_1)
  pushRect(cursor, x - 32, y - 176, 62, 38, C_LEAF_MID_2)
  pushRect(cursor, x - 20, y - 196, 40, 24, C_LEAF_MID_3)
  pushRect(cursor, x - 14, y - 192, 20, 12, C_LEAF_HI)
}

function drawHouseProp(cursor: RectCursor, x: number, y: number): void {
  pushRect(cursor, x - 66, y - 14, 132, 14, C_STONE_BASE)
  pushRect(cursor, x - 62, y - 114, 124, 100, C_WALL_MAIN)
  pushRect(cursor, x - 62, y - 114, 124, 12, C_WALL_EAVE)
  pushRect(cursor, x + 46, y - 114, 16, 100, C_WALL_SHADE)
  pushRect(cursor, x - 64, y - 114, 8, 100, C_BEAM)
  pushRect(cursor, x + 56, y - 114, 8, 100, C_BEAM_DARK)
  pushRect(cursor, x + 28, y - 178, 18, 34, C_CHIMNEY)
  pushRect(cursor, x + 25, y - 184, 24, 8, C_CHIMNEY_CAP)
  pushRect(cursor, x - 78, y - 134, 156, 22, C_ROOF_1)
  pushRect(cursor, x - 74, y - 148, 148, 18, C_ROOF_2)
  pushRect(cursor, x - 58, y - 166, 116, 20, C_ROOF_3)
  pushRect(cursor, x - 38, y - 180, 76, 16, C_ROOF_4)
  pushRect(cursor, x - 20, y - 10, 40, 10, C_STEP)
  pushRect(cursor, x - 16, y - 58, 32, 48, C_DOOR_OUT)
  pushRect(cursor, x - 12, y - 54, 24, 42, C_DOOR_IN)
  pushRect(cursor, x + 4, y - 34, 4, 6, C_KNOB)
  for (const wx of [x - 46, x + 22]) {
    pushRect(cursor, wx - 2, y - 88, 28, 28, C_WIN_FRAME)
    pushRect(cursor, wx, y - 86, 24, 24, C_WIN_GLOW)
    pushRect(cursor, wx + 10, y - 86, 4, 24, C_WIN_FRAME)
    pushRect(cursor, wx, y - 76, 24, 4, C_WIN_FRAME)
  }
}

function drawLampProp(cursor: RectCursor, x: number, y: number): void {
  pushRect(cursor, x - 20, y - 134, 40, 40, C_LAMP_HALO_1)
  pushRect(cursor, x - 10, y - 12, 20, 12, C_LAMP_BASE)
  pushRect(cursor, x - 4, y - 104, 8, 94, C_LAMP_POLE)
  pushRect(cursor, x - 12, y - 108, 24, 6, C_LAMP_CAP)
  pushRect(cursor, x - 8, y - 124, 16, 16, C_LAMP_BULB)
  pushRect(cursor, x - 4, y - 120, 8, 8, C_LAMP_CORE)
  pushRect(cursor, x - 14, y - 130, 28, 6, C_LAMP_CAP)
}

function drawSignProp(cursor: RectCursor, x: number, y: number): void {
  pushRect(cursor, x - 4, y - 34, 8, 34, C_SIGN_POST)
  pushRect(cursor, x - 26, y - 64, 52, 32, C_SIGN_FRAME)
  pushRect(cursor, x - 22, y - 60, 44, 24, C_SIGN_BOARD)
  pushRect(cursor, x - 16, y - 54, 32, 4, C_SIGN_FRAME)
  pushRect(cursor, x - 16, y - 46, 22, 4, C_SIGN_FRAME)
}

function drawBushProp(cursor: RectCursor, x: number, y: number): void {
  pushRect(cursor, x - 30, y - 20, 60, 20, C_BUSH_DARK)
  pushRect(cursor, x - 24, y - 32, 48, 16, C_BUSH_MID)
  pushRect(cursor, x - 14, y - 38, 26, 10, C_BUSH_HI)
}

function drawFlowerProp(cursor: RectCursor, x: number, y: number): void {
  pushRect(cursor, x - 2, y - 14, 4, 14, C_FLOWER_STEM)
  pushRect(cursor, x - 6, y - 22, 12, 10, C_FLOWER_PETAL)
  pushRect(cursor, x - 2, y - 19, 4, 4, C_FLOWER_CORE)
}

function drawShroomProp(cursor: RectCursor, x: number, y: number): void {
  pushRect(cursor, x - 6, y - 16, 12, 16, C_SHROOM_STEM)
  pushRect(cursor, x - 18, y - 32, 36, 16, C_SHROOM_CAP)
  pushRect(cursor, x - 12, y - 38, 24, 8, C_SHROOM_HI)
  pushRect(cursor, x - 10, y - 30, 6, 6, C_SHROOM_DOT)
  pushRect(cursor, x + 4, y - 26, 5, 5, C_SHROOM_DOT)
}

function drawPillarProp(cursor: RectCursor, x: number, y: number): void {
  pushRect(cursor, x - 24, y - 18, 48, 18, C_PILLAR_BASE)
  pushRect(cursor, x - 18, y - 182, 36, 164, C_PILLAR_BODY)
  pushRect(cursor, x - 14, y - 178, 8, 156, C_PILLAR_HI)
  pushRect(cursor, x + 8, y - 178, 10, 156, C_PILLAR_SHADE)
  pushRect(cursor, x - 26, y - 198, 52, 16, C_PILLAR_BASE)
}

function drawFrostPillarProp(cursor: RectCursor, x: number, y: number): void {
  pushRect(cursor, x - 34, y - 10, 68, 10, C_FROST_SHADE)
  pushRect(cursor, x - 26, y - 24, 52, 14, C_FROST_BASE)
  pushRect(cursor, x - 18, y - 208, 36, 184, C_FROST_BODY)
  pushRect(cursor, x - 14, y - 202, 8, 174, C_FROST_HI)
  pushRect(cursor, x + 6, y - 196, 10, 168, C_FROST_SHADE)
  pushRect(cursor, x - 28, y - 222, 56, 14, C_FROST_BASE)
  pushRect(cursor, x - 24, y - 226, 48, 6, C_FROST_SNOW)
  pushRect(cursor, x - 22, y - 262, 44, 34, C_WIND_HALO)
  pushRect(cursor, x - 10, y - 252, 20, 26, C_ICE_MID)
  pushRect(cursor, x - 5, y - 246, 10, 16, C_ICE_CORE)
}

function drawIceCrystalProp(cursor: RectCursor, x: number, y: number): void {
  pushRect(cursor, x - 30, y - 8, 60, 8, C_FROST_SHADE)
  pushRect(cursor, x - 24, y - 34, 14, 26, C_ICE_DARK)
  pushRect(cursor, x + 10, y - 30, 14, 22, C_ICE_DARK)
  pushRect(cursor, x - 16, y - 48, 12, 40, C_ICE_MID)
  pushRect(cursor, x + 3, y - 42, 11, 34, C_ICE_MID)
  pushRect(cursor, x - 7, y - 68, 16, 60, C_ICE_MID)
  pushRect(cursor, x - 3, y - 62, 7, 48, C_ICE_CORE)
}

function drawWindObeliskProp(cursor: RectCursor, x: number, y: number): void {
  pushRect(cursor, x - 28, y - 10, 56, 10, C_WIND_BASE)
  pushRect(cursor, x - 20, y - 24, 40, 14, C_WIND_BODY)
  pushRect(cursor, x - 13, y - 132, 26, 108, C_WIND_BODY)
  pushRect(cursor, x - 9, y - 126, 6, 98, C_WIND_HI)
  pushRect(cursor, x - 6, y - 96, 12, 34, C_WIND_CORE)
  pushRect(cursor, x - 24, y - 196, 48, 48, C_WIND_HALO)
  pushRect(cursor, x - 10, y - 184, 20, 26, C_WIND_CORE)
  pushRect(cursor, x - 16, y - 260, 4, 52, C_WIND_HALO)
  pushRect(cursor, x + 12, y - 285, 4, 62, C_WIND_HALO)
}

function drawWolfAltarProp(cursor: RectCursor, x: number, y: number): void {
  pushRect(cursor, x - 96, y - 12, 192, 12, C_FROST_SHADE)
  pushRect(cursor, x - 72, y - 24, 144, 12, C_FROST_BASE)
  pushRect(cursor, x - 48, y - 34, 96, 10, C_FROST_HI)
  pushRect(cursor, x - 40, y - 34, 80, 4, C_ICE_CORE)
  pushRect(cursor, x - 34, y - 108, 68, 68, C_WIND_HALO)
  pushRect(cursor, x - 5, y - 118, 10, 86, C_ICE_MID)
  pushRect(cursor, x - 2, y - 114, 4, 80, C_ICE_CORE)
  pushRect(cursor, x - 18, y - 104, 36, 7, C_FROST_HI)
  pushRect(cursor, x - 4, y - 130, 8, 26, C_FROST_SNOW)
}

function drawRuinArchProp(cursor: RectCursor, x: number, y: number): void {
  pushRect(cursor, x - 76, y - 16, 42, 16, C_WIND_BASE)
  pushRect(cursor, x + 34, y - 16, 42, 16, C_WIND_BASE)
  pushRect(cursor, x - 68, y - 210, 28, 194, C_WIND_BODY)
  pushRect(cursor, x - 64, y - 204, 8, 184, C_WIND_HI)
  pushRect(cursor, x + 40, y - 210, 28, 194, C_WIND_BODY)
  pushRect(cursor, x + 44, y - 204, 8, 184, C_WIND_HI)
  pushRect(cursor, x - 82, y - 232, 164, 24, C_WIND_BASE)
  pushRect(cursor, x - 74, y - 228, 148, 8, C_WIND_HI)
  pushRect(cursor, x - 58, y - 248, 56, 16, C_WIND_BODY)
  pushRect(cursor, x + 16, y - 244, 44, 12, C_MOSS_DARK)
  pushRect(cursor, x - 64, y - 140, 10, 38, C_MOSS_BRIGHT)
}

function drawTorchProp(cursor: RectCursor, x: number, y: number): void {
  pushRect(cursor, x - 28, y - 102, 56, 56, C_TORCH_HALO_2)
  pushRect(cursor, x - 16, y - 90, 32, 32, C_TORCH_HALO_1)
  pushRect(cursor, x - 4, y - 54, 8, 54, C_TORCH_POLE)
  pushRect(cursor, x - 8, y - 62, 16, 10, C_TORCH_CUP)
  pushRect(cursor, x - 6, y - 78, 12, 16, C_TORCH_FLAME)
  pushRect(cursor, x - 3, y - 86, 6, 12, C_TORCH_CORE)
}

const C_COLHEN_STONE_DARK: Rgba = [94, 92, 90, 255]
const C_COLHEN_STONE: Rgba = [138, 134, 128, 255]
const C_COLHEN_STONE_HI: Rgba = [174, 169, 160, 255]
const C_FORGE_EMBER: Rgba = [255, 118, 36, 255]
const C_LAB_ROOF: Rgba = [58, 62, 108, 255]
const C_LAB_ROOF_HI: Rgba = [86, 92, 152, 255]
const C_LAB_WALL: Rgba = [126, 128, 148, 255]
const C_LAB_WALL_SHADE: Rgba = [92, 94, 116, 255]
const C_LAB_ARCANE: Rgba = [164, 122, 255, 255]
const C_BANNER_RED: Rgba = [168, 34, 46, 255]
const C_BANNER_RED_DARK: Rgba = [118, 22, 32, 255]
const C_BANNER_GOLD: Rgba = [238, 194, 78, 255]

/** 库汉地标 · 欧式石砌风车塔 */
function drawColhenWindmillProp(cursor: RectCursor, x: number, y: number): void {
  // 石砌底座与锥形塔身
  pushRect(cursor, x - 46, y - 16, 92, 16, C_COLHEN_STONE_DARK)
  pushRect(cursor, x - 38, y - 118, 76, 104, C_COLHEN_STONE)
  pushRect(cursor, x - 32, y - 216, 64, 102, C_WALL_MAIN)
  pushRect(cursor, x + 16, y - 216, 16, 200, C_WALL_SHADE)
  pushRect(cursor, x - 36, y - 122, 72, 8, C_BEAM)
  // 红瓦圆锥顶
  pushRect(cursor, x - 42, y - 232, 84, 18, C_ROOF_1)
  pushRect(cursor, x - 32, y - 248, 64, 18, C_ROOF_2)
  pushRect(cursor, x - 18, y - 262, 36, 16, C_ROOF_3)
  // 木门与暖光圆窗
  pushRect(cursor, x - 14, y - 52, 28, 42, C_DOOR_OUT)
  pushRect(cursor, x - 10, y - 48, 20, 36, C_DOOR_IN)
  pushRect(cursor, x - 10, y - 162, 20, 22, C_WIN_FRAME)
  pushRect(cursor, x - 7, y - 159, 14, 16, C_WIN_GLOW)
}

/** 库汉地标 · 福格斯铁匠铺石炉 */
function drawColhenForgeProp(cursor: RectCursor, x: number, y: number): void {
  // 石砌高烟囱（动态炊烟由 scene_ambient 渲染）
  pushRect(cursor, x + 18, y - 196, 28, 110, C_COLHEN_STONE_DARK)
  pushRect(cursor, x + 22, y - 192, 12, 100, C_COLHEN_STONE)
  pushRect(cursor, x + 14, y - 204, 36, 10, C_CHIMNEY_CAP)
  // 开放式木柱棚顶
  pushRect(cursor, x - 72, y - 134, 144, 16, C_ROOF_1)
  pushRect(cursor, x - 62, y - 148, 124, 16, C_ROOF_2)
  pushRect(cursor, x - 64, y - 120, 10, 120, C_BEAM_DARK)
  pushRect(cursor, x + 54, y - 120, 10, 120, C_BEAM_DARK)
  // 石砌锻炉炉体与炙热炉膛底焰（炉火光晕、跳动焰心与火星由 scene_ambient 渲染）
  pushRect(cursor, x - 52, y - 84, 88, 84, C_COLHEN_STONE)
  pushRect(cursor, x - 52, y - 84, 88, 12, C_COLHEN_STONE_HI)
  pushRect(cursor, x - 34, y - 54, 44, 38, C_COLHEN_STONE_DARK)
  pushRect(cursor, x - 28, y - 48, 32, 28, C_FORGE_EMBER)
}

/** 库汉地标 · 布林魔法研究室（尖顶奥术塔屋） */
function drawMagicLabProp(cursor: RectCursor, x: number, y: number): void {
  // 暗青石底座与主体（屋顶悬浮奥术水晶与光晕由 scene_ambient 渲染）
  pushRect(cursor, x - 64, y - 14, 128, 14, C_COLHEN_STONE_DARK)
  pushRect(cursor, x - 58, y - 118, 116, 104, C_LAB_WALL)
  pushRect(cursor, x + 40, y - 118, 18, 104, C_LAB_WALL_SHADE)
  // 蓝紫尖顶屋檐
  pushRect(cursor, x - 74, y - 136, 148, 20, C_LAB_ROOF)
  pushRect(cursor, x - 58, y - 156, 116, 22, C_LAB_ROOF_HI)
  pushRect(cursor, x - 38, y - 178, 76, 24, C_LAB_ROOF)
  pushRect(cursor, x - 20, y - 200, 40, 24, C_LAB_ROOF_HI)
  pushRect(cursor, x - 8, y - 216, 16, 18, C_LAB_ROOF)
  // 拱门与发紫光的魔法圆窗
  pushRect(cursor, x - 16, y - 58, 32, 46, C_DOOR_OUT)
  pushRect(cursor, x - 12, y - 54, 24, 40, C_LAB_ROOF)
  for (const wx of [x - 44, x + 20]) {
    pushRect(cursor, wx - 2, y - 92, 26, 28, C_LAB_ROOF)
    pushRect(cursor, wx, y - 90, 22, 24, C_LAB_ARCANE)
    pushRect(cursor, wx + 6, y - 84, 10, 12, C_WIN_GLOW)
  }
}

/** 库汉地标 · 卡布兰佣兵团绯红金徽战旗 */
function drawMercenaryBannerProp(cursor: RectCursor, x: number, y: number): void {
  pushRect(cursor, x - 12, y - 10, 24, 10, C_COLHEN_STONE_DARK)
  pushRect(cursor, x - 3, y - 154, 6, 146, C_LAMP_POLE)
  pushRect(cursor, x - 6, y - 166, 12, 14, C_BANNER_GOLD)
  pushRect(cursor, x - 22, y - 146, 44, 6, C_BANNER_GOLD)
  // 绯红长旗（底部随风摆动燕尾由 scene_ambient 渲染）
  pushRect(cursor, x - 18, y - 140, 36, 68, C_BANNER_RED)
  pushRect(cursor, x + 8, y - 140, 10, 68, C_BANNER_RED_DARK)
  // 旗面金色十字盾徽
  pushRect(cursor, x - 4, y - 126, 8, 36, C_BANNER_GOLD)
  pushRect(cursor, x - 12, y - 114, 24, 8, C_BANNER_GOLD)
}

/** 库汉地标 · 村口/码头分界石拱牌坊 */
function drawColhenArchProp(cursor: RectCursor, x: number, y: number): void {
  // 左右厚重石柱基座与柱身
  pushRect(cursor, x - 86, y - 16, 44, 16, C_COLHEN_STONE_DARK)
  pushRect(cursor, x + 42, y - 16, 44, 16, C_COLHEN_STONE_DARK)
  pushRect(cursor, x - 78, y - 188, 30, 174, C_COLHEN_STONE)
  pushRect(cursor, x - 74, y - 184, 8, 164, C_COLHEN_STONE_HI)
  pushRect(cursor, x + 48, y - 188, 30, 174, C_COLHEN_STONE)
  pushRect(cursor, x + 52, y - 184, 8, 164, C_COLHEN_STONE_HI)
  // 拱顶横梁与中世纪城垛
  pushRect(cursor, x - 92, y - 214, 184, 28, C_COLHEN_STONE_DARK)
  pushRect(cursor, x - 84, y - 210, 168, 10, C_COLHEN_STONE_HI)
  pushRect(cursor, x - 84, y - 228, 28, 14, C_COLHEN_STONE)
  pushRect(cursor, x - 18, y - 228, 36, 14, C_COLHEN_STONE)
  pushRect(cursor, x + 56, y - 228, 28, 14, C_COLHEN_STONE)
  // 拱梁中央佣兵团金边红徽旗
  pushRect(cursor, x - 14, y - 196, 28, 40, C_BANNER_RED)
  pushRect(cursor, x - 4, y - 188, 8, 24, C_BANNER_GOLD)
  pushRect(cursor, x - 10, y - 180, 20, 6, C_BANNER_GOLD)
}

const C_CAMP_STONE_DARK: Rgba = [58, 56, 64, 255]
const C_CAMP_STONE: Rgba = [88, 86, 96, 255]
const C_CAMP_STONE_HI: Rgba = [126, 114, 108, 255]
const C_CAMP_LOG_DARK: Rgba = [66, 40, 24, 255]
const C_CAMP_LOG: Rgba = [104, 64, 38, 255]
const C_CAMP_LOG_HI: Rgba = [142, 92, 52, 255]
const C_CAMP_EMBER_DEEP: Rgba = [196, 56, 24, 255]
const C_CAMP_EMBER_BRIGHT: Rgba = [255, 148, 42, 255]
const C_CAMP_GROUND_GLOW: Rgba = [255, 138, 46, 36]

/** 营地篝火石坑与原木柴堆（跳动火焰与飘升火星由 entity_renderer 实时渲染） */
function drawCampfireProp(cursor: RectCursor, x: number, y: number): void {
  // 地面微暖反光
  pushRect(cursor, x - 130, y - 4, 260, 12, C_CAMP_GROUND_GLOW)
  // 卵石火坑底座
  pushRect(cursor, x - 46, y - 10, 92, 12, C_CAMP_STONE_DARK)
  pushRect(cursor, x - 42, y - 14, 18, 12, C_CAMP_STONE)
  pushRect(cursor, x - 20, y - 12, 20, 10, C_CAMP_STONE_HI)
  pushRect(cursor, x + 2, y - 13, 18, 11, C_CAMP_STONE)
  pushRect(cursor, x + 24, y - 14, 18, 12, C_CAMP_STONE_HI)
  // 交叉原木柴堆
  pushRect(cursor, x - 34, y - 22, 68, 10, C_CAMP_LOG_DARK)
  pushRect(cursor, x - 28, y - 26, 56, 8, C_CAMP_LOG)
  pushRect(cursor, x - 22, y - 28, 18, 5, C_CAMP_LOG_HI)
  pushRect(cursor, x + 6, y - 28, 16, 5, C_CAMP_LOG_HI)
  // 炽热红炭底
  pushRect(cursor, x - 22, y - 20, 44, 8, C_CAMP_EMBER_DEEP)
  pushRect(cursor, x - 14, y - 22, 28, 6, C_CAMP_EMBER_BRIGHT)
}

/** 围坐烤火用的营地原木凳 */
function drawCampLogProp(cursor: RectCursor, x: number, y: number): void {
  // 地面投影与支脚石块
  pushRect(cursor, x - 34, y - 6, 12, 6, C_CAMP_STONE_DARK)
  pushRect(cursor, x + 22, y - 6, 12, 6, C_CAMP_STONE_DARK)
  // 横放圆木主体与年轮端面
  pushRect(cursor, x - 40, y - 20, 80, 15, C_CAMP_LOG_DARK)
  pushRect(cursor, x - 38, y - 19, 76, 9, C_CAMP_LOG)
  pushRect(cursor, x - 34, y - 19, 68, 3, C_CAMP_LOG_HI)
  pushRect(cursor, x - 42, y - 18, 8, 11, C_CAMP_LOG_HI)
  pushRect(cursor, x + 34, y - 18, 8, 11, C_CAMP_LOG_HI)
}

/** 第一季（库汉区域）装饰物绘制表 */
export const SEASON1_PROP_DRAWERS: Record<Season1PropType, PropDrawer> = {
  tree: drawTreeProp,
  house: drawHouseProp,
  lamp: drawLampProp,
  sign: drawSignProp,
  bush: drawBushProp,
  flower: drawFlowerProp,
  shroom: drawShroomProp,
  pillar: drawPillarProp,
  frost_pillar: drawFrostPillarProp,
  ice_crystal: drawIceCrystalProp,
  wind_obelisk: drawWindObeliskProp,
  wolf_altar: drawWolfAltarProp,
  ruin_arch: drawRuinArchProp,
  torch: drawTorchProp,
  colhen_windmill: drawColhenWindmillProp,
  colhen_forge: drawColhenForgeProp,
  magic_lab: drawMagicLabProp,
  mercenary_banner: drawMercenaryBannerProp,
  colhen_arch: drawColhenArchProp,
  campfire: drawCampfireProp,
  camp_log: drawCampLogProp
}
