/**
 * 冒险岛风 2D RPG - 模块化场景渲染器
 * 职责：根据 MapData 渲染 6 段天空、太阳光晕、3 层视差远景、装饰物 Props、切片平台与环境光点。
 * 仅在切换地图时重排矩形池，每帧仅更新视差层坐标，运行时零额外分配。
 */

import { getChatDockRect, getSafeInsets, SAFE_AREA_CONFIG } from './config'
import type { MapData, MapTheme, PlatformDef, PortalDef, Rgba } from './maps/types'
import { collectSceneAnimAnchors, renderSceneAmbient, type AnimAnchor } from './scene_ambient'
import { drawPropRects } from './scene_props/index'
import {
  pushRect,
  type RectCursor,
  type RectHandle,
  type RectSpec,
  type RotatedRectHandle
} from './scene_rects'
import { isBossPortal } from './world/utils'

export { getChatDockRect }
export type { RectHandle, RotatedRectHandle } from './scene_rects'

export interface LayerHandle {
  readonly name: string
  SetAnchoredPosition(this: LayerHandle, x: number, y: number): void
  SetSizeDelta(this: LayerHandle, w: number, h: number): void
}

export interface SceneRendererHost {
  createLayer(this: void, name: string): LayerHandle | undefined
  createWorldRect(this: void, name: string): RectHandle | undefined
  createWorldRotatedRect(this: void, name: string): RotatedRectHandle | undefined
  createLayerRect(this: void, layer: LayerHandle, name: string): RectHandle | undefined
}

const POOL_SIZE = {
  SKY: 30,
  CLOUD: 38,
  FAR: 96,
  MID: 84,
  WORLD_BG: 340,
  WORLD_ANIM: 68,
  BG_HAZE: 4,
  // 实测峰值：无尽层「凛冬冰封」冰面 171 + 返回门 23 + 双岔路锁定门 52 = 246，叠加底角镂空切分约 +15
  WORLD_FG: 280
} as const

function blendRgba(a: Rgba, b: Rgba, ratio: number, alphaOverride?: number): Rgba {
  const t = Math.max(0, Math.min(1, ratio))
  const inv = 1 - t
  return [
    Math.round(a[0] * inv + b[0] * t),
    Math.round(a[1] * inv + b[1] * t),
    Math.round(a[2] * inv + b[2] * t),
    alphaOverride !== undefined ? alphaOverride : Math.round(a[3] * inv + b[3] * t)
  ]
}

function snapPx(v: number, scale: number): number {
  if (scale <= 0) return Math.round(v)
  return Math.round(v * scale) / scale
}

/** 超视口全屏铺满外扩出血边距（引用统一 SafeArea 配置） */
const OVERSCAN = SAFE_AREA_CONFIG.SCENE_OVERSCAN

const C_DOCK_OUTER: Rgba = [14, 20, 34, 240]
const C_DOCK_GOLD: Rgba = [196, 156, 56, 215]
const C_DOCK_CYAN: Rgba = [96, 188, 232, 205]

function pushHoleSafeRect(
  cursor: RectCursor,
  x: number,
  y: number,
  w: number,
  h: number,
  rgba: Rgba,
  hx0: number,
  hy0: number,
  hx1: number,
  hy1: number
): void {
  if (w <= 0 || h <= 0) return
  if (hx1 <= hx0 || hy1 <= hy0) {
    pushRect(cursor, x, y, w, h, rgba)
    return
  }
  const x2 = x + w
  const y2 = y + h
  if (x2 <= hx0 || x >= hx1 || y2 <= hy0 || y >= hy1) {
    pushRect(cursor, x, y, w, h, rgba)
    return
  }
  if (y < hy0) {
    pushRect(cursor, x, y, w, hy0 - y, rgba)
  }
  if (y2 > hy1) {
    pushRect(cursor, x, hy1, w, y2 - hy1, rgba)
  }
  const midY0 = Math.max(y, hy0)
  const midY1 = Math.min(y2, hy1)
  const midH = midY1 - midY0
  if (midH > 0) {
    if (x < hx0) {
      pushRect(cursor, x, midY0, hx0 - x, midH, rgba)
    }
    if (x2 > hx1) {
      pushRect(cursor, hx1, midY0, x2 - hx1, midH, rgba)
    }
  }
}

function renderCarvedSpecs(
  pool: RectHandle[],
  startIdx: number,
  specs: readonly RectSpec[],
  hx0: number,
  hy0: number,
  hx1: number,
  hy1: number
): void {
  const cursor: RectCursor = { pool, index: startIdx }
  for (let i = 0; i < specs.length; i++) {
    const s = specs[i]
    pushHoleSafeRect(cursor, s.x, s.y, s.w, s.h, s.rgba, hx0, hy0, hx1, hy1)
  }
  hideUnused(cursor)
}

function hideUnused(cursor: RectCursor): void {
  for (let i = cursor.index; i < cursor.pool.length; i++) {
    cursor.pool[i].SetActive(false)
  }
}

