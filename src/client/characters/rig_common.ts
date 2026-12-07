/**
 * 冒险岛风 2D RPG - 2头身旋转矩形骨骼公共数学与图元输出工具
 */

import type { Rgba } from '../maps/types'

/** 骨骼拼装输出的单个可旋转图元（矩形 / 椭圆 / 三角） */
export interface RigBox {
  /** 图元静态图片资源 ID（缺省为 100001 纯色矩形；100002 椭圆；100003 三角） */
  img?: number
  /** 中心点在屏幕坐标系下的 X 坐标（像素） */
  x: number
  /** 中心点在屏幕坐标系下的 Y 坐标（像素） */
  y: number
  /** 宽度（像素） */
  w: number
  /** 高度（像素） */
  h: number
  /** 旋转角度（度，正值顺时针） */
  rot: number
  /** 红色通道（0~255） */
  r: number
  /** 绿色通道（0~255） */
  g: number
  /** 蓝色通道（0~255） */
  b: number
  /** 透明度通道（0~255） */
  a: number
}

/** 预览 HTML 与客户端统一使用的基础几何图元静态资源 ID */
export const PRIM_IMG = {
  RECT: 100001,
  ELLIPSE: 100002,
  TRIANGLE: 100003
} as const

/** 单节骨骼局部位姿变换 */
export interface FrameTransform {
  /** 相对参考点 X（像素） */
  x: number
  /** 相对参考点 Y（像素） */
  y: number
  /** 局部旋转角度（度） */
  rot: number
}

const DEG2RAD = Math.PI / 180

