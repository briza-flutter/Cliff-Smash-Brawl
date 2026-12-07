/**
 * 冒险岛风 2D RPG - 像素物品图标数据（材料 / 武器 / 防具）
 *
 * 每个图标画在 16×16 的格子上，部件是纯色块：
 * - `o = true` 的部件会在后面垫一块四周各大 1 格的描边块
 * - 一层（layer）里的部件可以整体旋转（斜放的剑 / 杖），由一个旋转容器实现，不额外增加色块
 * 设计稿：docs/ui_mockup/icon_sheet.html
 */

import type { Rgba } from '../maps/types'

export interface PxIconPart {
  readonly x: number
  readonly y: number
  readonly w: number
  readonly h: number
  readonly c: Rgba
  /** 是否垫描边块 */
  readonly o: boolean
}

export interface PxIconLayer {
  /** 顺时针旋转角度（度），绕图标中心 */
  readonly rot: number
  /** 部件整体下移的格数（用于让长杖居中） */
  readonly dy: number
  readonly parts: readonly PxIconPart[]
}

export interface PxIconDef {
  readonly layers: readonly PxIconLayer[]
}

export const PX_ICON_OUTLINE: Rgba = [30, 22, 34, 255]

const P = (x: number, y: number, w: number, h: number, c: Rgba, o = true): PxIconPart => ({
  x,
  y,
  w,
  h,
  c,
  o
})
const flat = (parts: readonly PxIconPart[]): PxIconDef => ({ layers: [{ rot: 0, dy: 0, parts }] })

/* ---------------- 调色板 ---------------- */
interface Tri {
  readonly d: Rgba
  readonly m: Rgba
  readonly h: Rgba
}
const OUT: Rgba = [30, 22, 34, 255]
const STEEL: Tri = { d: [90, 104, 134, 255], m: [178, 192, 216, 255], h: [240, 246, 255, 255] }
const GOLD: Tri = { d: [150, 100, 24, 255], m: [232, 180, 56, 255], h: [255, 234, 150, 255] }
const WOOD: Tri = { d: [92, 58, 32, 255], m: [146, 96, 54, 255], h: [190, 134, 82, 255] }
const ICE: Tri = { d: [60, 130, 200, 255], m: [120, 200, 240, 255], h: [224, 248, 255, 255] }
const WIND: Tri = { d: [30, 120, 110, 255], m: [60, 190, 170, 255], h: [170, 245, 230, 255] }
const PURPLE: Tri = { d: [92, 44, 150, 255], m: [150, 90, 220, 255], h: [214, 184, 250, 255] }
const PAPER: Tri = { d: [196, 170, 120, 255], m: [240, 226, 190, 255], h: [255, 248, 228, 255] }
const RED: Tri = { d: [140, 30, 40, 255], m: [210, 56, 60, 255], h: [255, 130, 120, 255] }
const BLUE_GRIP: Rgba = [60, 90, 170, 255]
const NECK: Rgba = [40, 48, 70, 255]

/* ---------------- 材料 ---------------- */
export const PX_ICON_COIN = flat([
  P(4, 1, 8, 14, GOLD.m),
  P(2, 3, 12, 10, GOLD.m),
  P(3, 2, 10, 12, GOLD.m),
  P(5, 4, 6, 8, GOLD.d, false),
  P(6, 5, 4, 6, GOLD.m, false),
  P(7, 5, 2, 6, GOLD.h, false),
  P(4, 3, 2, 3, GOLD.h, false)
])

export const PX_ICON_STONE = flat([
  P(6, 1, 4, 2, ICE.m),
  P(4, 3, 8, 3, ICE.m),
  P(3, 6, 10, 3, ICE.m),
  P(4, 9, 8, 2, ICE.d),
  P(6, 11, 4, 2, ICE.d),
  P(7, 13, 2, 2, ICE.d),
  P(3, 6, 3, 3, ICE.d, false),
  P(6, 3, 2, 3, ICE.h, false),
  P(8, 6, 2, 2, ICE.h, false)
])

export const PX_ICON_PROTECT = flat([
  P(2, 2, 12, 8, PURPLE.m),
  P(3, 10, 10, 2, PURPLE.m),
  P(5, 12, 6, 2, PURPLE.d),
  P(7, 14, 2, 1, PURPLE.d),
  P(4, 4, 8, 6, PURPLE.d, false),
  P(7, 4, 2, 7, PURPLE.h, false),
  P(5, 6, 6, 2, PURPLE.h, false),
  P(3, 3, 3, 1, [240, 226, 255, 255], false)
])

