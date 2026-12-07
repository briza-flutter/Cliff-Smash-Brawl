/**
 * 冒险岛风 2D RPG - 像素风界面主题令牌
 *
 * 两套主题按当前地图类别自动切换：
 * - `town`    A 木框羊皮纸：城镇（地图 kind 为 'town'）
 * - `dungeon` B 夜蓝石板：野外、首领、挑战、深渊、PVP 等其余地图
 *
 * 所有颜色都是模块级常量数组，组件按数组引用缓存对应的 `lua.Color`，
 * 主题切换时引用变化即触发一次重写，同主题下重复写入会被句柄缓存拦截。
 */

import type { Rgba } from '../maps/types'
import type { MapleWorld } from '../world/types'

export type UiThemeId = 'town' | 'dungeon'

/** 按钮色调（与 DialogButtonTone 对齐） */
export type PxButtonTone = 'primary' | 'secondary' | 'danger' | 'gold'

export interface PxButtonColors {
  readonly fill: Rgba
  readonly hi: Rgba
  readonly shade: Rgba
  readonly hover: Rgba
}

export interface UiTheme {
  readonly id: UiThemeId
  /** 外描边（最深） */
  readonly outline: Rgba
  /** 面板边框 */
  readonly border: Rgba
  /** 面板边框顶部高光 */
  readonly borderHi: Rgba
  /** 面板填充 */
  readonly fill: Rgba
  /** 面板底部暗边 / 物品格底色 */
  readonly fillShade: Rgba
  /** 标题栏 */
  readonly header: Rgba
  readonly headerHi: Rgba
  readonly headerShade: Rgba
  /** 金色饰边（标题栏下沿、页签下划线、小方块） */
  readonly trim: Rgba
  /** 标题文字与其描边 */
  readonly title: Rgba
  readonly titleOutline: Rgba
  /** 正文与次要文字 */
  readonly text: Rgba
  readonly sub: Rgba
  /** 正文是否需要描边（深色主题开启，浅色羊皮纸关闭） */
  readonly textOutline: boolean
  /** 卡片边线与填充 */
  readonly rowLine: Rgba
  readonly rowFill: Rgba
  /** 卡片标题前的小方块 */
  readonly bullet: Rgba
  /** 底部提示条 */
  readonly footer: Rgba
  /** 未选中页签 */
  readonly tabOff: Rgba
  readonly tabOffText: Rgba
  /** 键盘 / 手柄焦点框 */
  readonly focus: Rgba
  /** 弹窗遮罩 */
  readonly backdrop: Rgba
  /** 小标签（铭牌 / 资源 / 单人 1/4） */
  readonly tagFill: Rgba
  readonly tagText: Rgba
  readonly btn: Readonly<Record<PxButtonTone, PxButtonColors>>
  readonly btnDisabled: PxButtonColors
  readonly btnDisabledText: Rgba
  readonly toggleOn: Rgba
  readonly toggleOff: Rgba
  readonly knob: Rgba
}

const WHITE: Rgba = [255, 255, 255, 255]

export const UI_THEME_TOWN: UiTheme = {
  id: 'town',
  outline: [52, 32, 18, 255],
  border: [138, 88, 50, 255],
  borderHi: [186, 128, 74, 255],
  fill: [238, 224, 192, 255],
  fillShade: [214, 194, 156, 255],
  header: [112, 70, 40, 255],
  headerHi: [150, 100, 60, 255],
  headerShade: [84, 50, 28, 255],
  trim: [232, 188, 68, 255],
  title: [255, 236, 176, 255],
  titleOutline: [52, 32, 18, 255],
  text: [64, 40, 22, 255],
  sub: [124, 92, 60, 255],
  textOutline: false,
  rowLine: [190, 160, 116, 255],
  rowFill: [244, 233, 206, 255],
  bullet: [186, 128, 74, 255],
  footer: [222, 204, 166, 255],
  tabOff: [196, 170, 128, 255],
  tabOffText: [104, 74, 46, 255],
  focus: [255, 224, 96, 255],
  backdrop: [16, 10, 6, 150],
  tagFill: [52, 32, 18, 220],
  tagText: [255, 236, 176, 255],
  btn: {
    primary: {
      fill: [70, 150, 64, 255],
      hi: [118, 196, 96, 255],
      shade: [44, 100, 40, 255],
      hover: [86, 170, 78, 255]
    },
    secondary: {
      fill: [150, 104, 62, 255],
      hi: [190, 140, 88, 255],
      shade: [100, 66, 36, 255],
      hover: [168, 120, 74, 255]
    },
    danger: {
      fill: [186, 62, 50, 255],
      hi: [230, 110, 90, 255],
      shade: [120, 34, 28, 255],
      hover: [206, 76, 62, 255]
    },
    gold: {
      fill: [218, 162, 48, 255],
      hi: [250, 208, 100, 255],
      shade: [150, 104, 24, 255],
      hover: [232, 180, 64, 255]
    }
  },
  btnDisabled: {
    fill: [170, 156, 132, 255],
    hi: [190, 178, 156, 255],
    shade: [130, 118, 98, 255],
    hover: [170, 156, 132, 255]
  },
  btnDisabledText: [236, 228, 212, 255],
  toggleOn: [70, 150, 64, 255],
  toggleOff: [176, 150, 112, 255],
  knob: [250, 242, 222, 255]
}

