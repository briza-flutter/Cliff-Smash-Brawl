/**
 * 世界特效形状工具：基于内置形状图片（圆 / 三角 / 四角星 / 圆环 / 柔光）拼装特效。
 *
 * 所有函数只计算几何与颜色并通过 emit 写入当帧的形状特效暂存区，
 * 由 entity_renderer 统一同步到形状特效池（句柄内部写前比对，不变不调用引擎）。
 */

import { UI_REF_CONSTANTS } from './config'

export const FX_IMG = {
  RECT: UI_REF_CONSTANTS.SOLID_RECT_IMAGE_ID,
  CIRCLE: UI_REF_CONSTANTS.SHAPE_CIRCLE_ID,
  TRI: UI_REF_CONSTANTS.SHAPE_TRIANGLE_ID,
  STAR4: UI_REF_CONSTANTS.SHAPE_SPARK_ID,
  RING: UI_REF_CONSTANTS.SHAPE_RING_ID,
  DISC: UI_REF_CONSTANTS.PURE_CIRCLE_DISC_ID,
  THIN_RING: UI_REF_CONSTANTS.THIN_RING_ID,
  GLOW: UI_REF_CONSTANTS.GLOW_SOFT_ID
} as const

/** 写入一个形状：图片 ID、中心坐标、尺寸、顺时针角度（度）、RGBA（0~255） */
export type ShapeEmit = (
  img: number,
  x: number,
  y: number,
  w: number,
  h: number,
  rot: number,
  r: number,
  g: number,
  b: number,
  a: number,
  rotX?: number
) => void

export type Rgb = readonly [number, number, number]

export function clamp01(t: number): number {
  return t < 0 ? 0 : t > 1 ? 1 : t
}

export function easeOutCubic(t: number): number {
  const u = 1 - clamp01(t)
  return 1 - u * u * u
}

export function easeInQuad(t: number): number {
  const c = clamp01(t)
  return c * c
}

/** 向白色插值（0 = 原色，1 = 纯白），用于亮核 */
export function lighten(c: Rgb, k: number): Rgb {
  return [c[0] + (255 - c[0]) * k, c[1] + (255 - c[1]) * k, c[2] + (255 - c[2]) * k]
}

/** 确定性伪随机（0~1），同一 seed 每帧结果一致，避免粒子抖动 */
export function hash01(seed: number): number {
  const v = Math.sin(seed * 12.9898 + 78.233) * 43758.5453
  return v - Math.floor(v)
}

function alpha(a: number): number {
  return a <= 0 ? 0 : a >= 255 ? 255 : Math.round(a)
}

/** 柔光：外晕 + 可选亮核 */
export function fxGlow(
  emit: ShapeEmit,
  x: number,
  y: number,
  size: number,
  c: Rgb,
  a: number,
  coreRatio = 0
): void {
  if (a <= 4 || size <= 1) return
  emit(FX_IMG.GLOW, x, y, size, size, 0, c[0], c[1], c[2], alpha(a))
  if (coreRatio > 0) {
    const lc = lighten(c, 0.7)
    emit(FX_IMG.GLOW, x, y, size * coreRatio, size * coreRatio, 0, lc[0], lc[1], lc[2], alpha(a))
  }
}

/** 细环：flat < 1 时压扁成贴地透视椭圆 */
export function fxRing(
  emit: ShapeEmit,
  x: number,
  y: number,
  diameter: number,
  flat: number,
  c: Rgb,
  a: number
): void {
  if (a <= 4 || diameter <= 1) return
  emit(FX_IMG.THIN_RING, x, y, diameter, diameter * flat, 0, c[0], c[1], c[2], alpha(a))
}

/** 星光闪：四角星 + 柔光底 */
export function fxStarFlash(
  emit: ShapeEmit,
  x: number,
  y: number,
  size: number,
  rot: number,
  c: Rgb,
  a: number
): void {
  if (a <= 4 || size <= 1) return
  fxGlow(emit, x, y, size * 1.6, c, a * 0.55)
  const lc = lighten(c, 0.85)
  emit(FX_IMG.STAR4, x, y, size, size, rot, lc[0], lc[1], lc[2], alpha(a))
}

/** 拉长的椭圆：刀光、风痕、雷弧、拖尾段 */
export function fxStreak(
  emit: ShapeEmit,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  width: number,
  c: Rgb,
  a: number
): void {
  if (a <= 4) return
  const dx = x2 - x1
  const dy = y2 - y1
  const len = Math.sqrt(dx * dx + dy * dy)
  if (len < 1) return
  const rot = (Math.atan2(dy, dx) * 180) / Math.PI
  emit(FX_IMG.DISC, (x1 + x2) * 0.5, (y1 + y2) * 0.5, len, width, rot, c[0], c[1], c[2], alpha(a))
}