/** 100% 强化卷（必成卷）：横卷轴 + 红色火漆封印 */
export const PX_ICON_SURE_SCROLL = flat([
  P(3, 3, 10, 10, PAPER.m),
  P(1, 2, 3, 12, WOOD.m),
  P(12, 2, 3, 12, WOOD.m),
  P(4, 5, 8, 1, PAPER.d, false),
  P(4, 10, 6, 1, PAPER.d, false),
  P(1, 2, 1, 12, WOOD.h, false),
  P(6, 6, 4, 4, RED.m),
  P(7, 7, 2, 1, RED.h, false),
  P(7, 10, 1, 3, RED.d, false),
  P(9, 10, 1, 2, RED.d, false)
])

const ENCHANT_RUNE: Rgba = [150, 90, 220, 255]
function enchantScroll(band: Rgba): PxIconDef {
  return flat([
    P(5, 2, 6, 12, PAPER.m),
    P(4, 1, 8, 2, WOOD.m),
    P(4, 13, 8, 2, WOOD.m),
    P(5, 7, 6, 2, band),
    P(5, 3, 1, 10, PAPER.h, false),
    P(10, 3, 1, 10, PAPER.d, false),
    P(7, 4, 2, 2, ENCHANT_RUNE, false),
    P(7, 10, 2, 2, ENCHANT_RUNE, false)
  ])
}

/** 附魔卷轴按品质区分封带颜色（等级 → 品质见 ui_theme.enchantRankRarity：7 级金 / 8 级紫 / 9 级蓝 / A 级绿） */
export const PX_ICON_ENCHANT = {
  fine: enchantScroll([80, 170, 80, 255]),
  rare: enchantScroll([70, 140, 220, 255]),
  epic: enchantScroll([160, 90, 220, 255]),
  legend: enchantScroll([230, 170, 50, 255])
} as const

/** 秘宝锻造：紫色秘宝箱 */
export const PX_ICON_CHEST = flat([
  P(2, 7, 12, 7, PURPLE.d),
  P(2, 3, 12, 4, PURPLE.m),
  P(2, 6, 12, 2, GOLD.m),
  P(7, 5, 2, 5, GOLD.m),
  P(5, 0, 6, 3, [255, 236, 140, 160], false),
  P(3, 4, 10, 1, PURPLE.h, false),
  P(7, 7, 2, 1, OUT, false)
])

/* ---------------- 武器 ---------------- */
interface BladeColors {
  readonly m: Rgba
  readonly h: Rgba
}

function swordParts(
  b: BladeColors,
  g: BladeColors,
  grip: Rgba,
  extra: readonly PxIconPart[]
): PxIconPart[] {
  const out: PxIconPart[] = [
    P(7, 0, 2, 11, b.m),
    P(7, -1, 1, 1, b.m),
    P(7, 0, 1, 10, b.h, false),
    P(4, 11, 8, 2, g.m),
    P(4, 11, 8, 1, g.h, false),
    P(7, 13, 2, 3, grip),
    P(6, 16, 4, 1, g.m)
  ]
  for (let i = 0; i < extra.length; i++) out.push(extra[i])
  return out
}

function dual(
  b: BladeColors,
  g: BladeColors,
  grip: Rgba,
  extra: readonly PxIconPart[] = []
): PxIconDef {
  const s = swordParts(b, g, grip, extra)
  return {
    layers: [
      { rot: -45, dy: 0, parts: s },
      { rot: 45, dy: 0, parts: s }
    ]
  }
}

function swordShield(
  b: BladeColors,
  g: BladeColors,
  grip: Rgba,
  shield: readonly PxIconPart[]
): PxIconDef {
  return {
    layers: [
      { rot: 45, dy: 0, parts: swordParts(b, g, grip, []) },
      { rot: 0, dy: 0, parts: shield }
    ]
  }
}

function shieldBase(c: Rgba): PxIconPart[] {
  return [P(1, 4, 10, 7, c), P(2, 11, 8, 2, c), P(4, 13, 4, 2, c)]
}

const GOLD_BC: BladeColors = { m: GOLD.m, h: GOLD.h }
const STEEL_BC: BladeColors = { m: STEEL.m, h: STEEL.h }
const ICE_BC: BladeColors = { m: ICE.m, h: ICE.h }