export const UI_THEME_DUNGEON: UiTheme = {
  id: 'dungeon',
  outline: [10, 14, 26, 255],
  border: [74, 94, 130, 255],
  borderHi: [116, 146, 192, 255],
  fill: [24, 32, 52, 255],
  fillShade: [18, 24, 40, 255],
  header: [36, 48, 76, 255],
  headerHi: [58, 74, 108, 255],
  headerShade: [26, 34, 56, 255],
  trim: [232, 188, 68, 255],
  title: [255, 216, 96, 255],
  titleOutline: [10, 14, 26, 255],
  text: [236, 240, 248, 255],
  sub: [164, 178, 204, 255],
  textOutline: true,
  rowLine: [44, 58, 88, 255],
  rowFill: [30, 40, 62, 255],
  bullet: [232, 188, 68, 255],
  footer: [18, 24, 40, 255],
  tabOff: [36, 48, 76, 255],
  tabOffText: [140, 156, 186, 255],
  focus: [255, 216, 96, 255],
  backdrop: [4, 8, 16, 160],
  tagFill: [10, 14, 26, 210],
  tagText: [255, 216, 96, 255],
  btn: {
    primary: {
      fill: [46, 110, 180, 255],
      hi: [96, 160, 226, 255],
      shade: [28, 70, 120, 255],
      hover: [58, 126, 198, 255]
    },
    secondary: {
      fill: [62, 76, 108, 255],
      hi: [96, 112, 150, 255],
      shade: [40, 50, 74, 255],
      hover: [74, 90, 126, 255]
    },
    danger: {
      fill: [176, 52, 62, 255],
      hi: [226, 96, 100, 255],
      shade: [112, 30, 40, 255],
      hover: [196, 66, 74, 255]
    },
    gold: {
      fill: [196, 144, 40, 255],
      hi: [240, 198, 90, 255],
      shade: [128, 88, 20, 255],
      hover: [214, 162, 56, 255]
    }
  },
  btnDisabled: {
    fill: [44, 52, 70, 255],
    hi: [58, 66, 86, 255],
    shade: [30, 36, 50, 255],
    hover: [44, 52, 70, 255]
  },
  btnDisabledText: [120, 130, 150, 255],
  toggleOn: [46, 150, 110, 255],
  toggleOff: [44, 56, 84, 255],
  knob: [226, 234, 246, 255]
}

/**
 * 统一字号阶梯（PC 与移动端相同，不做设备特殊处理）。
 * 最小 14 号；界面代码只使用这里的档位。
 */
export const PX_FONT = {
  /** 角标 / 小标签 / 物品格等级与数量 */
  BADGE: 14,
  /** 次要说明 / 底部提示 / 资源数字 */
  CAPTION: 15,
  /** 正文 / 页签 / 按钮 */
  BODY: 16,
  /** 卡片标题 / 主按钮 / 数值 */
  SUB: 18,
  /** 区块大标题 / 属性大数字 */
  HEAD: 20,
  /** 面板标题 */
  TITLE: 22,
  /** 熔炉等级等超大数字 */
  HERO: 28
} as const

/** 状态色：只用于表达含义（已装备 / 未达成 / 已锁 / 信息） */
export const STATUS_COLOR = {
  success: [70, 170, 70, 255] as Rgba,
  warn: [226, 160, 40, 255] as Rgba,
  danger: [200, 60, 52, 255] as Rgba,
  info: [72, 170, 236, 255] as Rgba
} as const
export type StatusTone = keyof typeof STATUS_COLOR

/** 物品格边框品质色 */
export const RARITY_COLOR = {
  none: [190, 160, 116, 255] as Rgba,
  starter: [176, 150, 110, 255] as Rgba,
  fine: [80, 170, 80, 255] as Rgba,
  rare: [70, 140, 220, 255] as Rgba,
  epic: [160, 90, 220, 255] as Rgba,
  legend: [230, 170, 50, 255] as Rgba
} as const
export type RarityKey = keyof typeof RARITY_COLOR

/** +10 ~ +15 档位边框：蓝 蓝 紫 紫 金 金 */
export const TIER_RARITY: readonly RarityKey[] = [
  'rare',
  'rare',
  'epic',
  'epic',
  'legend',
  'legend'
]

export const PX_WHITE: Rgba = WHITE
export const PX_CLEAR: Rgba = [0, 0, 0, 0]
/** 浅底上的白字描边 */
export const PX_TEXT_SHADOW: Rgba = [0, 0, 0, 220]

/** +10 ~ +15 档位对应的边框品质（低于 +10 按 +10 处理） */
export function tierRarity(tier: number): RarityKey {
  const idx = Math.max(0, Math.min(TIER_RARITY.length - 1, tier - 10))
  return TIER_RARITY[idx]
}

/** 武器稀有度 → 物品格边框品质 */
export function weaponRarityKey(rarity: string): RarityKey {
  if (rarity === 'legend' || rarity === 'mythic') return 'legend'
  if (rarity === 'epic') return 'epic'
  if (rarity === 'rare') return 'rare'
  return 'starter'
}

/** 附魔卷轴等级 → 品质（数字越小越稀有：7 级金 / 8 级紫 / 9 级蓝 / A 级绿） */
export function enchantRankRarity(rank: string): RarityKey {
  if (rank.indexOf('7') !== -1) return 'legend'
  if (rank.indexOf('8') !== -1) return 'epic'
  if (rank.indexOf('9') !== -1) return 'rare'
  return 'fine'
}

/** 当前地图对应的界面主题：城镇用 A，其余地图用 B */
export function resolveUiTheme(world: MapleWorld): UiTheme {
  return world.currentMap.kind === 'town' ? UI_THEME_TOWN : UI_THEME_DUNGEON
}

/** 正文描边色（主题不需要描边时返回 undefined） */
export function themeTextOutline(theme: UiTheme): Rgba | undefined {
  return theme.textOutline ? theme.outline : undefined
}