/** 花瓣：纯圆拉扁椭圆，size 为长轴 */
export function fxPetal(
  emit: ShapeEmit,
  x: number,
  y: number,
  size: number,
  rot: number,
  c: Rgb,
  a: number
): void {
  if (a <= 4 || size <= 1) return
  emit(FX_IMG.DISC, x, y, size, size * 0.46, rot, c[0], c[1], c[2], alpha(a))
}

/**
 * 径向火花迸射：t 为 0~1 进度，粒子沿各自角度飞出、拉长后收缩淡出。
 * gravity > 0 时向下坠落（落花、火星）。
 */
export function fxSparkBurst(
  emit: ShapeEmit,
  x: number,
  y: number,
  t: number,
  count: number,
  radius: number,
  seed: number,
  c: Rgb,
  a: number,
  len = 14,
  gravity = 0
): void {
  const p = clamp01(t)
  const fade = 1 - p
  if (fade <= 0.02) return
  const travel = easeOutCubic(p)
  for (let i = 0; i < count; i++) {
    const jitter = hash01(seed + i * 7.31)
    const ang = (i / count) * Math.PI * 2 + jitter * 0.9 + seed
    const dist = radius * (0.55 + jitter * 0.45) * travel
    const px = x + Math.cos(ang) * dist
    const py = y + Math.sin(ang) * dist * 0.7 + gravity * p * p
    const l = len * (0.6 + jitter * 0.6) * (0.35 + fade * 0.65)
    const rot =
      (Math.atan2(Math.sin(ang) * 0.7 + gravity * p * 0.02, Math.cos(ang)) * 180) / Math.PI
    emit(FX_IMG.STAR4, px, py, l, Math.max(2, l * 0.28), rot, c[0], c[1], c[2], alpha(a * fade))
  }
}

/** 两点之间的锯齿电弧：外层椭圆辉光 + 内层细直线折线 */
export function fxBoltBetween(
  emit: ShapeEmit,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  segments: number,
  sway: number,
  seed: number,
  c: Rgb,
  a: number,
  width = 10
): void {
  if (a <= 4) return
  const dx = x2 - x1
  const dy = y2 - y1
  const len = Math.sqrt(dx * dx + dy * dy)
  if (len < 1) return
  const nx = -dy / len
  const ny = dx / len
  const core = lighten(c, 0.85)
  const coreW = Math.max(2, width * 0.3)
  let px = x1
  let py = y1
  for (let i = 1; i <= segments; i++) {
    const k = i / segments
    const side = i % 2 === 0 ? 1 : -1
    const off = i === segments ? 0 : side * sway * (0.45 + hash01(seed + i * 3.7) * 0.55)
    const qx = x1 + dx * k + nx * off
    const qy = y1 + dy * k + ny * off
    fxStreak(emit, px, py, qx, qy, width * 1.6, c, a * 0.4)
    const sx = qx - px
    const sy = qy - py
    const sl = Math.sqrt(sx * sx + sy * sy) + coreW
    const rot = (Math.atan2(sy, sx) * 180) / Math.PI
    emit(
      FX_IMG.RECT,
      (px + qx) * 0.5,
      (py + qy) * 0.5,
      sl,
      coreW,
      rot,
      core[0],
      core[1],
      core[2],
      alpha(a)
    )
    px = qx
    py = qy
  }
}

/** 竖直锯齿雷电：从 (x, yTop) 劈到 (x, yBottom) */
export function fxLightningBolt(
  emit: ShapeEmit,
  x: number,
  yTop: number,
  yBottom: number,
  segments: number,
  sway: number,
  seed: number,
  c: Rgb,
  a: number,
  width = 10
): void {
  fxBoltBetween(emit, x, yTop, x, yBottom, segments, sway, seed, c, a, width)
}

/** 盾牌剪影：圆顶 + 倒三角尖底 */
export function fxShield(
  emit: ShapeEmit,
  x: number,
  y: number,
  size: number,
  c: Rgb,
  a: number
): void {
  if (a <= 4 || size <= 1) return
  emit(FX_IMG.DISC, x, y - size * 0.12, size, size * 0.8, 0, c[0], c[1], c[2], alpha(a))
  emit(FX_IMG.TRI, x, y + size * 0.36, size * 0.92, size * 0.62, 180, c[0], c[1], c[2], alpha(a))
  const lc = lighten(c, 0.7)
  emit(
    FX_IMG.DISC,
    x,
    y - size * 0.18,
    size * 0.34,
    size * 0.34,
    0,
    lc[0],
    lc[1],
    lc[2],
    alpha(a)
  )
}