const C_PORTAL_STONE_DARK: Rgba = [48, 62, 92, 255]
const C_PORTAL_STONE_MID: Rgba = [74, 94, 130, 255]
const C_PORTAL_STONE_HI: Rgba = [116, 146, 192, 255]
const C_PORTAL_GOLD: Rgba = [232, 188, 68, 255]
const C_PORTAL_HALO: Rgba = [46, 132, 255, 58]
const C_PORTAL_OUTER: Rgba = [56, 142, 255, 118]
const C_PORTAL_MID: Rgba = [112, 206, 255, 182]
const C_PORTAL_INNER: Rgba = [186, 242, 255, 224]
const C_PORTAL_CORE: Rgba = [242, 252, 255, 246]
const C_PORTAL_RUNE: Rgba = [72, 226, 252, 255]
const C_BOSS_PORTAL_DARK: Rgba = [48, 36, 58, 255]
const C_BOSS_PORTAL_MID: Rgba = [76, 56, 88, 255]
const C_BOSS_PORTAL_HI: Rgba = [116, 86, 128, 255]
const C_BOSS_PORTAL_HALO: Rgba = [216, 48, 72, 62]
const C_BOSS_PORTAL_OUTER: Rgba = [172, 42, 92, 128]
const C_BOSS_PORTAL_MID_SWIRL: Rgba = [238, 92, 62, 184]
const C_BOSS_PORTAL_INNER: Rgba = [255, 180, 88, 226]
const C_BOSS_PORTAL_CORE: Rgba = [255, 242, 204, 246]
const C_BOSS_PORTAL_RUNE: Rgba = [255, 114, 68, 255]
const C_ENDLESS_PORTAL_DARK: Rgba = [40, 26, 68, 255]
const C_ENDLESS_PORTAL_MID: Rgba = [68, 42, 112, 255]
const C_ENDLESS_PORTAL_HI: Rgba = [118, 76, 182, 255]
const C_ENDLESS_PORTAL_HALO: Rgba = [139, 92, 246, 70]
const C_ENDLESS_PORTAL_OUTER: Rgba = [124, 58, 237, 134]
const C_ENDLESS_PORTAL_MID_SWIRL: Rgba = [168, 85, 247, 188]
const C_ENDLESS_PORTAL_INNER: Rgba = [216, 180, 254, 228]
const C_ENDLESS_PORTAL_CORE: Rgba = [250, 245, 255, 246]
const C_ENDLESS_PORTAL_RUNE: Rgba = [192, 132, 252, 255]
const C_LOCK_STONE_DARK: Rgba = [42, 46, 56, 255]
const C_LOCK_STONE_MID: Rgba = [66, 72, 86, 255]
const C_LOCK_STONE_HI: Rgba = [96, 104, 122, 255]
const C_LOCK_HALO: Rgba = [71, 85, 105, 42]
const C_LOCK_VOID: Rgba = [22, 24, 34, 210]
const C_LOCK_CHAIN_DARK: Rgba = [51, 65, 85, 255]
const C_LOCK_CHAIN_HI: Rgba = [148, 163, 184, 255]
const C_LOCK_PADLOCK: Rgba = [251, 191, 36, 255]
const C_LOCK_KEYHOLE: Rgba = [30, 41, 59, 255]
const C_FROST_SNOW: Rgba = [216, 240, 255, 255]
const C_ICE_MID: Rgba = [56, 189, 248, 235]
const C_ICE_CORE: Rgba = [207, 250, 254, 255]
const C_ICE_GLAZE: Rgba = [165, 243, 252, 118]
const C_CRIMSON_HALO: Rgba = [239, 68, 68, 72]
const C_CRIMSON_OUTER: Rgba = [220, 38, 38, 138]
const C_CRIMSON_MID: Rgba = [248, 113, 113, 188]
const C_CRIMSON_INNER: Rgba = [254, 202, 202, 228]
const C_CRIMSON_CORE: Rgba = [255, 241, 242, 246]
const C_CRIMSON_RUNE: Rgba = [252, 165, 165, 255]
const C_EMERALD_HALO: Rgba = [16, 185, 129, 70]
const C_EMERALD_OUTER: Rgba = [5, 150, 105, 134]
const C_EMERALD_MID: Rgba = [52, 211, 153, 188]
const C_EMERALD_INNER: Rgba = [167, 243, 208, 228]
const C_EMERALD_CORE: Rgba = [236, 253, 245, 246]
const C_EMERALD_RUNE: Rgba = [110, 231, 183, 255]
const C_CYAN_HALO: Rgba = [56, 189, 248, 72]
const C_CYAN_OUTER: Rgba = [14, 165, 233, 136]
const C_CYAN_MID: Rgba = [56, 189, 248, 190]
const C_CYAN_INNER: Rgba = [186, 230, 253, 230]
const C_CYAN_CORE: Rgba = [240, 249, 255, 246]
const C_CYAN_RUNE: Rgba = [125, 211, 252, 255]
const C_GOLD_HALO: Rgba = [250, 204, 21, 74]
const C_GOLD_OUTER: Rgba = [217, 119, 6, 138]
const C_GOLD_MID: Rgba = [251, 191, 36, 192]
const C_GOLD_INNER: Rgba = [254, 240, 138, 230]
const C_GOLD_CORE: Rgba = [255, 251, 235, 248]
const C_GOLD_RUNE: Rgba = [253, 224, 71, 255]

/** 读取传送门锁定位掩码的第 `idx` 位 */
export function isPortalMaskBitSet(mask: number, idx: number): boolean {
  let w = 1
  for (let i = 0; i < idx; i++) w *= 2
  const q = Math.floor(mask / w)
  return q - Math.floor(q / 2) * 2 === 1
}

/** 生成传送门锁定位掩码（第 i 位为 1 表示 portals[i] 未解锁） */
export function buildPortalLockMask(
  portals: readonly PortalDef[],
  isLocked: (this: void, pt: PortalDef) => boolean
): number {
  let mask = 0
  let w = 1
  for (let i = 0; i < portals.length; i++) {
    if (isLocked(portals[i])) mask += w
    w *= 2
  }
  return mask
}

