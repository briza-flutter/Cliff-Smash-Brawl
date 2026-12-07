/**
 * 琴 (Q版) 图元骨骼渲染器（1:1 还原 previews/q (4).html）
 */

import type { Rgba } from '../../maps/types'
import type { PlayerState } from '../../world/types'
import type { HeroCombatBehavior, MoveBalanceDef } from '../combat_types'
import type { RigBox } from '../rig_common'
import type { HeroProto } from '../types'
import {
  applySampledKeyframes,
  childFrame,
  clamp01,
  createDefaultRigPose,
  emitPrimWithContext,
  finalizeRigWithTrailsAndHurt,
  getRuntimeNum,
  HERO_RIG_SCALE,
  lerp,
  PRIM_IMG,
  type CommonRigPose,
  type FrameTransform,
  type PrimWriter,
  type Rgb
} from './rig_pose_utils'

const PAL = {
  ink: [20, 26, 36] as Rgb,
  skin: [253, 229, 210] as Rgb,
  skinShade: [229, 190, 160] as Rgb,
  blush: [242, 147, 147] as Rgb,
  hairDark: [184, 137, 48] as Rgb,
  hairMid: [232, 196, 104] as Rgb,
  hairHi: [254, 240, 168] as Rgb,
  brow: [154, 113, 38] as Rgb,
  ribbon: [28, 34, 48] as Rgb,
  eyeDeep: [29, 77, 107] as Rgb,
  eyeMid: [56, 152, 184] as Rgb,
  eyeGlow: [167, 243, 208] as Rgb,
  eyeWhite: [251, 248, 246] as Rgb,
  capeDark: [27, 53, 99] as Rgb,
  capeMid: [40, 82, 150] as Rgb,
  capeHi: [74, 123, 199] as Rgb,
  bodice: [244, 247, 251] as Rgb,
  bodiceShade: [213, 223, 237] as Rgb,
  vest: [30, 44, 74] as Rgb,
  pants: [241, 245, 249] as Rgb,
  pantsShade: [203, 213, 225] as Rgb,
  boot: [226, 232, 240] as Rgb,
  bootDark: [51, 65, 85] as Rgb,
  glove: [30, 41, 59] as Rgb,
  goldDark: [158, 116, 36] as Rgb,
  goldMid: [227, 184, 86] as Rgb,
  goldHi: [254, 240, 184] as Rgb,
  visionGlow: [52, 211, 153] as Rgb,
  visionCore: [236, 253, 245] as Rgb,
  swordMid: [203, 213, 225] as Rgb,
  swordHi: [248, 250, 252] as Rgb,
  swordTeal: [94, 234, 212] as Rgb,
  slashMain: [52, 211, 153] as Rgb,
  slashEdge: [13, 148, 136] as Rgb,
  slashCore: [236, 253, 245] as Rgb,
  afterimage: [94, 234, 212] as Rgb,
  white: [255, 255, 255] as Rgb
} as const

