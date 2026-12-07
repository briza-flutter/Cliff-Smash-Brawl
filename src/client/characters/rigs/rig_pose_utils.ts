/**
 * 预览 HTML 1:1 图元骨骼通用数学与插值工具（零 GC / Lua 安全）
 */

import type { Rgba } from '../../maps/types'
import type { PlayerState } from '../../world/types'
import {
  addPrimLocal,
  applySoftHurtTint,
  smooth,
  type FrameTransform,
  type RigBox
} from '../rig_common'
import { resolveHeroHurtTintStrength } from '../rig_utils'

export type Rgb = readonly [number, number, number]

export const HERO_RIG_SCALE = 1.04

export interface CommonRigPose {
  px: number
  py: number
  pelvisRot: number
  torsoRot: number
  headRot: number
  wave: number
  capeA: number
  capeB: number
  backLegA: number
  backKneeA: number
  frontLegA: number
  frontKneeA: number
  backArmA: number
  backForeA: number
  backSwordA: number
  frontArmA: number
  frontForeA: number
  swordA: number
  /** 角色专属辅助浮点参数（弓拉弦/风压蓄力/火焰蓄力等） */
  aux0: number
  /** 角色专属辅助浮点参数（手里持箭/待机微风等） */
  aux1: number
  /** 武器形态：0=默认 1=弓 2=双刃 3=长枪 */
  weaponMode: number
  slashMode: number
  slashProgress: number
  invulnAura: number
  afterimage: number
}

export interface PoseKeyframe {
  readonly u: number
  readonly px?: number
  readonly py?: number
  readonly pelvisRot?: number
  readonly torsoRot?: number
  readonly headRot?: number
  readonly wave?: number
  readonly capeA?: number
  readonly capeB?: number
  readonly backLegA?: number
  readonly backKneeA?: number
  readonly frontLegA?: number
  readonly frontKneeA?: number
  readonly backArmA?: number
  readonly backForeA?: number
  readonly backSwordA?: number
  readonly frontArmA?: number
  readonly frontForeA?: number
  readonly swordA?: number
}

export function createDefaultRigPose(): CommonRigPose {
  return {
    px: 0,
    py: 0,
    pelvisRot: 0,
    torsoRot: 0,
    headRot: 0,
    wave: 0,
    capeA: 12,
    capeB: 9,
    backLegA: -10,
    backKneeA: 10,
    frontLegA: 9,
    frontKneeA: -9,
    backArmA: -20,
    backForeA: -48,
    backSwordA: 40,
    frontArmA: 12,
    frontForeA: -14,
    swordA: 0,
    aux0: 0,
    aux1: 0,
    weaponMode: 0,
    slashMode: 0,
    slashProgress: 0,
    invulnAura: 0,
    afterimage: 0
  }
}

function interpOpt(
  a: number | undefined,
  b: number | undefined,
  f: number,
  fallback: number
): number {
  const va = a !== undefined ? a : fallback
  const vb = b !== undefined ? b : fallback
  return va + (vb - va) * f
}

export function applySampledKeyframes(
  keys: readonly PoseKeyframe[],
  u: number,
  pose: CommonRigPose
): void {
  const n = keys.length
  if (n === 0) return
  let k0 = keys[0]
  let k1 = keys[n - 1]
  let f = 0
  if (u <= k0.u) {
    k1 = k0
    f = 0
  } else if (u >= k1.u) {
    k0 = k1
    f = 0
  } else {
    for (let i = 0; i < n - 1; i++) {
      const a = keys[i]
      const b = keys[i + 1]
      if (u >= a.u && u <= b.u) {
        k0 = a
        k1 = b
        const span = b.u - a.u
        f = smooth(span > 1e-5 ? (u - a.u) / span : 0)
        break
      }
    }
  }
  pose.px = interpOpt(k0.px, k1.px, f, pose.px)
  pose.py = interpOpt(k0.py, k1.py, f, pose.py)
  pose.pelvisRot = interpOpt(k0.pelvisRot, k1.pelvisRot, f, pose.pelvisRot)
  pose.torsoRot = interpOpt(k0.torsoRot, k1.torsoRot, f, pose.torsoRot)
  pose.headRot = interpOpt(k0.headRot, k1.headRot, f, pose.headRot)
  pose.wave = interpOpt(k0.wave, k1.wave, f, pose.wave)
  pose.capeA = interpOpt(k0.capeA, k1.capeA, f, pose.capeA)
  pose.capeB = interpOpt(k0.capeB, k1.capeB, f, pose.capeB)
  pose.backLegA = interpOpt(k0.backLegA, k1.backLegA, f, pose.backLegA)
  pose.backKneeA = interpOpt(k0.backKneeA, k1.backKneeA, f, pose.backKneeA)
  pose.frontLegA = interpOpt(k0.frontLegA, k1.frontLegA, f, pose.frontLegA)
  pose.frontKneeA = interpOpt(k0.frontKneeA, k1.frontKneeA, f, pose.frontKneeA)
  pose.backArmA = interpOpt(k0.backArmA, k1.backArmA, f, pose.backArmA)
  pose.backForeA = interpOpt(k0.backForeA, k1.backForeA, f, pose.backForeA)
  pose.backSwordA = interpOpt(k0.backSwordA, k1.backSwordA, f, pose.backSwordA)
  pose.frontArmA = interpOpt(k0.frontArmA, k1.frontArmA, f, pose.frontArmA)
  pose.frontForeA = interpOpt(k0.frontForeA, k1.frontForeA, f, pose.frontForeA)
  pose.swordA = interpOpt(k0.swordA, k1.swordA, f, pose.swordA)
}