function drawPortalRects(cursor: RectCursor, pt: PortalDef, locked = false): void {
  const isBoss = isBossPortal(pt)
  const isEndless = pt.style === 'endless' || pt.toMap === 'endless_abyss'
  const tint = pt.portalTint
  const cDark = locked
    ? C_LOCK_STONE_DARK
    : isEndless
      ? C_ENDLESS_PORTAL_DARK
      : isBoss
        ? C_BOSS_PORTAL_DARK
        : C_PORTAL_STONE_DARK
  const cMid = locked
    ? C_LOCK_STONE_MID
    : isEndless
      ? C_ENDLESS_PORTAL_MID
      : isBoss
        ? C_BOSS_PORTAL_MID
        : C_PORTAL_STONE_MID
  const cHi = locked
    ? C_LOCK_STONE_HI
    : isEndless
      ? C_ENDLESS_PORTAL_HI
      : isBoss
        ? C_BOSS_PORTAL_HI
        : C_PORTAL_STONE_HI
  const cHalo = locked
    ? C_LOCK_HALO
    : tint === 'crimson'
      ? C_CRIMSON_HALO
      : tint === 'shrine'
        ? C_EMERALD_HALO
        : tint === 'cyan'
          ? C_CYAN_HALO
          : tint === 'gold'
            ? C_GOLD_HALO
            : isEndless
              ? C_ENDLESS_PORTAL_HALO
              : isBoss
                ? C_BOSS_PORTAL_HALO
                : C_PORTAL_HALO
  const cOuter = locked
    ? C_LOCK_VOID
    : tint === 'crimson'
      ? C_CRIMSON_OUTER
      : tint === 'shrine'
        ? C_EMERALD_OUTER
        : tint === 'cyan'
          ? C_CYAN_OUTER
          : tint === 'gold'
            ? C_GOLD_OUTER
            : isEndless
              ? C_ENDLESS_PORTAL_OUTER
              : isBoss
                ? C_BOSS_PORTAL_OUTER
                : C_PORTAL_OUTER
  const cSwirl = locked
    ? C_LOCK_VOID
    : tint === 'crimson'
      ? C_CRIMSON_MID
      : tint === 'shrine'
        ? C_EMERALD_MID
        : tint === 'cyan'
          ? C_CYAN_MID
          : tint === 'gold'
            ? C_GOLD_MID
            : isEndless
              ? C_ENDLESS_PORTAL_MID_SWIRL
              : isBoss
                ? C_BOSS_PORTAL_MID_SWIRL
                : C_PORTAL_MID
  const cInner = locked
    ? C_LOCK_STONE_DARK
    : tint === 'crimson'
      ? C_CRIMSON_INNER
      : tint === 'shrine'
        ? C_EMERALD_INNER
        : tint === 'cyan'
          ? C_CYAN_INNER
          : tint === 'gold'
            ? C_GOLD_INNER
            : isEndless
              ? C_ENDLESS_PORTAL_INNER
              : isBoss
                ? C_BOSS_PORTAL_INNER
                : C_PORTAL_INNER
  const cCore = locked
    ? C_LOCK_STONE_MID
    : tint === 'crimson'
      ? C_CRIMSON_CORE
      : tint === 'shrine'
        ? C_EMERALD_CORE
        : tint === 'cyan'
          ? C_CYAN_CORE
          : tint === 'gold'
            ? C_GOLD_CORE
            : isEndless
              ? C_ENDLESS_PORTAL_CORE
              : isBoss
                ? C_BOSS_PORTAL_CORE
                : C_PORTAL_CORE
  const cRune = locked
    ? C_LOCK_CHAIN_HI
    : tint === 'crimson'
      ? C_CRIMSON_RUNE
      : tint === 'shrine'
        ? C_EMERALD_RUNE
        : tint === 'cyan'
          ? C_CYAN_RUNE
          : tint === 'gold'
            ? C_GOLD_RUNE
            : isEndless
              ? C_ENDLESS_PORTAL_RUNE
              : isBoss
                ? C_BOSS_PORTAL_RUNE
                : C_PORTAL_RUNE
  const px = pt.x
  const gy = pt.groundY

  pushRect(cursor, px - 36, gy - 98, 72, 92, cHalo)
  pushRect(cursor, px - 42, gy - 6, 84, 6, cDark)
  pushRect(cursor, px - 35, gy - 12, 70, 6, cMid)
  pushRect(cursor, px - 20, gy - 13, 40, 3, cRune)
  pushRect(cursor, px - 20, gy - 80, 40, 67, cOuter)
  if (!locked) {
    pushRect(cursor, px - 14, gy - 74, 28, 60, cSwirl)
    pushRect(cursor, px - 8, gy - 66, 16, 51, cInner)
    pushRect(cursor, px - 3, gy - 58, 6, 40, cCore)
    pushRect(cursor, px - 12, gy - 48, 4, 10, cCore)
    pushRect(cursor, px + 8, gy - 60, 4, 12, cCore)
  } else {
    // 封印结界：暗影涡流 + 交叉铁链 + 中央锁徽
    pushRect(cursor, px - 16, gy - 75, 32, 62, cSwirl)
    pushRect(cursor, px - 22, gy - 62, 44, 5, C_LOCK_CHAIN_DARK)
    pushRect(cursor, px - 20, gy - 61, 40, 2, C_LOCK_CHAIN_HI)
    pushRect(cursor, px - 22, gy - 32, 44, 5, C_LOCK_CHAIN_DARK)
    pushRect(cursor, px - 20, gy - 31, 40, 2, C_LOCK_CHAIN_HI)
    pushRect(cursor, px - 5, gy - 57, 10, 8, C_LOCK_CHAIN_HI)
    pushRect(cursor, px - 9, gy - 50, 18, 15, C_LOCK_PADLOCK)
    pushRect(cursor, px - 2, gy - 45, 4, 7, C_LOCK_KEYHOLE)
  }
  pushRect(cursor, px - 32, gy - 80, 12, 68, cMid)
  pushRect(cursor, px - 30, gy - 78, 4, 64, cHi)
  pushRect(cursor, px - 27, gy - 64, 4, 10, cRune)
  pushRect(cursor, px - 27, gy - 38, 4, 10, cRune)
  pushRect(cursor, px + 20, gy - 80, 12, 68, cMid)
  pushRect(cursor, px + 22, gy - 78, 4, 64, cHi)
  pushRect(cursor, px + 23, gy - 64, 4, 10, cRune)
  pushRect(cursor, px + 23, gy - 38, 4, 10, cRune)
  pushRect(cursor, px - 38, gy - 92, 76, 12, cDark)
  pushRect(cursor, px - 34, gy - 92, 68, 3, cHi)
  pushRect(cursor, px - 24, gy - 99, 48, 7, locked ? cMid : C_PORTAL_GOLD)
  pushRect(cursor, px - 6, gy - 101, 12, 10, cRune)
  pushRect(cursor, px - 3, gy - 99, 5, 4, cCore)
}