function getJeanPose(
  state: string,
  t: number,
  dur: number,
  weaponAlpha: number,
  vy: number
): CommonRigPose {
  const u = clamp01(t / Math.max(0.01, dur))
  const base = createDefaultRigPose()
  base.capeA = 12
  base.capeB = 9
  base.backLegA = -10
  base.backKneeA = 10
  base.frontLegA = 9
  base.frontKneeA = -9
  base.backArmA = -22
  base.backForeA = -46
  base.frontArmA = 10
  base.frontForeA = -12
  base.swordA = 122

  if (state === 'idle') {
    const w = Math.sin(u * Math.PI * 2)
    const w2 = Math.cos(u * Math.PI * 2)
    const breezeLift = Math.pow(Math.max(0, Math.sin(u * Math.PI * 2 - 0.6)), 2)
    const wp = clamp01(weaponAlpha)
    base.py = 1.6 + w * 0.45
    base.torsoRot = -1.0 + w * 1.0
    base.headRot = 1.0 - w * 0.8
    base.wave = w2 * 5.0 + breezeLift * 8.0
    base.capeA = 12 + w2 * 3.8 + breezeLift * 8.0
    base.capeB = 9 + w * 4.2 + breezeLift * 6.0
    base.frontLegA = 9 + w * 0.6
    base.frontKneeA = -(9 + w * 0.6)
    base.backLegA = -(10 + w * 0.6)
    base.backKneeA = 10 + w * 0.6
    base.frontArmA = lerp(10 + w * 1.4, -14 + w * 1.4, wp)
    base.frontForeA = lerp(-12 + w * 1.0, -28 + w * 1.0, wp)
    base.swordA = 122 - w * 1.5
    base.backArmA = -22 - breezeLift * 44
    base.backForeA = -46 - breezeLift * 24
    base.aux1 = breezeLift
    return base
  }
  if (state === 'run') {
    const c = u * Math.PI * 2
    const s = Math.sin(c)
    const cs = Math.cos(c)
    const wp = clamp01(weaponAlpha)
    base.py = -Math.abs(s) * 4.0 + 1.6
    base.pelvisRot = 10 + s * 2.5
    base.torsoRot = 15 + cs * 2.8
    base.headRot = -10 - cs * 1.8
    base.wave = 24 + s * 8
    base.capeA = 60 + s * 10
    base.capeB = 24 + cs * 10
    base.backLegA = -s * 42
    base.backKneeA = Math.max(6, cs * 36 + 16)
    base.frontLegA = s * 42
    base.frontKneeA = Math.max(6, -cs * 36 + 16)
    base.frontArmA = lerp(24 - s * 26, 46 + s * 8, wp)
    base.frontForeA = lerp(-26, 14, wp)
    base.swordA = 78
    base.backArmA = -38 - s * 24
    base.backForeA = -34
    return base
  }
  if (state === 'jump') {
    const rising = vy < 0
    base.torsoRot = rising ? 10 : -5
    base.headRot = rising ? -7 : 5
    base.wave = rising ? 20 : -16
    base.capeA = rising ? 56 : -16
    base.capeB = rising ? 22 : -14
    base.frontLegA = rising ? -28 : 18
    base.frontKneeA = rising ? 52 : 22
    base.backLegA = rising ? 22 : -16
    base.backKneeA = rising ? 28 : 16
    base.frontArmA = rising ? 34 : 16
    base.frontForeA = 10
    base.swordA = rising ? 82 : 64
    base.backArmA = rising ? -46 : -70
    base.backForeA = -24
    return base
  }
  if (state === 'dodge') {
    applySampledKeyframes(
      [
        {
          u: 0.0,
          py: 4,
          torsoRot: 22,
          headRot: -14,
          frontArmA: 50,
          frontForeA: 12,
          swordA: 82,
          backArmA: -40,
          backForeA: -22,
          frontLegA: 26,
          frontKneeA: 22,
          backLegA: -34,
          backKneeA: 20
        },
        {
          u: 0.2,
          py: 7.5,
          torsoRot: 36,
          headRot: -22,
          frontArmA: 64,
          frontForeA: 12,
          swordA: 84,
          backArmA: -54,
          backForeA: -18,
          frontLegA: 48,
          frontKneeA: 18,
          backLegA: -54,
          backKneeA: 24
        },
        {
          u: 0.64,
          py: 7.0,
          torsoRot: 34,
          headRot: -20,
          frontArmA: 60,
          frontForeA: 12,
          swordA: 84,
          backArmA: -50,
          backForeA: -20,
          frontLegA: 42,
          frontKneeA: 18,
          backLegA: -48,
          backKneeA: 22
        },
        {
          u: 1.0,
          py: 1.6,
          torsoRot: -1.0,
          headRot: 1.0,
          frontArmA: 10,
          frontForeA: -12,
          swordA: 122,
          backArmA: -22,
          backForeA: -46,
          frontLegA: 9,
          frontKneeA: -9,
          backLegA: -10,
          backKneeA: 10
        }
      ],
      u,
      base
    )
    base.capeA = 78
    base.capeB = 26
    base.wave = 30
    base.invulnAura = u >= 0.06 && u <= 0.72 ? 1 : 0
    return base
  }
  if (state === 'a1') {
    applySampledKeyframes(
      [
        {
          u: 0.0,
          py: 1.5,
          torsoRot: -14,
          headRot: 8,
          frontArmA: -126,
          frontForeA: -26,
          swordA: -20,
          backArmA: -36,
          backForeA: -34,
          frontLegA: 16,
          backLegA: -20
        },
        {
          u: 0.34,
          py: 1.0,
          torsoRot: 20,
          headRot: -12,
          frontArmA: 42,
          frontForeA: 6,
          swordA: 44,
          backArmA: 24,
          backForeA: -24,
          frontLegA: 28,
          backLegA: -34
        },
        {
          u: 0.68,
          py: 1.5,
          torsoRot: 14,
          headRot: -8,
          frontArmA: 56,
          frontForeA: 8,
          swordA: 50,
          backArmA: 12,
          backForeA: -32,
          frontLegA: 20,
          backLegA: -24
        },
        {
          u: 1.0,
          py: 1.6,
          torsoRot: -1.0,
          headRot: 1.0,
          frontArmA: -14,
          frontForeA: -28,
          swordA: 122,
          backArmA: -22,
          backForeA: -46,
          frontLegA: 9,
          backLegA: -10
        }
      ],
      u,
      base
    )
    base.capeA = 44
    base.wave = 16
    if (u >= 0.18 && u <= 0.68) {
      base.slashMode = 1
      base.slashProgress = (u - 0.18) / 0.5
    }
    return base
  }
  if (state === 'a2') {
    applySampledKeyframes(
      [
        {
          u: 0.0,
          py: 2.5,
          torsoRot: 18,
          headRot: -10,
          frontArmA: 48,
          frontForeA: 10,
          swordA: 52,
          backArmA: 18,
          backForeA: -26,
          frontLegA: 20,
          backLegA: -24
        },
        {
          u: 0.36,
          py: -1.5,
          torsoRot: -14,
          headRot: 8,
          frontArmA: -136,
          frontForeA: -14,
          swordA: 72,
          backArmA: -52,
          backForeA: -30,
          frontLegA: 24,
          backLegA: -28
        },
        {
          u: 0.68,
          py: 0.5,
          torsoRot: -8,
          headRot: 5,
          frontArmA: -120,
          frontForeA: -18,
          swordA: 62,
          backArmA: -38,
          backForeA: -38,
          frontLegA: 16,
          backLegA: -18
        },
        {
          u: 1.0,
          py: 1.6,
          torsoRot: -1.0,
          headRot: 1.0,
          frontArmA: -14,
          frontForeA: -28,
          swordA: 122,
          backArmA: -22,
          backForeA: -46,
          frontLegA: 9,
          backLegA: -10
        }
      ],
      u,
      base
    )
    base.capeA = 48
    base.wave = 18
    if (u >= 0.18 && u <= 0.68) {
      base.slashMode = 2
      base.slashProgress = (u - 0.18) / 0.5
    }
    return base
  }
  if (state === 'a3') {
    applySampledKeyframes(
      [
        {
          u: 0.0,
          py: 3.0,
          torsoRot: -12,
          headRot: 6,
          frontArmA: 14,
          frontForeA: -86,
          swordA: 78,
          backArmA: -38,
          backForeA: -36,
          frontLegA: 16,
          backLegA: -22
        },
        {
          u: 0.32,
          py: 1.0,
          torsoRot: 24,
          headRot: -14,
          frontArmA: -104,
          frontForeA: -4,
          swordA: 82,
          backArmA: 56,
          backForeA: -18,
          frontLegA: 34,
          backLegA: -42
        },
        {
          u: 0.64,
          py: -2.0,
          torsoRot: 12,
          headRot: -6,
          frontArmA: -130,
          frontForeA: -8,
          swordA: 74,
          backArmA: 42,
          backForeA: -24,
          frontLegA: 26,
          backLegA: -30
        },
        {
          u: 1.0,
          py: 1.6,
          torsoRot: -1.0,
          headRot: 1.0,
          frontArmA: -14,
          frontForeA: -28,
          swordA: 122,
          backArmA: -22,
          backForeA: -46,
          frontLegA: 9,
          backLegA: -10
        }
      ],
      u,
      base
    )
    base.capeA = 58
    base.wave = 24
    if (u >= 0.24 && u <= 0.78) {
      base.slashMode = 3
      base.slashProgress = (u - 0.24) / 0.54
    }
    return base
  }
  if (state === 'skill_hold') {
    const vib = Math.sin(t * 42) * 1.6
    base.py = 3.2
    base.torsoRot = 16 + vib * 0.4
    base.headRot = -10
    base.wave = 24 + vib * 2
    base.capeA = 62 + vib * 3
    base.capeB = 26
    base.frontLegA = 28
    base.frontKneeA = -28
    base.backLegA = -32
    base.backKneeA = 32
    base.frontArmA = -104 + vib
    base.frontForeA = 0
    base.swordA = 90
    base.backArmA = 44
    base.backForeA = -24
    base.slashMode = 4
    base.slashProgress = (t * 1.6) % 1
    return base
  }
  if (state === 'skill_blast' || state === 'skill') {
    applySampledKeyframes(
      [
        {
          u: 0.0,
          py: 3.0,
          torsoRot: 20,
          headRot: -12,
          frontArmA: -104,
          frontForeA: 0,
          swordA: 90,
          backArmA: 46,
          backForeA: -22,
          frontLegA: 30,
          backLegA: -36
        },
        {
          u: 0.24,
          py: 1.0,
          torsoRot: -12,
          headRot: 6,
          frontArmA: -116,
          frontForeA: -6,
          swordA: 88,
          backArmA: 64,
          backForeA: -12,
          frontLegA: 24,
          backLegA: -28
        },
        {
          u: 0.64,
          py: 1.5,
          torsoRot: -6,
          headRot: 4,
          frontArmA: -98,
          frontForeA: -12,
          swordA: 94,
          backArmA: 34,
          backForeA: -26,
          frontLegA: 18,
          backLegA: -20
        },
        {
          u: 1.0,
          py: 1.6,
          torsoRot: -1.0,
          headRot: 1.0,
          frontArmA: -14,
          frontForeA: -28,
          swordA: 122,
          backArmA: -22,
          backForeA: -46,
          frontLegA: 9,
          backLegA: -10
        }
      ],
      u,
      base
    )
    base.capeA = 70
    base.wave = 28
    if (u <= 0.72) {
      base.slashMode = 5
      base.slashProgress = u / 0.72
    }
    return base
  }
  if (state === 'ult') {
    applySampledKeyframes(
      [
        {
          u: 0.0,
          py: 2.0,
          torsoRot: 4,
          headRot: -4,
          frontArmA: -46,
          frontForeA: -44,
          swordA: 46,
          backArmA: -36,
          backForeA: -54,
          frontLegA: 12,
          backLegA: -14
        },
        {
          u: 0.28,
          py: 3.5,
          torsoRot: -8,
          headRot: 4,
          frontArmA: -158,
          frontForeA: -10,
          swordA: 78,
          backArmA: -122,
          backForeA: -22,
          frontLegA: 16,
          backLegA: -18
        },
        {
          u: 0.46,
          py: -4.0,
          torsoRot: -14,
          headRot: 8,
          frontArmA: -172,
          frontForeA: -4,
          swordA: 86,
          backArmA: 56,
          backForeA: -16,
          frontLegA: 22,
          backLegA: -24
        },
        {
          u: 0.78,
          py: 0.5,
          torsoRot: -8,
          headRot: 4,
          frontArmA: -164,
          frontForeA: -6,
          swordA: 84,
          backArmA: 40,
          backForeA: -22,
          frontLegA: 16,
          backLegA: -18
        },
        {
          u: 1.0,
          py: 1.6,
          torsoRot: -1.0,
          headRot: 1.0,
          frontArmA: -14,
          frontForeA: -28,
          swordA: 122,
          backArmA: -22,
          backForeA: -46,
          frontLegA: 9,
          backLegA: -10
        }
      ],
      u,
      base
    )
    base.invulnAura = u <= 0.72 ? 1 : 0
    base.capeA = u < 0.32 ? 20 : 76
    base.wave = u < 0.32 ? 12 : 32
    if (u >= 0.32 && u <= 0.88) {
      base.slashMode = 6
      base.slashProgress = (u - 0.32) / 0.56
    }
    return base
  }
  if (state === 'hurt' || state === 'defeat') {
    applySampledKeyframes(
      [
        {
          u: 0.0,
          py: 0,
          torsoRot: -10,
          headRot: 10,
          frontArmA: 10,
          swordA: 50,
          backArmA: -40,
          frontLegA: 14,
          backLegA: -14
        },
        {
          u: 0.18,
          py: -3,
          torsoRot: -24,
          headRot: 18,
          frontArmA: -42,
          frontForeA: -16,
          swordA: 34,
          backArmA: 48,
          backForeA: 14,
          frontLegA: 24,
          backLegA: -28
        },
        {
          u: 0.55,
          py: 2,
          torsoRot: -16,
          headRot: 12,
          frontArmA: -20,
          frontForeA: -12,
          swordA: 42,
          backArmA: 28,
          backForeA: 8,
          frontLegA: 18,
          backLegA: -20
        },
        {
          u: 1.0,
          py: 1.6,
          torsoRot: -1.0,
          headRot: 1.0,
          frontArmA: 10,
          frontForeA: -12,
          swordA: 122,
          backArmA: -22,
          backForeA: -46,
          frontLegA: 9,
          backLegA: -10
        }
      ],
      u,
      base
    )
    base.capeA = -16
    base.wave = -12
    return base
  }
  return base
}
function addAquilaFavonia(
  w: PrimWriter,
  handFrame: FrameTransform,
  windGlow: boolean,
  alphaMul: number
): void {
  if (alphaMul <= 0.02) return
  const a = clamp01(alphaMul)
  if (windGlow) {
    w(handFrame, PRIM_IMG.RECT, 22, 0, 38, 12.0, 0, PAL.slashMain, 0.34 * a, true)
  }
  w(handFrame, PRIM_IMG.RECT, 21.0, 0, 33.5, 7.6, 0, PAL.ink, a)
  w(handFrame, PRIM_IMG.RECT, 20.6, 0, 30.8, 5.2, 0, PAL.swordMid, a)
  w(handFrame, PRIM_IMG.RECT, 38.2, 0, 4.4, 5.6, 0, PAL.ink, a)
  w(handFrame, PRIM_IMG.RECT, 37.8, 0, 3.0, 3.8, 0, PAL.swordHi, a)
  w(handFrame, PRIM_IMG.RECT, 21.0, -1.6, 30.0, 1.6, 0, PAL.swordHi, a)
  w(handFrame, PRIM_IMG.RECT, 20.0, 0.6, 26.0, 1.8, 0, PAL.swordTeal, a)

  w(handFrame, PRIM_IMG.RECT, 3.4, 0, 5.2, 13.6, 0, PAL.ink, a)
  w(handFrame, PRIM_IMG.RECT, 3.4, 0, 3.4, 11.4, 0, PAL.goldMid, a)
  w(handFrame, PRIM_IMG.RECT, 4.6, -4.6, 4.6, 2.8, -22, PAL.goldHi, a)
  w(handFrame, PRIM_IMG.RECT, 4.6, 4.6, 4.6, 2.8, 22, PAL.goldHi, a)
  w(handFrame, PRIM_IMG.RECT, 3.8, 0, 3.4, 3.4, 45, PAL.visionGlow, a)

  w(handFrame, PRIM_IMG.RECT, -5.4, 0, 11.4, 3.6, 0, PAL.ink, a)
  w(handFrame, PRIM_IMG.RECT, -5.4, 0, 9.4, 2.0, 0, PAL.capeDark, a)
  w(handFrame, PRIM_IMG.RECT, -10.8, 0, 3.4, 3.4, 45, PAL.ink, a)
  w(handFrame, PRIM_IMG.RECT, -10.8, 0, 2.2, 2.2, 45, PAL.goldHi, a)

  if (a > 0.04 && a < 0.96) {
    const dissolve = Math.sin(a * Math.PI)
    const drift = (1 - a) * 14
    w(
      handFrame,
      PRIM_IMG.RECT,
      12,
      -4 - drift * 0.6,
      4.0,
      4.0,
      45,
      PAL.slashCore,
      dissolve * 0.95,
      true
    )
    w(
      handFrame,
      PRIM_IMG.RECT,
      23,
      5 + drift * 0.5,
      3.6,
      3.6,
      45,
      PAL.slashMain,
      dissolve * 0.9,
      true
    )
    w(
      handFrame,
      PRIM_IMG.RECT,
      34,
      -5 - drift * 0.7,
      4.4,
      4.4,
      45,
      PAL.goldHi,
      dissolve * 0.92,
      true
    )
  }
}
function buildJeanPrims(
  out: RigBox[],
  startIdx: number,
  originX: number,
  originY: number,
  facing: 1 | -1,
  scale: number,
  pose: CommonRigPose,
  windActive: boolean,
  worldTime: number,
  weaponAlpha: number,
  overrideColor: Rgba | undefined,
  alphaMul: number
): number {
  const countRef = { n: startIdx }
  const w: PrimWriter = (frame, img, cx, cy, pw, ph, rotDeg, col, alpha = 1, isFx = false) => {
    emitPrimWithContext(
      out,
      countRef,
      originX,
      originY,
      facing,
      scale,
      frame,
      img,
      cx,
      cy,
      pw,
      ph,
      rotDeg,
      col,
      alpha,
      overrideColor,
      alphaMul,
      isFx
    )
  }

  const root: FrameTransform = { x: pose.px, y: pose.py, rot: 0 }
  const pelvis = childFrame(root, 0, -28, pose.pelvisRot)
  const torso = childFrame(pelvis, 0, -3.5, pose.torsoRot)
  const head = childFrame(torso, 1, -20.2, pose.headRot)

  const capeTop = childFrame(torso, -7.2, -16.8, pose.capeA)
  const capeBot = childFrame(capeTop, -0.5, 19.0, pose.capeB)
  w(capeTop, PRIM_IMG.RECT, -2.0, 9.6, 13.8, 22.8, 8, PAL.ink)
  w(capeTop, PRIM_IMG.RECT, -2.0, 9.6, 11.0, 20.0, 8, PAL.capeDark)
  w(capeTop, PRIM_IMG.RECT, -0.2, 9.6, 5.0, 18.8, 8, PAL.capeMid)
  w(capeBot, PRIM_IMG.RECT, -2.8, 10.2, 15.6, 21.4, 6, PAL.ink)
  w(capeBot, PRIM_IMG.RECT, -2.8, 10.2, 12.6, 18.6, 6, PAL.capeMid)
  w(capeBot, PRIM_IMG.RECT, -1.0, 9.8, 4.6, 16.8, 6, PAL.capeHi)
  w(capeBot, PRIM_IMG.RECT, -3.0, 16.8, 12.0, 2.4, 6, PAL.goldMid)
  w(capeBot, PRIM_IMG.RECT, -2.6, 11.4, 3.8, 3.8, 51, PAL.goldHi)

  const bSh = childFrame(torso, 5.0, -17.0, pose.backArmA)
  const bEl = childFrame(bSh, 0, 9.5, pose.backForeA)
  w(bSh, PRIM_IMG.RECT, 0.2, 4.2, 8.8, 12.4, 0, PAL.ink)
  w(bSh, PRIM_IMG.RECT, 0.2, 4.2, 6.4, 10.2, 0, PAL.bodiceShade)
  w(bEl, PRIM_IMG.RECT, 0, 4.0, 7.6, 12.0, 0, PAL.ink)
  w(bEl, PRIM_IMG.RECT, 0, 4.0, 5.4, 9.8, 0, PAL.glove)
  w(bEl, PRIM_IMG.RECT, 0, 9.4, 5.2, 4.6, 0, PAL.ink)
  w(bEl, PRIM_IMG.RECT, 0, 9.4, 3.4, 3.0, 0, PAL.glove)
  if (pose.aux1 > 0.22) {
    const ba = pose.aux1
    w(bEl, PRIM_IMG.ELLIPSE, 2, 14, 12 * ba, 12 * ba, 0, PAL.slashMain, ba * 0.28, true)
    w(bEl, PRIM_IMG.RECT, 4, 16, 4.2, 4.2, 45 + worldTime * 120, PAL.slashCore, ba * 0.92, true)
    w(bEl, PRIM_IMG.RECT, -3, 19, 3.0, 3.0, 45 - worldTime * 90, PAL.slashMain, ba * 0.85, true)
  }

  const bHip = childFrame(pelvis, 2.2, 3.5, pose.backLegA)
  const bKnee = childFrame(bHip, 0, 11, pose.backKneeA)
  w(bHip, PRIM_IMG.RECT, 0, 5.5, 9.0, 14.2, 0, PAL.ink)
  w(bHip, PRIM_IMG.RECT, 0, 5.5, 6.8, 12.0, 0, PAL.pantsShade)
  w(bKnee, PRIM_IMG.RECT, 0, 5.8, 9.0, 13.2, 0, PAL.ink)
  w(bKnee, PRIM_IMG.RECT, 0, 5.8, 6.8, 11.0, 0, PAL.bootDark)
  w(bKnee, PRIM_IMG.RECT, 0, 1.8, 7.0, 2.0, 0, PAL.goldDark)
  w(bKnee, PRIM_IMG.RECT, 2.0, 12.2, 11.4, 5.6, 0, PAL.ink)
  w(bKnee, PRIM_IMG.RECT, 2.0, 12.2, 9.2, 3.6, 0, PAL.bootDark)

  const fHip = childFrame(pelvis, -2.2, 3.5, pose.frontLegA)
  const fKnee = childFrame(fHip, 0, 11, pose.frontKneeA)
  w(fHip, PRIM_IMG.RECT, 0, 5.5, 9.4, 14.2, 0, PAL.ink)
  w(fHip, PRIM_IMG.RECT, 0, 5.5, 7.2, 12.0, 0, PAL.pants)
  w(fKnee, PRIM_IMG.RECT, 0, 5.8, 9.4, 13.2, 0, PAL.ink)
  w(fKnee, PRIM_IMG.RECT, 0, 5.8, 7.2, 11.0, 0, PAL.boot)
  w(fKnee, PRIM_IMG.RECT, 0, 1.8, 7.4, 2.2, 0, PAL.goldMid)
  w(fKnee, PRIM_IMG.RECT, 2.2, 12.2, 12.0, 5.8, 0, PAL.ink)
  w(fKnee, PRIM_IMG.RECT, 2.2, 12.2, 9.8, 3.8, 0, PAL.boot)
  w(fKnee, PRIM_IMG.RECT, 5.8, 11.8, 3.6, 2.6, -12, PAL.goldMid)
  w(pelvis, PRIM_IMG.RECT, 0, 2.8, 22.4, 11.6, 0, PAL.ink)
  w(pelvis, PRIM_IMG.RECT, 0, 2.8, 19.6, 9.0, 0, PAL.pants)
  w(pelvis, PRIM_IMG.RECT, -7.2, 6.2, 10.6, 13.4, 14, PAL.ink)
  w(pelvis, PRIM_IMG.RECT, -7.2, 6.2, 8.2, 11.0, 14, PAL.capeMid)
  w(pelvis, PRIM_IMG.RECT, -6.8, 10.2, 8.0, 2.0, 14, PAL.goldMid)
  w(pelvis, PRIM_IMG.RECT, 7.0, 5.4, 10.0, 12.0, -14, PAL.ink)
  w(pelvis, PRIM_IMG.RECT, 7.0, 5.4, 7.6, 9.6, -14, PAL.bodice)
  w(pelvis, PRIM_IMG.RECT, 6.8, 9.0, 7.4, 2.0, -14, PAL.goldMid)
  w(pelvis, PRIM_IMG.RECT, 0, -1.0, 23.2, 5.0, 0, PAL.ink)
  w(pelvis, PRIM_IMG.RECT, 0, -1.0, 20.6, 2.8, 0, PAL.vest)
  w(pelvis, PRIM_IMG.RECT, 1.4, -1.0, 4.6, 3.8, 0, PAL.goldHi)
  w(pelvis, PRIM_IMG.ELLIPSE, 7.6, 1.0, 8.2, 8.2, 0, PAL.ink)
  w(pelvis, PRIM_IMG.ELLIPSE, 7.6, 1.0, 6.6, 6.6, 0, PAL.goldHi)
  w(pelvis, PRIM_IMG.ELLIPSE, 7.6, 1.0, 4.4, 4.4, 0, PAL.visionGlow)
  w(pelvis, PRIM_IMG.ELLIPSE, 7.0, 0.3, 1.7, 1.7, 0, PAL.visionCore)

  w(torso, PRIM_IMG.RECT, 0, -10.2, 22.8, 23.8, 0, PAL.ink)
  w(torso, PRIM_IMG.RECT, 0, -10.2, 19.8, 21.0, 0, PAL.bodice)
  w(torso, PRIM_IMG.RECT, 0, -9.2, 13.6, 12.2, 0, PAL.vest)
  w(torso, PRIM_IMG.RECT, 0.8, -11.4, 6.2, 11.4, 0, PAL.bodice)
  w(torso, PRIM_IMG.RECT, 0.8, -12.6, 3.6, 3.6, 45, PAL.goldHi)
  w(torso, PRIM_IMG.RECT, -6.8, -14.8, 7.6, 11.2, 4, PAL.capeMid)
  w(torso, PRIM_IMG.RECT, 6.8, -14.8, 7.2, 11.2, -4, PAL.capeMid)
  w(torso, PRIM_IMG.RECT, 0.8, -23.0, 10.6, 8.0, 0, PAL.ink)
  w(torso, PRIM_IMG.RECT, 0.8, -23.0, 7.8, 6.0, 0, PAL.skinShade)
  w(torso, PRIM_IMG.RECT, 0.4, -20.4, 18.6, 5.8, 0, PAL.ink)
  w(torso, PRIM_IMG.RECT, 0.4, -20.4, 16.0, 3.6, 0, PAL.capeMid)
  w(torso, PRIM_IMG.RECT, 0.4, -18.8, 16.0, 1.6, 0, PAL.goldMid)

  const hw = pose.wave
  const ptRoot = childFrame(head, -11.2, -23.0, 26 + hw * 0.45)
  const ptMid = childFrame(ptRoot, -1.8, 13.8, 12 + hw * 0.28)
  w(ptRoot, PRIM_IMG.RECT, 0, 7.2, 10.4, 17.6, 0, PAL.ink)
  w(ptRoot, PRIM_IMG.RECT, 0, 7.2, 7.8, 15.0, 0, PAL.hairMid)
  w(ptRoot, PRIM_IMG.RECT, 1.6, 6.6, 2.8, 13.4, 0, PAL.hairHi)
  w(ptMid, PRIM_IMG.RECT, -0.4, 7.8, 11.2, 16.8, 0, PAL.ink)
  w(ptMid, PRIM_IMG.RECT, -0.4, 7.8, 8.4, 14.2, 0, PAL.hairDark)
  w(ptMid, PRIM_IMG.RECT, 1.2, 7.2, 3.6, 13.0, 0, PAL.hairMid)
  w(head, PRIM_IMG.RECT, -11.6, -24.2, 8.6, 5.6, -18, PAL.ink)
  w(head, PRIM_IMG.RECT, -11.6, -24.2, 6.4, 3.6, -18, PAL.ribbon)
  w(head, PRIM_IMG.RECT, -11.6, -24.2, 2.4, 2.4, 45, PAL.goldHi)

  w(head, PRIM_IMG.RECT, 1.2, -14.8, 24.0, 22.8, -2, PAL.ink)
  w(head, PRIM_IMG.RECT, 1.4, -14.8, 20.8, 19.6, -2, PAL.skin)
  w(head, PRIM_IMG.RECT, -5.4, -14.2, 7.4, 18.4, -2, PAL.skinShade)
  w(head, PRIM_IMG.RECT, -0.4, -9.0, 3.4, 1.5, 0, PAL.blush, 0.42)
  w(head, PRIM_IMG.RECT, 10.0, -9.0, 2.8, 1.5, 0, PAL.blush, 0.42)
  w(head, PRIM_IMG.RECT, 1.4, -13.2, 5.4, 5.8, 0, PAL.eyeWhite)
  w(head, PRIM_IMG.RECT, 1.8, -13.8, 4.0, 3.2, 0, PAL.eyeDeep)
  w(head, PRIM_IMG.RECT, 1.8, -11.6, 4.0, 2.2, 0, PAL.eyeMid)
  w(head, PRIM_IMG.RECT, 2.4, -14.2, 1.6, 1.6, 0, PAL.white)
  w(head, PRIM_IMG.RECT, 1.8, -10.8, 2.6, 1.1, 0, PAL.eyeGlow, 0.9)
  w(head, PRIM_IMG.RECT, 1.3, -16.2, 6.2, 1.8, 2, PAL.ink)
  w(head, PRIM_IMG.RECT, 9.0, -13.2, 4.6, 5.6, 0, PAL.eyeWhite)
  w(head, PRIM_IMG.RECT, 8.8, -13.8, 3.6, 3.0, 0, PAL.eyeDeep)
  w(head, PRIM_IMG.RECT, 8.8, -11.6, 3.6, 2.2, 0, PAL.eyeMid)
  w(head, PRIM_IMG.RECT, 9.2, -14.2, 1.4, 1.4, 0, PAL.white)
  w(head, PRIM_IMG.RECT, 8.8, -10.8, 2.4, 1.1, 0, PAL.eyeGlow, 0.9)
  w(head, PRIM_IMG.RECT, 9.0, -16.2, 5.2, 1.8, -2, PAL.ink)
  w(head, PRIM_IMG.RECT, 1.4, -18.4, 5.0, 1.2, 5, PAL.brow)
  w(head, PRIM_IMG.RECT, 9.0, -18.4, 4.2, 1.2, -5, PAL.brow)
  w(head, PRIM_IMG.RECT, 5.8, -8.2, 3.4, 1.2, -4, PAL.ink, 0.8)
  w(head, PRIM_IMG.RECT, 0.4, -25.2, 24.4, 8.8, -2, PAL.ink)
  w(head, PRIM_IMG.RECT, 0.4, -25.2, 21.6, 6.4, -2, PAL.hairMid)
  w(head, PRIM_IMG.RECT, 1.4, -26.8, 17.6, 2.2, -2, PAL.hairHi)
  w(head, PRIM_IMG.RECT, -4.2, -25.0, 3.0, 3.0, 45, PAL.hairDark)
  w(head, PRIM_IMG.RECT, 0.8, -25.2, 3.0, 3.0, 45, PAL.hairHi)
  w(head, PRIM_IMG.RECT, 5.8, -25.4, 3.0, 3.0, 45, PAL.hairDark)
  w(head, PRIM_IMG.RECT, -1.8, -20.6, 15.8, 5.6, -14, PAL.ink)
  w(head, PRIM_IMG.RECT, -1.8, -20.6, 13.6, 3.8, -14, PAL.hairMid)
  w(head, PRIM_IMG.RECT, -2.6, -21.4, 10.6, 1.4, -14, PAL.hairHi)
  w(head, PRIM_IMG.RECT, 8.4, -20.8, 8.8, 5.2, 16, PAL.ink)
  w(head, PRIM_IMG.RECT, 8.4, -20.8, 6.8, 3.4, 16, PAL.hairMid)
  w(head, PRIM_IMG.RECT, -8.4, -11.4, 5.4, 18.6, 4, PAL.ink)
  w(head, PRIM_IMG.RECT, -8.4, -11.4, 3.4, 16.4, 4, PAL.hairMid)
  w(head, PRIM_IMG.RECT, 12.6, -12.4, 4.4, 16.4, -5, PAL.ink)
  w(head, PRIM_IMG.RECT, 12.6, -12.4, 2.4, 14.4, -5, PAL.hairMid)

  const fSh = childFrame(torso, -4.4, -17.0, pose.frontArmA)
  const fEl = childFrame(fSh, 0, 9.5, pose.frontForeA)
  const fHand = childFrame(fEl, 0, 8.5, pose.swordA)
  w(fSh, PRIM_IMG.RECT, -0.2, 4.2, 9.2, 12.4, 0, PAL.ink)
  w(fSh, PRIM_IMG.RECT, -0.2, 4.2, 6.8, 10.2, 0, PAL.bodice)
  w(fSh, PRIM_IMG.RECT, -0.8, -0.8, 13.0, 8.4, 10, PAL.ink)
  w(fSh, PRIM_IMG.RECT, -0.8, -0.6, 10.4, 6.0, 10, PAL.capeMid)
  w(fSh, PRIM_IMG.RECT, -1.0, -2.4, 10.6, 2.2, 10, PAL.goldMid)
  w(fEl, PRIM_IMG.RECT, 0, 4.0, 8.0, 12.0, 0, PAL.ink)
  w(fEl, PRIM_IMG.RECT, 0, 4.0, 5.8, 9.8, 0, PAL.glove)
  w(fEl, PRIM_IMG.RECT, 0, 2.2, 6.0, 2.0, 0, PAL.goldMid)
  if (weaponAlpha > 0.02) {
    addAquilaFavonia(w, fHand, windActive, weaponAlpha)
  }
  const fOff = weaponAlpha > 0.02 ? -2.8 : 0
  w(fHand, PRIM_IMG.RECT, fOff, 0, 6.2, 5.8, 0, PAL.ink)
  w(fHand, PRIM_IMG.RECT, fOff, 0, 4.2, 3.8, 0, PAL.glove)
  if (pose.slashMode > 0) {
    const sp = clamp01(pose.slashProgress)
    const fade = sp < 0.2 ? sp / 0.2 : 1 - (sp - 0.2) / 0.8
    const fxOrigin = childFrame(torso, 14, -8, 0)
    if (pose.slashMode === 1 || pose.slashMode === 2) {
      const dir = pose.slashMode === 1 ? 1 : -1
      for (let i = 0; i < 6; i++) {
        const ang = (-54 + i * 20 + sp * 32) * dir
        const f = childFrame(fxOrigin, 2, 0, ang)
        w(
          f,
          PRIM_IMG.RECT,
          36,
          0,
          17 - i * 1.2,
          5.6 - i * 0.4,
          78 * dir,
          PAL.slashMain,
          fade * 0.78,
          true
        )
        w(f, PRIM_IMG.RECT, 38, 0, 13 - i * 1.0, 2.6, 78 * dir, PAL.slashCore, fade * 0.94, true)
      }
    } else if (pose.slashMode === 3) {
      const vOrigin = childFrame(root, pose.px + 42, pose.py - 16, 0)
      for (let i = 0; i < 4; i++) {
        const yOff = -i * 14 - sp * 22
        const vw = 34 - i * 4
        const tilt = i % 2 === 0 ? 12 : -12
        w(vOrigin, PRIM_IMG.RECT, 0, yOff, vw, 5.2, tilt, PAL.slashMain, fade * 0.82, true)
        w(vOrigin, PRIM_IMG.RECT, 0, yOff, vw * 0.72, 2.4, tilt, PAL.slashCore, fade * 0.95, true)
      }
    } else if (pose.slashMode === 4) {
      const tipOrigin = childFrame(torso, 44, -10, 0)
      const pull = 1 - sp
      w(tipOrigin, PRIM_IMG.ELLIPSE, 0, 0, 28 + sp * 14, 28 + sp * 14, 0, PAL.slashMain, 0.28, true)
      for (let i = 0; i < 6; i++) {
        const f = childFrame(tipOrigin, 0, 0, i * 60 + sp * 360)
        w(f, PRIM_IMG.RECT, 12 + pull * 28, 0, 12, 3.6, 0, PAL.slashMain, 0.82, true)
        w(f, PRIM_IMG.RECT, 10 + pull * 24, 0, 8, 1.8, 0, PAL.slashCore, 0.96, true)
      }
    } else if (pose.slashMode === 5) {
      const gOrigin = childFrame(torso, 28, -10, 0)
      const dist = 16 + sp * 96
      w(
        gOrigin,
        PRIM_IMG.RECT,
        dist * 0.55,
        0,
        dist * 1.15,
        22 * fade + 6,
        0,
        PAL.slashEdge,
        fade * 0.74,
        true
      )
      w(
        gOrigin,
        PRIM_IMG.RECT,
        dist * 0.65,
        0,
        dist * 0.95,
        11 * fade + 3,
        0,
        PAL.slashMain,
        fade * 0.9,
        true
      )
      w(gOrigin, PRIM_IMG.RECT, dist * 0.72, 0, dist * 0.75, 4.2, 0, PAL.white, fade * 0.98, true)
      w(gOrigin, PRIM_IMG.RECT, dist, 0, 12, 42 * fade + 8, 0, PAL.slashCore, fade * 0.92, true)
    } else if (pose.slashMode === 6) {
      const qOrigin = childFrame(root, pose.px, pose.py - 32, 0)
      const rad = 28 + sp * 92
      w(qOrigin, PRIM_IMG.ELLIPSE, 0, 0, rad * 2.0, rad * 1.6, 0, PAL.slashMain, fade * 0.26, true)
      for (let i = 0; i < 8; i++) {
        const f = childFrame(qOrigin, 0, 0, i * 45 + sp * 70)
        w(f, PRIM_IMG.RECT, rad, 0, 8, 18, 0, PAL.slashMain, fade * 0.86, true)
        w(f, PRIM_IMG.RECT, rad - 2, 0, 3.6, 13, 0, PAL.slashCore, fade * 0.96, true)
      }
    }
  }
  return countRef.n
}