export interface PrimWriter {
  (
    frame: FrameTransform,
    img: number,
    cx: number,
    cy: number,
    w: number,
    h: number,
    rotDeg: number,
    col: Rgb,
    alpha?: number,
    isFx?: boolean
  ): void
}

export function emitPrimWithContext(
  out: RigBox[],
  countRef: { n: number },
  originX: number,
  originY: number,
  facing: 1 | -1,
  scale: number,
  frame: FrameTransform,
  img: number,
  cx: number,
  cy: number,
  w: number,
  h: number,
  rotDeg: number,
  col: Rgb,
  alpha: number,
  overrideColor: Rgba | undefined,
  alphaMul: number,
  isFx: boolean
): void {
  if (overrideColor !== undefined && isFx) return
  countRef.n = addPrimLocal(
    out,
    countRef.n,
    originX,
    originY,
    facing,
    scale,
    frame,
    img,
    cx,
    cy,
    w,
    h,
    rotDeg,
    col,
    alpha,
    overrideColor,
    alphaMul
  )
}

export function getRuntimeNum(p: PlayerState, key: string, fallback: number): number {
  const rt = p.heroRuntime
  if (rt === undefined) return fallback
  const v = rt[key]
  return typeof v === 'number' ? v : fallback
}

export function getRuntimeStr(p: PlayerState, key: string, fallback: string): string {
  const rt = p.heroRuntime
  if (rt === undefined) return fallback
  const v = rt[key]
  return typeof v === 'string' ? v : fallback
}

export function finalizeRigWithTrailsAndHurt(
  out: RigBox[],
  startIdx: number,
  p: PlayerState,
  afterimageRgb: Rgb,
  renderAt: (
    count: number,
    footX: number,
    footY: number,
    facing: 1 | -1,
    state: string,
    effTime: number,
    dur: number,
    overrideColor: Rgba | undefined,
    alphaMul: number
  ) => number,
  effTime: number,
  dur: number
): number {
  let count = startIdx
  const footX = p.x + p.w * 0.5
  const footY = p.y + p.h
  const trailLen = p.trailSamples.length
  if (trailLen > 0) {
    const startTrail = trailLen > 1 ? trailLen - 1 : 0
    for (let i = startTrail; i < trailLen; i++) {
      const sample = p.trailSamples[i]
      const ageRatio = (i + 1) / trailLen
      const overrideCol: Rgba = [afterimageRgb[0], afterimageRgb[1], afterimageRgb[2], 145]
      count = renderAt(
        count,
        sample.footX,
        sample.footY,
        sample.facing,
        sample.state,
        sample.actionTime,
        sample.duration,
        overrideCol,
        0.18 + ageRatio * 0.24
      )
    }
  }

  const bodyStart = count
  count = renderAt(count, footX, footY, p.facing, p.actionState, effTime, dur, undefined, 1)
  const hurtStrength = resolveHeroHurtTintStrength(p, false)
  if (hurtStrength > 0.01) {
    applySoftHurtTint(out, bodyStart, count, hurtStrength)
  }
  return count
}

export { childFrame, clamp01, lerp, PRIM_IMG, smooth } from '../rig_common'
export type { FrameTransform }