/** 火苗：底部柔光 + 三角焰舌（rot 0 朝上） */
export function fxFlame(
  emit: ShapeEmit,
  x: number,
  y: number,
  size: number,
  sway: number,
  c: Rgb,
  a: number
): void {
  if (a <= 4 || size <= 1) return
  const lc = lighten(c, 0.65)
  emit(FX_IMG.TRI, x, y - size * 0.4, size * 0.62, size, sway, c[0], c[1], c[2], alpha(a))
  emit(
    FX_IMG.TRI,
    x,
    y - size * 0.28,
    size * 0.34,
    size * 0.6,
    sway * 1.3,
    lc[0],
    lc[1],
    lc[2],
    alpha(a)
  )
}

/** 锐利棱晶/菱片（背靠背双三角拼出，支持旋转） */
export function fxDiamond(
  emit: ShapeEmit,
  x: number,
  y: number,
  w: number,
  h: number,
  rot: number,
  c: Rgb,
  a: number
): void {
  if (a <= 4 || w <= 1 || h <= 1) return
  const rad = (rot * Math.PI) / 180
  const nx = Math.sin(rad) * (h * 0.25)
  const ny = -Math.cos(rad) * (h * 0.25)
  const al = alpha(a)
  emit(FX_IMG.TRI, x + nx, y + ny, w, h * 0.5, rot, c[0], c[1], c[2], al)
  emit(FX_IMG.TRI, x - nx, y - ny, w, h * 0.5, rot + 180, c[0], c[1], c[2], al)
}

/** 动漫感 X 型交叉锋利斩痕（主色拉长菱芒 + 亮白刃心） */
export function fxCrossSlash(
  emit: ShapeEmit,
  x: number,
  y: number,
  len: number,
  width: number,
  baseRot: number,
  c: Rgb,
  coreC: Rgb,
  a: number
): void {
  if (a <= 4 || len <= 1) return
  const al = alpha(a)
  emit(FX_IMG.STAR4, x, y, len, width, baseRot + 38, c[0], c[1], c[2], al)
  emit(FX_IMG.STAR4, x, y, len, width, baseRot - 38, c[0], c[1], c[2], al)
  emit(FX_IMG.STAR4, x, y, len * 0.72, Math.max(2, width * 0.45), baseRot + 38, coreC[0], coreC[1], coreC[2], al)
  emit(FX_IMG.STAR4, x, y, len * 0.72, Math.max(2, width * 0.45), baseRot - 38, coreC[0], coreC[1], coreC[2], al)
}

/** 水滴徽标：圆底 + 尖顶 + 微高光 */
export function fxDroplet(
  emit: ShapeEmit,
  x: number,
  y: number,
  size: number,
  c: Rgb,
  a: number
): void {
  if (a <= 4 || size <= 1) return
  const al = alpha(a)
  const lc = lighten(c, 0.72)
  emit(FX_IMG.DISC, x, y + size * 0.14, size * 0.74, size * 0.74, 0, c[0], c[1], c[2], al)
  emit(FX_IMG.TRI, x, y - size * 0.22, size * 0.66, size * 0.64, 0, c[0], c[1], c[2], al)
  emit(FX_IMG.DISC, x - size * 0.12, y + size * 0.08, size * 0.22, size * 0.22, 0, lc[0], lc[1], lc[2], al)
}

/** 精致三齿金冠剪影 */
export function fxCrown(
  emit: ShapeEmit,
  x: number,
  y: number,
  width: number,
  c: Rgb,
  a: number
): void {
  if (a <= 4 || width <= 2) return
  const al = alpha(a)
  const lc = lighten(c, 0.6)
  const h = width * 0.48
  emit(FX_IMG.RECT, x, y + h * 0.34, width, h * 0.3, 0, c[0], c[1], c[2], al)
  emit(FX_IMG.TRI, x - width * 0.32, y - h * 0.02, width * 0.34, h * 0.62, -10, c[0], c[1], c[2], al)
  emit(FX_IMG.TRI, x + width * 0.32, y - h * 0.02, width * 0.34, h * 0.62, 10, c[0], c[1], c[2], al)
  emit(FX_IMG.TRI, x, y - h * 0.14, width * 0.38, h * 0.8, 0, lc[0], lc[1], lc[2], al)
}

/** 锋利弧风刃：主色窄流线 + 亮白前缘 */
export function fxWindBlade(
  emit: ShapeEmit,
  x: number,
  y: number,
  len: number,
  width: number,
  rot: number,
  c: Rgb,
  a: number
): void {
  if (a <= 4 || len <= 1) return
  const al = alpha(a)
  const lc = lighten(c, 0.72)
  emit(FX_IMG.DISC, x, y, len, width, rot, c[0], c[1], c[2], al)
  emit(FX_IMG.STAR4, x, y, len * 0.82, Math.max(2, width * 0.5), rot, lc[0], lc[1], lc[2], al)
}