export function renderJeanRig(
  out: RigBox[],
  startIdx: number,
  p: PlayerState,
  _heroProto: HeroProto,
  _behavior: HeroCombatBehavior,
  moveDef: MoveBalanceDef,
  effTime: number,
  worldTime: number
): number {
  const windActive =
    p.actionState === 'a3' ||
    p.actionState === 'skill_hold' ||
    p.actionState === 'skill_blast' ||
    p.actionState === 'ult'
  const weaponAlpha = getRuntimeNum(p, 'weaponAlpha', p.actionState === 'idle' ? 0 : 1)
  return finalizeRigWithTrailsAndHurt(
    out,
    startIdx,
    p,
    PAL.afterimage,
    (count, footX, footY, facing, state, t, dur, overrideColor, alphaMul) => {
      const st =
        state === 'jump' || (!p.grounded && (state === 'idle' || state === 'run')) ? 'jump' : state
      const pose = getJeanPose(st, t, dur, weaponAlpha, p.vy)
      return buildJeanPrims(
        out,
        count,
        footX,
        footY,
        facing,
        HERO_RIG_SCALE,
        pose,
        windActive,
        worldTime,
        weaponAlpha,
        overrideColor,
        alphaMul
      )
    },
    effTime,
    moveDef.duration
  )
}