function drawPlatformDecor(
  cursor: RectCursor,
  plat: PlatformDef,
  t: MapTheme,
  mapWidth: number,
  mapHeight: number,
  iceFloor = false
): void {
  if (!plat.oneWay) {
    // 主地面按物理边缘向两侧/底边做视觉延展，消除宽屏或刘海屏下的截断感
    const visualLeft = plat.x <= 2 ? plat.x - OVERSCAN.X : plat.x
    const visualRight =
      plat.x + plat.w >= mapWidth - 2 ? plat.x + plat.w + OVERSCAN.X : plat.x + plat.w
    const visualW = visualRight - visualLeft
    const visualH = Math.max(plat.h, mapHeight - plat.y) + OVERSCAN.BOTTOM

    const softDark = blendRgba(t.groundBody, t.groundDark, 0.55)
    const softLight = blendRgba(t.groundBody, t.groundLight, 0.55)
    const softTuftTop = blendRgba(t.groundBody, t.groundTop, 0.55)
    const softTuftShadow = blendRgba(t.groundBody, t.groundTopShadow, 0.55)

    pushRect(cursor, visualLeft, plat.y, visualW, visualH, t.groundBody)
    for (let bx = visualLeft + 40; bx < visualRight - 60; bx += 240) {
      pushRect(cursor, bx, plat.y + 28, 42, 12, softDark)
      pushRect(cursor, bx, plat.y + 28, 42, 3, softLight)
      pushRect(cursor, bx + 84, plat.y + 48, 32, 12, softDark)
    }
    pushRect(cursor, visualLeft, plat.y, visualW, 18, t.groundTop)
    pushRect(cursor, visualLeft, plat.y, visualW, 5, t.groundTopHi)
    pushRect(cursor, visualLeft, plat.y + 18, visualW, 5, t.groundTopShadow)
    if (iceFloor) {
      pushRect(cursor, visualLeft, plat.y - 3, visualW, 10, C_ICE_GLAZE)
      pushRect(cursor, visualLeft, plat.y - 3, visualW, 3, C_FROST_SNOW)
      for (let ix = visualLeft + 24; ix < visualRight - 36; ix += 110) {
        pushRect(cursor, ix, plat.y - 1, 34, 4, C_ICE_CORE)
        pushRect(cursor, ix + 48, plat.y + 2, 18, 5, C_ICE_MID)
      }
    }
    for (let gx = visualLeft + 24; gx < visualRight - 24; gx += 128) {
      pushRect(cursor, gx, plat.y + 18, 9, 9, softTuftTop)
      pushRect(cursor, gx + 32, plat.y + 18, 7, 6, softTuftShadow)
    }
    return
  }

  pushRect(cursor, plat.x, plat.y, plat.w, plat.h, t.platBody)
  pushRect(cursor, plat.x, plat.y, plat.w, 8, t.platTop)
  pushRect(cursor, plat.x, plat.y, plat.w, 3, t.platHi)
  pushRect(cursor, plat.x, plat.y + plat.h - 4, plat.w, 4, t.platDark)
  for (let sx = 72; sx < plat.w - 24; sx += 96) {
    pushRect(cursor, plat.x + sx, plat.y + 8, 3, plat.h - 12, t.platDark)
  }
  pushRect(cursor, plat.x + 10, plat.y + 10, 8, 6, t.platDark)
  pushRect(cursor, plat.x + plat.w - 18, plat.y + 10, 8, 6, t.platDark)

  if (plat.vines === true) {
    for (let vx = 52; vx < plat.w - 40; vx += 140) {
      pushRect(cursor, plat.x + vx, plat.y + plat.h, 5, 22, t.groundTopShadow)
      pushRect(cursor, plat.x + vx + 4, plat.y + plat.h + 12, 5, 16, t.groundTop)
    }
  }
  if (plat.icicles === true) {
    pushRect(cursor, plat.x + 8, plat.y - 2, plat.w - 16, 4, C_FROST_SNOW)
    for (let ix = 38; ix < plat.w - 30; ix += 96) {
      pushRect(cursor, plat.x + ix - 4, plat.y + plat.h, 8, 12, C_ICE_MID)
      pushRect(cursor, plat.x + ix - 2, plat.y + plat.h + 10, 4, 10, C_ICE_CORE)
    }
  }
}

export interface SceneRenderer {
  initRootLayers(this: void, host: SceneRendererHost): void
  initPools(this: void, host: SceneRendererHost): void
  renderScene(
    this: void,
    map: MapData,
    camX: number,
    camY: number,
    worldOffsetX: number,
    viewW?: number,
    viewH?: number,
    isMobile?: boolean,
    showChatNotice?: boolean,
    victoryPortalUnlocked?: boolean,
    /** 城镇传送门锁定位掩码（第 i 位为 1 表示 portals[i] 未解锁） */
    lockedPortalMask?: number,
    /** 世界累计运行时间（秒），用于驱动天空漂云、太阳光晕及城镇循环背景动画 */
    worldTime?: number,
    /** 是否开启防晕眩模式（减弱视差与漂云速度） */
    reduceMotion?: boolean,
    /** 当前 UI 画布缩放系数（用于视差层物理像素对齐） */
    canvasScale?: number
  ): void
}