export function clamp01(v: number): number {
  if (v < 0) return 0
  if (v > 1) return 1
  return v
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

export function smooth(t: number): number {
  const c = clamp01(t)
  return c * c * (3 - 2 * c)
}

/** 怪物/首领受击柔和视觉反馈统一持续时长（秒） */
export const MONSTER_HURT_FLASH_SEC = 0.085

/**
 * 对骨骼图元区间 `[fromIdx, toIdx)` 施加柔和受击高亮：
 * - 保留深色轮廓线与瞳孔（`r + g + b < 135` 仅极微弱暖化，绝不泛白糊成剪影）；
 * - 亮部躯干/护甲/鳞片按峰值 `<= 34%` 向暖琥珀浅绯色 `[255, 212, 192]` 过渡；
 * - 严格保持原有 `alpha` 不透明度不变，彻底消除关节重叠处的半透明 X 光白斑。
 */
export function applySoftHurtTint(
  out: RigBox[],
  fromIdx: number,
  toIdx: number,
  strength: number
): void {
  const s = clamp01(strength)
  if (s <= 0.01) return
  const bodyMix = s * 0.34
  const bodyInv = 1 - bodyMix
  const inkMix = s * 0.08
  const inkInv = 1 - inkMix
  for (let i = fromIdx; i < toIdx; i++) {
    const rb = out[i]
    if (rb === undefined || rb.a <= 0) continue
    if (rb.r + rb.g + rb.b < 135) {
      rb.r = Math.min(255, Math.round(rb.r * inkInv + 96 * inkMix))
      rb.g = Math.min(255, Math.round(rb.g * inkInv + 54 * inkMix))
      rb.b = Math.min(255, Math.round(rb.b * inkInv + 52 * inkMix))
    } else {
      rb.r = Math.min(255, Math.round(rb.r * bodyInv + 255 * bodyMix))
      rb.g = Math.min(255, Math.round(rb.g * bodyInv + 212 * bodyMix))
      rb.b = Math.min(255, Math.round(rb.b * bodyInv + 192 * bodyMix))
    }
  }
}

export function childFrame(
  parent: FrameTransform,
  lx: number,
  ly: number,
  dRot: number
): FrameTransform {
  const rad = parent.rot * DEG2RAD
  const c = Math.cos(rad)
  const s = Math.sin(rad)
  return {
    x: parent.x + lx * c - ly * s,
    y: parent.y + lx * s + ly * c,
    rot: parent.rot + dRot
  }
}

export function pushShapeBox(
  out: RigBox[],
  count: number,
  img: number,
  worldX: number,
  worldY: number,
  w: number,
  h: number,
  rot: number,
  r: number,
  g: number,
  b: number,
  a: number
): number {
  let slot = out[count]
  if (slot === undefined) {
    slot = { img, x: 0, y: 0, w: 0, h: 0, rot: 0, r: 255, g: 255, b: 255, a: 255 }
    out.push(slot)
  }
  slot.img = img
  slot.x = Math.round(worldX * 2) * 0.5
  slot.y = Math.round(worldY * 2) * 0.5
  slot.w = Math.round(w * 2) * 0.5
  slot.h = Math.round(h * 2) * 0.5
  slot.rot = Math.round(rot * 2) * 0.5
  slot.r = r
  slot.g = g
  slot.b = b
  slot.a = Math.max(0, Math.min(255, Math.floor(a + 0.5)))
  return count + 1
}

export function addPrimLocal(
  out: RigBox[],
  count: number,
  originX: number,
  originY: number,
  facing: 1 | -1,
  scale: number,
  f: FrameTransform,
  img: number,
  lx: number,
  ly: number,
  w: number,
  h: number,
  rotOffset: number,
  col: readonly [number, number, number],
  alpha: number,
  overrideColor: Rgba | undefined,
  alphaMul: number
): number {
  const rad = f.rot * DEG2RAD
  const c = Math.cos(rad)
  const s = Math.sin(rad)
  const bx = f.x + lx * c - ly * s
  const by = f.y + lx * s + ly * c
  const brot = f.rot + rotOffset
  const r = overrideColor !== undefined ? overrideColor[0] : col[0]
  const g = overrideColor !== undefined ? overrideColor[1] : col[1]
  const b = overrideColor !== undefined ? overrideColor[2] : col[2]
  const baseA = overrideColor !== undefined ? overrideColor[3] : 255
  return pushShapeBox(
    out,
    count,
    img,
    originX + bx * facing * scale,
    originY + by * scale,
    w * scale,
    h * scale,
    brot * facing,
    r,
    g,
    b,
    baseA * alpha * alphaMul
  )
}

export function pushWorldBox(
  out: RigBox[],
  count: number,
  worldX: number,
  worldY: number,
  w: number,
  h: number,
  rot: number,
  col: Rgba,
  alpha: number
): number {
  return pushShapeBox(
    out,
    count,
    PRIM_IMG.RECT,
    worldX,
    worldY,
    w,
    h,
    rot,
    col[0],
    col[1],
    col[2],
    col[3] * alpha
  )
}

export function addLocalBox(
  out: RigBox[],
  count: number,
  originX: number,
  originY: number,
  facing: 1 | -1,
  scale: number,
  f: FrameTransform,
  lx: number,
  ly: number,
  w: number,
  h: number,
  rotOffset: number,
  col: Rgba,
  alpha: number,
  overrideColor: Rgba | undefined,
  alphaMul: number
): number {
  const rad = f.rot * DEG2RAD
  const c = Math.cos(rad)
  const s = Math.sin(rad)
  const bx = f.x + lx * c - ly * s
  const by = f.y + lx * s + ly * c
  const brot = f.rot + rotOffset
  const useCol = overrideColor !== undefined ? overrideColor : col
  return pushWorldBox(
    out,
    count,
    originX + bx * facing * scale,
    originY + by * scale,
    w * scale,
    h * scale,
    brot * facing,
    useCol,
    alpha * alphaMul
  )
}

export function drawLimb(
  out: RigBox[],
  count: number,
  originX: number,
  originY: number,
  facing: 1 | -1,
  scale: number,
  f: FrameTransform,
  w: number,
  len: number,
  mainCol: Rgba,
  hiCol: Rgba,
  inkCol: Rgba,
  outlineW: number,
  overrideColor: Rgba | undefined,
  alphaMul: number
): number {
  let n = count
  n = addLocalBox(
    out,
    n,
    originX,
    originY,
    facing,
    scale,
    f,
    0,
    len * 0.5,
    w + outlineW * 2,
    len + outlineW * 2,
    0,
    inkCol,
    1,
    overrideColor,
    alphaMul
  )
  // 单色半透明残影模式下仅输出外轮廓单层，消除多层同色半透明重叠发白并减少 2/3 肢体图元更新
  if (overrideColor !== undefined) {
    return n
  }
  n = addLocalBox(
    out,
    n,
    originX,
    originY,
    facing,
    scale,
    f,
    0,
    len * 0.5,
    w,
    len,
    0,
    mainCol,
    1,
    overrideColor,
    alphaMul
  )
  n = addLocalBox(
    out,
    n,
    originX,
    originY,
    facing,
    scale,
    f,
    w * 0.22,
    len * 0.5,
    w * 0.28,
    len * 0.86,
    0,
    hiCol,
    0.72,
    overrideColor,
    alphaMul
  )
  return n
}

/** 高强武器像素光效样式（由武器强化等级与世界时间驱动） */
export interface WeaponGlowStyle {
  readonly outer: Rgba
  readonly inner: Rgba
  readonly outerAlpha: number
  readonly innerAlpha: number
  readonly radiusScale: number
  readonly sparkleCount: number
}

/** 按武器强化等级返回分段高强流光配色：+5苍蓝、+8耀金、+10霓虹紫、+13赤红、+15白金圣芒 */
export function getWeaponGlowStyle(
  weaponLv: number,
  worldTime: number
): WeaponGlowStyle | undefined {
  if (weaponLv < 5) return undefined
  const pulse = 0.5 + 0.5 * Math.sin(worldTime * 5.2)

  if (weaponLv >= 15) {
    const wave = 0.5 + 0.5 * Math.sin(worldTime * 6.5)
    const gCol = Math.floor(210 + wave * 42)
    const bCol = Math.floor(145 + (1 - wave) * 105)
    return {
      outer: [255, gCol, bCol, 255],
      inner: [255, 255, 255, 255],
      outerAlpha: 0.42 + pulse * 0.22,
      innerAlpha: 0.85 + pulse * 0.15,
      radiusScale: 1.6 + pulse * 0.16,
      sparkleCount: 4
    }
  }
  if (weaponLv >= 13) {
    return {
      outer: [255, 62, 48, 255],
      inner: [255, 218, 128, 255],
      outerAlpha: 0.36 + pulse * 0.18,
      innerAlpha: 0.78 + pulse * 0.16,
      radiusScale: 1.44 + pulse * 0.12,
      sparkleCount: 3
    }
  }
  if (weaponLv >= 10) {
    return {
      outer: [212, 74, 255, 255],
      inner: [248, 198, 255, 255],
      outerAlpha: 0.32 + pulse * 0.16,
      innerAlpha: 0.72 + pulse * 0.15,
      radiusScale: 1.3 + pulse * 0.1,
      sparkleCount: 2
    }
  }
  if (weaponLv >= 8) {
    return {
      outer: [255, 196, 56, 255],
      inner: [255, 246, 178, 255],
      outerAlpha: 0.26 + pulse * 0.12,
      innerAlpha: 0.58 + pulse * 0.14,
      radiusScale: 1.15 + pulse * 0.08,
      sparkleCount: 1
    }
  }
  return {
    outer: [72, 188, 255, 255],
    inner: [196, 244, 255, 255],
    outerAlpha: 0.22 + pulse * 0.1,
    innerAlpha: 0.46 + pulse * 0.12,
    radiusScale: 1.0 + pulse * 0.05,
    sparkleCount: 0
  }
}