/** 武器图标：按 WeaponProto.id 索引（每把武器一个） */
export const PX_WEAPON_ICONS: Readonly<Record<string, PxIconDef>> = {
  tartaglia_polar_star: dual(ICE_BC, GOLD_BC, BLUE_GRIP),
  noelle_whiteblind: swordShield(STEEL_BC, GOLD_BC, BLUE_GRIP, shieldBase(GOLD.m)),
  diluc_wolfs_gravestone: dual(STEEL_BC, GOLD_BC, RED.d),
  jean_aquila_favonia: swordShield(STEEL_BC, GOLD_BC, WIND.d, shieldBase(WIND.m))
}

export const PX_ARMOR_ICONS: Readonly<Record<string, PxIconDef>> = {
  tartaglia: flat([
    P(4, 3, 8, 10, [145, 157, 179, 255]),
    P(6, 3, 4, 2, NECK, false),
    P(4, 11, 8, 2, [181, 31, 51, 255], false),
    P(7, 6, 2, 3, GOLD.m, false)
  ]),
  noelle: flat([
    P(4, 3, 8, 9, STEEL.m),
    P(1, 2, 4, 5, STEEL.m),
    P(11, 2, 4, 5, STEEL.m),
    P(7, 4, 2, 8, GOLD.m, false)
  ]),
  diluc: flat([
    P(4, 3, 8, 10, [36, 37, 48, 255]),
    P(6, 3, 4, 2, [243, 244, 246, 255], false),
    P(7, 6, 2, 3, RED.m, false)
  ]),
  jean: flat([
    P(4, 3, 8, 10, [40, 82, 150, 255]),
    P(5, 5, 6, 6, [244, 247, 251, 255], false),
    P(7, 4, 2, 4, GOLD.m, false)
  ])
}

/** 目标指示箭头（向下，金色） */
export const PX_ICON_ARROW_DOWN = flat([
  P(3, 2, 10, 3, GOLD.m),
  P(5, 5, 6, 3, GOLD.m),
  P(6, 8, 4, 3, GOLD.m),
  P(7, 11, 2, 2, GOLD.m),
  P(3, 2, 10, 1, GOLD.h, false),
  P(5, 5, 2, 2, GOLD.h, false)
])

/* ---------------- Toast 状态图标（白色笔画，2 格粗，画在色块徽章上；不依赖字体字形） ---------------- */
const T_W: Rgba = [255, 255, 255, 255]
export const PX_TOAST_ICONS = {
  /** 信息：小写 i */
  info: flat([
    P(7, 2, 2, 2, T_W, false),
    P(7, 6, 2, 6, T_W, false),
    P(5, 12, 6, 2, T_W, false),
    P(5, 6, 2, 2, T_W, false)
  ]),
  /** 成功：对勾 */
  success: flat([
    P(2, 8, 2, 2, T_W, false),
    P(4, 10, 2, 2, T_W, false),
    P(6, 12, 2, 2, T_W, false),
    P(8, 10, 2, 2, T_W, false),
    P(10, 8, 2, 2, T_W, false),
    P(12, 6, 2, 2, T_W, false),
    P(14, 4, 2, 2, T_W, false)
  ]),
  /** 警告：感叹号 */
  warn: flat([P(7, 2, 2, 8, T_W, false), P(7, 12, 2, 2, T_W, false)]),
  /** 失败：叉 */
  error: flat([
    P(3, 3, 2, 2, T_W, false),
    P(5, 5, 2, 2, T_W, false),
    P(7, 7, 2, 2, T_W, false),
    P(9, 9, 2, 2, T_W, false),
    P(11, 11, 2, 2, T_W, false),
    P(11, 3, 2, 2, T_W, false),
    P(9, 5, 2, 2, T_W, false),
    P(5, 9, 2, 2, T_W, false),
    P(3, 11, 2, 2, T_W, false)
  ])
} as const

/* ---------------- 英雄像素头像（16×16 半身像，配色取自各自骨骼） ---------------- */
const SKIN: Rgba = [254, 232, 214, 255]
const EYE_HI: Rgba = [255, 255, 255, 255]