export function createSceneRenderer(): SceneRenderer {
  let skyLayer: LayerHandle | undefined
  let cloudLayer: LayerHandle | undefined
  let farLayer: LayerHandle | undefined
  let midLayer: LayerHandle | undefined

  const skyPool: RectHandle[] = []
  const cloudPool: RectHandle[] = []
  const farPool: RectHandle[] = []
  const midPool: RectHandle[] = []
  const worldBgPool: RectHandle[] = []
  const worldAnimPool: RotatedRectHandle[] = []
  const bgHazePool: RectHandle[] = []
  const worldFgPool: RectHandle[] = []

  let farDynamicSpecs: RectSpec[] = []
  let midDynamicSpecs: RectSpec[] = []
  let worldBgDynamicSpecs: RectSpec[] = []
  let bgHazeDynamicSpecs: RectSpec[] = []
  let worldFgDynamicSpecs: RectSpec[] = []
  let farDynamicStart = 0
  let midDynamicStart = 0
  let worldBgDynamicStart = 0
  let bgHazeDynamicStart = 0
  let worldFgDynamicStart = 0

  let animAnchors: AnimAnchor[] = []
  let prevWorldAnimUsed = 0

  let sunHalo2Rect: RectHandle | undefined
  let sunHalo1Rect: RectHandle | undefined
  let sunBaseX = 0
  let sunBaseY = 0
  let sunHalo2Rgba: Rgba | undefined
  let sunHalo1Rgba: Rgba | undefined
  const sunHalo2Scratch: [number, number, number, number] = [0, 0, 0, 0]
  const sunHalo1Scratch: [number, number, number, number] = [0, 0, 0, 0]

  let builtMapId = ''
  let builtEndlessSceneSig = ''
  let builtViewW = 0
  let builtViewH = 0
  let builtIsMobile = false
  let builtShowChatNotice = false
  let builtVictoryPortal = false
  let builtLockedPortalMask = 0
  let builtMapTheme: MapTheme | undefined = undefined
  let lastDynamicEffectiveCamX = -99999
  let lastDynamicCamY = -99999
  let lastDynamicReduceMotion = false

  function initRootLayers(host: SceneRendererHost): void {
    skyLayer = host.createLayer('BgSkyLayer')
    cloudLayer = host.createLayer('BgCloudLayer')
    farLayer = host.createLayer('BgFarLayer')
    midLayer = host.createLayer('BgMidLayer')
  }

  function fillPool(
    host: SceneRendererHost,
    layer: LayerHandle | undefined,
    pool: RectHandle[],
    prefix: string,
    count: number
  ): void {
    if (!layer) return
    for (let i = 1; i <= count; i++) {
      const rect = host.createLayerRect(layer, `${prefix}_${i}`)
      if (rect) {
        rect.SetActive(false)
        pool.push(rect)
      }
    }
  }

  function initPools(host: SceneRendererHost): void {
    fillPool(host, skyLayer, skyPool, 'SkyRect', POOL_SIZE.SKY)
    fillPool(host, cloudLayer, cloudPool, 'CloudRect', POOL_SIZE.CLOUD)
    fillPool(host, farLayer, farPool, 'FarRect', POOL_SIZE.FAR)
    fillPool(host, midLayer, midPool, 'MidRect', POOL_SIZE.MID)

    // 按背景装饰 -> 旋转动画覆盖层 -> 前景平台/传送门的兄弟顺序实例化，保证遮挡层次正确
    for (let i = 1; i <= POOL_SIZE.WORLD_BG; i++) {
      const rect = host.createWorldRect(`DecorBgRect_${i}`)
      if (rect) {
        rect.SetActive(false)
        worldBgPool.push(rect)
      }
    }
    for (let i = 1; i <= POOL_SIZE.WORLD_ANIM; i++) {
      const rect = host.createWorldRotatedRect(`DecorAnimRect_${i}`)
      if (rect) {
        rect.SetActive(false)
        worldAnimPool.push(rect)
      }
    }
    for (let i = 1; i <= POOL_SIZE.BG_HAZE; i++) {
      const rect = host.createWorldRect(`DecorBgHaze_${i}`)
      if (rect) {
        rect.SetActive(false)
        bgHazePool.push(rect)
      }
    }
    for (let i = 1; i <= POOL_SIZE.WORLD_FG; i++) {
      const rect = host.createWorldRect(`DecorFgRect_${i}`)
      if (rect) {
        rect.SetActive(false)
        worldFgPool.push(rect)
      }
    }
  }

  function rebuildMapScene(
    map: MapData,
    viewW: number,
    viewH: number,
    isMobile: boolean,
    showChatNotice: boolean,
    victoryPortalUnlocked: boolean,
    lockedPortalMask: number
  ): void {
    const t = map.theme
    const worldOffsetY = Math.max(0, viewH - map.height)

    farDynamicSpecs = []
    midDynamicSpecs = []
    worldBgDynamicSpecs = []
    bgHazeDynamicSpecs = []
    worldFgDynamicSpecs = []
    lastDynamicEffectiveCamX = -99999
    lastDynamicCamY = -99999

    if (skyLayer) skyLayer.SetSizeDelta(viewW, viewH)
    if (cloudLayer) cloudLayer.SetSizeDelta(viewW, viewH)
    if (farLayer) farLayer.SetSizeDelta(viewW, viewH)
    if (midLayer) midLayer.SetSizeDelta(viewW, viewH)

    // 1. 固定天空层（6 段全出血自适应渐变 + 太阳双层光晕 + 地面薄雾 + 可选底角通讯槽镂空）
    // 所有跨越 [0..cutoutW, cutoutY..holeBottom] 的色块均按镂空框切分，但保留 x < 0 左侧 SafeArea 外扩铺满
    const { cutoutW, cutoutH, cutoutY } = getSafeInsets(
      viewW,
      viewH,
      isMobile,
      showChatNotice
    ).chatDock
    const holeBottom = viewH + OVERSCAN.BOTTOM
    const dynamicCutY = showChatNotice ? cutoutY - worldOffsetY - 18 : viewH + OVERSCAN.BOTTOM

    const skyLeft = -OVERSCAN.X
    const skyWidth = viewW + OVERSCAN.X * 2
    const skyCursor: RectCursor = { pool: skyPool, index: 0 }
    const bandH = 720 / 6
    pushHoleSafeRect(
      skyCursor,
      skyLeft,
      -OVERSCAN.TOP,
      skyWidth,
      OVERSCAN.TOP + worldOffsetY + bandH + 2,
      t.sky[0],
      0,
      cutoutY,
      cutoutW,
      holeBottom
    )
    for (let i = 1; i < 6; i++) {
      pushHoleSafeRect(
        skyCursor,
        skyLeft,
        worldOffsetY + i * bandH,
        skyWidth,
        bandH + 2,
        t.sky[i],
        0,
        cutoutY,
        cutoutW,
        holeBottom
      )
    }
    const sunX = Math.max(860, viewW - 256)
    const sunHalo2Idx = skyCursor.index
    pushRect(skyCursor, sunX, worldOffsetY + 44, 144, 144, t.sunHalo2)
    sunHalo2Rect = sunHalo2Idx < skyPool.length ? skyPool[sunHalo2Idx] : undefined
    const sunHalo1Idx = skyCursor.index
    pushRect(skyCursor, sunX + 18, worldOffsetY + 62, 108, 108, t.sunHalo1)
    sunHalo1Rect = sunHalo1Idx < skyPool.length ? skyPool[sunHalo1Idx] : undefined
    sunBaseX = sunX
    sunBaseY = worldOffsetY + 44
    sunHalo2Rgba = t.sunHalo2
    sunHalo1Rgba = t.sunHalo1
    pushRect(skyCursor, sunX + 36, worldOffsetY + 80, 72, 72, t.sunCore)
    pushHoleSafeRect(
      skyCursor,
      skyLeft,
      worldOffsetY + 520,
      skyWidth,
      110,
      t.mist,
      0,
      cutoutY,
      cutoutW,
      holeBottom
    )

    const skyGroundY = worldOffsetY + 618
    pushHoleSafeRect(
      skyCursor,
      skyLeft,
      skyGroundY,
      skyWidth,
      Math.max(80, holeBottom - skyGroundY),
      t.groundDark,
      0,
      cutoutY,
      cutoutW,
      holeBottom
    )
    // 嵌入式深色金属+亮色描边框架（仅显示消息通知时绘制；关闭时全背景铺满盖住左下角）
    if (showChatNotice && cutoutW > 0 && cutoutH > 0) {
      const dockAccent = isMobile ? C_DOCK_CYAN : C_DOCK_GOLD
      pushRect(skyCursor, 0, cutoutY - 4, cutoutW + 4, 4, C_DOCK_OUTER)
      pushRect(skyCursor, 0, cutoutY - 2, cutoutW + 2, 2, dockAccent)
      pushRect(skyCursor, cutoutW, cutoutY - 4, 4, cutoutH + OVERSCAN.BOTTOM + 4, C_DOCK_OUTER)
      pushRect(skyCursor, cutoutW + 1, cutoutY - 2, 2, cutoutH + OVERSCAN.BOTTOM + 2, dockAccent)
    }
    hideUnused(skyCursor)

    // 2. 云朵视差层 (0.14x)，12 朵云（36 个矩形）覆盖 700px 无缝循环周期
    const cloudCursor: RectCursor = { pool: cloudPool, index: 0 }
    for (let i = 0; i < 12; i++) {
      const cx = (i - 2) * 350 + 60
      const cy = 88 + (i % 2) * 58
      pushRect(cloudCursor, cx, cy + 16, 136, 14, t.cloudShadow)
      pushRect(cloudCursor, cx + 8, cy + 6, 120, 16, t.cloud)
      pushRect(cloudCursor, cx + 26, cy - 10, 72, 20, t.cloud)
    }
    hideUnused(cloudCursor)

    // 3. 阶梯远山视差层 (0.25x)，跨地图两侧外扩并在滚屏经过底角镂空时局部避让
    const makeDynamicCursor = (pool: RectHandle[], specList: RectSpec[]): RectCursor =>
      showChatNotice ? { pool, index: 0, specList, dynamicCutY } : { pool, index: 0 }

    const farSpan = Math.max(map.width, viewW) + OVERSCAN.X * 2
    const farCount = Math.min(14, Math.ceil((farSpan + 640) / 320))
    const softFarHillHi = blendRgba(t.farHill, t.farHillHi, 0.5)
    const farCursor = makeDynamicCursor(farPool, farDynamicSpecs)
    for (let i = 0; i < farCount; i++) {
      const hx = -640 + i * 320
      const hh = 210 + (i % 3) * 55
      pushRect(farCursor, hx, 620 - hh, 340, hh + OVERSCAN.BOTTOM, t.farHill)
      pushRect(farCursor, hx + 34, 620 - hh - 38, 220, 42, t.farHill)
      pushRect(farCursor, hx + 74, 620 - hh - 62, 110, 28, t.farHill)
      pushRect(farCursor, hx + 74, 620 - hh - 62, 18, 28, softFarHillHi)
      pushRect(farCursor, hx + 34, 620 - hh - 38, 18, 42, softFarHillHi)
    }
    farDynamicStart = farCursor.index
    if (!showChatNotice) hideUnused(farCursor)

    // 4. 中景树林剪影视差层
    const midCount = Math.min(18, Math.ceil((farSpan + 420) / 210))
    const softMidHillHi = blendRgba(t.midHill, t.midHillHi, 0.5)
    const midCursor = makeDynamicCursor(midPool, midDynamicSpecs)
    for (let i = 0; i < midCount; i++) {
      const mx = -420 + i * 210
      const mh = 110 + (i % 3) * 32
      pushRect(midCursor, mx, 620 - mh, 220, mh + OVERSCAN.BOTTOM, t.midHill)
      pushRect(midCursor, mx + 24, 620 - mh - 24, 120, 26, t.midHill)
      pushRect(midCursor, mx + 24, 620 - mh - 24, 18, 26, softMidHillHi)
    }
    midDynamicStart = midCursor.index
    if (!showChatNotice) hideUnused(midCursor)

    // 5a. 世界层背景建筑/装饰 Props
    const worldBgCursor = makeDynamicCursor(worldBgPool, worldBgDynamicSpecs)
    for (const prop of map.props) {
      drawPropRects(worldBgCursor, prop)
    }
    worldBgDynamicStart = worldBgCursor.index
    if (!showChatNotice) hideUnused(worldBgCursor)

    // 5a-2. 空气透视柔雾隔断层（柔和降噪背景与远景对比，突出前景地面/角色/NPC/技能）
    const hazeCursor = makeDynamicCursor(bgHazePool, bgHazeDynamicSpecs)
    const hazeColor = blendRgba(t.sky[4], t.mist, 0.35, map.isSafeZone ? 52 : 34)
    pushRect(
      hazeCursor,
      -OVERSCAN.X,
      -OVERSCAN.TOP,
      map.width + OVERSCAN.X * 2,
      map.height + OVERSCAN.TOP + OVERSCAN.BOTTOM,
      hazeColor
    )
    bgHazeDynamicStart = hazeCursor.index
    if (!showChatNotice) hideUnused(hazeCursor)

    // 5b. 世界层前景平台与传送门（遮挡动画层之后，位于角色/NPC 后方）
    const worldFgCursor = makeDynamicCursor(worldFgPool, worldFgDynamicSpecs)
    const iceFloorVisual = map.iceFloorVisual === true
    for (const plat of map.platforms) {
      drawPlatformDecor(worldFgCursor, plat, t, map.width, map.height, iceFloorVisual)
    }
    for (let i = 0; i < map.portals.length; i++) {
      const pt = map.portals[i]
      const ptLocked = isPortalMaskBitSet(lockedPortalMask, i)
      drawPortalRects(worldFgCursor, pt, ptLocked)
    }
    if (map.victoryPortals !== undefined && map.victoryPortals.length > 0) {
      for (let i = 0; i < map.victoryPortals.length; i++) {
        drawPortalRects(worldFgCursor, map.victoryPortals[i], !victoryPortalUnlocked)
      }
    } else if (map.victoryPortal !== undefined) {
      drawPortalRects(worldFgCursor, map.victoryPortal, !victoryPortalUnlocked)
    }
    worldFgDynamicStart = worldFgCursor.index
    if (worldFgCursor.index + worldFgDynamicSpecs.length > worldFgPool.length) {
      console.log(
        `[scene] WORLD_FG pool overflow: need ${worldFgCursor.index + worldFgDynamicSpecs.length} / ${worldFgPool.length} (${map.id})`
      )
    }
    if (!showChatNotice) hideUnused(worldFgCursor)

    animAnchors = collectSceneAnimAnchors(map.props)
  }

  function renderScene(
    map: MapData,
    camX: number,
    camY: number,
    worldOffsetX: number,
    viewW = 1280,
    viewH = 720,
    isMobile = false,
    showChatNotice = false,
    victoryPortalUnlocked = false,
    lockedPortalMask = 0,
    worldTime = 0,
    reduceMotion = false,
    canvasScale = 1
  ): void {
    let vpSig = ''
    if (map.victoryPortals !== undefined && map.victoryPortals.length > 0) {
      const parts: string[] = []
      for (let i = 0; i < map.victoryPortals.length; i++) {
        const vp = map.victoryPortals[i]
        parts.push(`${vp.id}:${Math.round(vp.x)}:${vp.portalTint ?? ''}`)
      }
      vpSig = parts.join(',')
    } else if (map.victoryPortal !== undefined) {
      vpSig = `${map.victoryPortal.id}:${Math.round(map.victoryPortal.x)}:${map.victoryPortal.portalTint ?? ''}`
    }
    const endlessSceneSig = `${map.iceFloorVisual === true ? 1 : 0}|${vpSig}`

    if (
      builtMapId !== map.id ||
      builtMapTheme !== map.theme ||
      builtEndlessSceneSig !== endlessSceneSig ||
      Math.abs(viewW - builtViewW) > 0.5 ||
      Math.abs(viewH - builtViewH) > 0.5 ||
      builtIsMobile !== isMobile ||
      builtShowChatNotice !== showChatNotice ||
      builtVictoryPortal !== victoryPortalUnlocked ||
      builtLockedPortalMask !== lockedPortalMask
    ) {
      builtMapId = map.id
      builtMapTheme = map.theme
      builtEndlessSceneSig = endlessSceneSig
      builtViewW = viewW
      builtViewH = viewH
      builtIsMobile = isMobile
      builtShowChatNotice = showChatNotice
      builtVictoryPortal = victoryPortalUnlocked
      builtLockedPortalMask = lockedPortalMask
      rebuildMapScene(
        map,
        viewW,
        viewH,
        isMobile,
        showChatNotice,
        victoryPortalUnlocked,
        lockedPortalMask
      )
    }

    const effectiveCamX = camX - worldOffsetX
    const worldOffsetY = Math.max(0, viewH - map.height)
    const cloudParallax = reduceMotion ? 0 : 0.06
    const farParallax = reduceMotion ? 0 : 0.12
    const midParallax = reduceMotion ? 0 : 0.22
    const cloudDrift = reduceMotion ? 0 : ((worldTime * 6) % 700) - 700
    const snappedWorldOffsetY = snapPx(-worldOffsetY, canvasScale)
    if (cloudLayer) {
      cloudLayer.SetAnchoredPosition(
        snapPx(-effectiveCamX * cloudParallax + cloudDrift, canvasScale),
        snappedWorldOffsetY
      )
    }
    if (farLayer) {
      farLayer.SetAnchoredPosition(
        snapPx(-effectiveCamX * farParallax, canvasScale),
        snappedWorldOffsetY
      )
    }
    if (midLayer) {
      midLayer.SetAnchoredPosition(
        snapPx(-effectiveCamX * midParallax, canvasScale),
        snappedWorldOffsetY
      )
    }

    // 太阳光晕呼吸（量化到整数像素与整数 alpha，避免无变化帧触发引擎调用）
    const sunWave = Math.sin(worldTime * 1.25)
    if (sunHalo2Rect !== undefined && sunHalo2Rgba !== undefined) {
      const d2 = Math.round(sunWave * 5)
      sunHalo2Rect.SetAnchoredPosition(sunBaseX - d2, -(sunBaseY - d2))
      sunHalo2Rect.SetSizeDelta(144 + d2 * 2, 144 + d2 * 2)
      sunHalo2Scratch[0] = sunHalo2Rgba[0]
      sunHalo2Scratch[1] = sunHalo2Rgba[1]
      sunHalo2Scratch[2] = sunHalo2Rgba[2]
      sunHalo2Scratch[3] = Math.max(0, Math.min(255, Math.round(sunHalo2Rgba[3] + sunWave * 12)))
      sunHalo2Rect.setFillColor(sunHalo2Scratch)
    }
    if (sunHalo1Rect !== undefined && sunHalo1Rgba !== undefined) {
      const sunWave1 = Math.sin(worldTime * 1.25 + 0.6)
      const d1 = Math.round(sunWave1 * 3)
      sunHalo1Rect.SetAnchoredPosition(sunBaseX + 18 - d1, -(sunBaseY + 18 - d1))
      sunHalo1Rect.SetSizeDelta(108 + d1 * 2, 108 + d1 * 2)
      sunHalo1Scratch[0] = sunHalo1Rgba[0]
      sunHalo1Scratch[1] = sunHalo1Rgba[1]
      sunHalo1Scratch[2] = sunHalo1Rgba[2]
      sunHalo1Scratch[3] = Math.max(0, Math.min(255, Math.round(sunHalo1Rgba[3] + sunWave1 * 14)))
      sunHalo1Rect.setFillColor(sunHalo1Scratch)
    }

    if (
      builtShowChatNotice &&
      (Math.abs(effectiveCamX - lastDynamicEffectiveCamX) >= 1 ||
        Math.abs(camY - lastDynamicCamY) >= 1 ||
        reduceMotion !== lastDynamicReduceMotion)
    ) {
      lastDynamicEffectiveCamX = effectiveCamX
      lastDynamicCamY = camY
      lastDynamicReduceMotion = reduceMotion

      const { cutoutW, cutoutY } = getSafeInsets(
        viewW,
        viewH,
        isMobile,
        builtShowChatNotice
      ).chatDock
      const holeBottom = viewH + OVERSCAN.BOTTOM

      const farHoleX0 = effectiveCamX * farParallax
      renderCarvedSpecs(
        farPool,
        farDynamicStart,
        farDynamicSpecs,
        farHoleX0,
        cutoutY - worldOffsetY,
        farHoleX0 + cutoutW,
        holeBottom - worldOffsetY
      )

      const midHoleX0 = effectiveCamX * midParallax
      renderCarvedSpecs(
        midPool,
        midDynamicStart,
        midDynamicSpecs,
        midHoleX0,
        cutoutY - worldOffsetY,
        midHoleX0 + cutoutW,
        holeBottom - worldOffsetY
      )

      renderCarvedSpecs(
        worldBgPool,
        worldBgDynamicStart,
        worldBgDynamicSpecs,
        effectiveCamX,
        cutoutY - worldOffsetY + camY,
        effectiveCamX + cutoutW,
        holeBottom - worldOffsetY + camY
      )

      renderCarvedSpecs(
        bgHazePool,
        bgHazeDynamicStart,
        bgHazeDynamicSpecs,
        effectiveCamX,
        cutoutY - worldOffsetY + camY,
        effectiveCamX + cutoutW,
        holeBottom - worldOffsetY + camY
      )

      renderCarvedSpecs(
        worldFgPool,
        worldFgDynamicStart,
        worldFgDynamicSpecs,
        effectiveCamX,
        cutoutY - worldOffsetY + camY,
        effectiveCamX + cutoutW,
        holeBottom - worldOffsetY + camY
      )
    }

    prevWorldAnimUsed = renderSceneAmbient(
      worldAnimPool,
      prevWorldAnimUsed,
      animAnchors,
      map,
      worldTime,
      effectiveCamX,
      effectiveCamX + viewW
    )
  }

  return {
    initRootLayers,
    initPools,
    renderScene
  }
}