/** 英雄头像：按英雄 ID 索引 */
export const PX_HERO_PORTRAITS: Readonly<Record<string, PxIconDef>> = {
  tartaglia: flat([
    P(3, 13, 10, 3, [145, 157, 179, 255]),
    P(2, 4, 12, 8, [212, 103, 44, 255]),
    P(4, 1, 8, 3, [212, 103, 44, 255]),
    P(4, 5, 8, 7, SKIN, false),
    P(4, 4, 8, 2, [212, 103, 44, 255], false),
    P(3, 2, 5, 2, [244, 247, 252, 255]),
    P(4, 2, 2, 2, [200, 35, 55, 255], false),
    P(5, 8, 2, 2, [33, 94, 184, 255], false),
    P(9, 8, 2, 2, [33, 94, 184, 255], false),
    P(5, 8, 1, 1, EYE_HI, false),
    P(9, 8, 1, 1, EYE_HI, false),
    P(4, 12, 8, 2, [181, 31, 51, 255])
  ]),
  noelle: flat([
    P(2, 13, 12, 3, [42, 40, 54, 255]),
    P(2, 4, 12, 9, [213, 205, 219, 255]),
    P(4, 1, 8, 3, [248, 250, 252, 255]),
    P(2, 2, 3, 3, [220, 38, 62, 255]),
    P(4, 5, 8, 7, SKIN, false),
    P(4, 4, 8, 2, [213, 205, 219, 255], false),
    P(5, 8, 2, 2, [154, 140, 88, 255], false),
    P(9, 8, 2, 2, [154, 140, 88, 255], false),
    P(5, 8, 1, 1, EYE_HI, false),
    P(9, 8, 1, 1, EYE_HI, false),
    P(4, 12, 8, 2, [203, 213, 225, 255])
  ]),
  diluc: flat([
    P(3, 13, 10, 3, [36, 37, 48, 255]),
    P(2, 4, 12, 9, [196, 29, 41, 255]),
    P(4, 1, 8, 3, [239, 68, 68, 255]),
    P(4, 5, 8, 7, SKIN, false),
    P(4, 4, 8, 2, [196, 29, 41, 255], false),
    P(5, 8, 2, 2, [220, 38, 38, 255], false),
    P(9, 8, 2, 2, [220, 38, 38, 255], false),
    P(5, 8, 1, 1, EYE_HI, false),
    P(9, 8, 1, 1, EYE_HI, false),
    P(7, 13, 2, 2, [243, 244, 246, 255], false)
  ]),
  jean: flat([
    P(3, 13, 10, 3, [40, 82, 150, 255]),
    P(2, 4, 12, 9, [232, 196, 104, 255]),
    P(5, 1, 6, 3, [254, 240, 168, 255]),
    P(2, 2, 3, 2, [28, 34, 48, 255]),
    P(4, 5, 8, 7, SKIN, false),
    P(4, 4, 8, 2, [232, 196, 104, 255], false),
    P(5, 8, 2, 2, [56, 152, 184, 255], false),
    P(9, 8, 2, 2, [56, 152, 184, 255], false),
    P(5, 8, 1, 1, EYE_HI, false),
    P(9, 8, 1, 1, EYE_HI, false),
    P(4, 12, 8, 2, [244, 247, 251, 255])
  ])
}

export function getHeroPxPortrait(heroId: string | undefined): PxIconDef {
  if (heroId === undefined) return PX_HERO_PORTRAITS.tartaglia
  return PX_HERO_PORTRAITS[heroId] ?? PX_HERO_PORTRAITS.tartaglia
}

/** 未知武器的兜底图标 */
export const PX_ICON_SWORD_FALLBACK: PxIconDef = PX_WEAPON_ICONS.tartaglia_polar_star
export const PX_ICON_ARMOR_FALLBACK: PxIconDef = PX_ARMOR_ICONS.tartaglia

export function getWeaponPxIcon(weaponId: string | undefined): PxIconDef {
  if (weaponId === undefined) return PX_ICON_SWORD_FALLBACK
  return PX_WEAPON_ICONS[weaponId] ?? PX_ICON_SWORD_FALLBACK
}

export function getArmorPxIcon(heroId: string | undefined): PxIconDef {
  if (heroId === undefined) return PX_ICON_ARMOR_FALLBACK
  return PX_ARMOR_ICONS[heroId] ?? PX_ICON_ARMOR_FALLBACK
}

/** 单个图标需要的色块数（描边块 + 填充块），用于对象池预估 */
export function countPxIconRects(def: PxIconDef): number {
  let n = 0
  for (let i = 0; i < def.layers.length; i++) {
    const parts = def.layers[i].parts
    for (let j = 0; j < parts.length; j++) n += parts[j].o ? 2 : 1
  }
  return n
}
