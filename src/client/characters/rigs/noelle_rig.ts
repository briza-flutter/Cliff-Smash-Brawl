/**
 * 诺艾尔 (Q版) 图元骨骼渲染器（1:1 还原 previews/q (2).html）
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
  ink: [23, 20, 26] as Rgb,
  skin: [253, 230, 212] as Rgb,
  skinShade: [230, 192, 164] as Rgb,
  blush: [245, 152, 157] as Rgb,
  hairDark: [158, 149, 166] as Rgb,
  hairMid: [213, 205, 219] as Rgb,
  hairHi: [244, 240, 247] as Rgb,
  brow: [125, 116, 133] as Rgb,
  eyeDeep: [92, 82, 51] as Rgb,
  eyeMid: [154, 140, 88] as Rgb,
  eyeGlow: [229, 216, 158] as Rgb,
  eyeWhite: [251, 248, 246] as Rgb,
  roseDark: [136, 19, 38] as Rgb,
  roseMid: [220, 38, 62] as Rgb,
  roseHi: [253, 164, 175] as Rgb,
  dressDark: [27, 26, 36] as Rgb,
  dressMid: [42, 40, 54] as Rgb,
  lace: [248, 250, 252] as Rgb,
  laceShade: [219, 227, 238] as Rgb,
  armorDark: [100, 116, 139] as Rgb,
  armorMid: [203, 213, 225] as Rgb,
  armorHi: [241, 245, 249] as Rgb,
  glove: [34, 32, 43] as Rgb,
  boot: [30, 28, 38] as Rgb,
  goldDark: [161, 98, 7] as Rgb,
  goldMid: [234, 179, 8] as Rgb,
  goldHi: [254, 240, 138] as Rgb,
  visionGlow: [245, 158, 11] as Rgb,
  visionCore: [254, 249, 195] as Rgb,
  swordMid: [203, 213, 225] as Rgb,
  swordHi: [248, 250, 252] as Rgb,
  geoMain: [245, 158, 11] as Rgb,
  geoMid: [250, 204, 21] as Rgb,
  geoCore: [254, 249, 195] as Rgb,
  slashGray: [226, 232, 240] as Rgb,
  afterimage: [253, 224, 71] as Rgb,
  white: [255, 255, 255] as Rgb
} as const

function getNoellePose(
  state: string,
  t: number,
  dur: number,
  weaponAlpha: number,
  vy: number
): CommonRigPose {
  const u = clamp01(t / Math.max(0.01, dur))
  const base = createDefaultRigPose()
  base.capeA = 12
  base.capeB = 10
  base.backLegA = -8
  base.backKneeA = 8
  base.frontLegA = 8
  base.frontKneeA = -8
  base.backArmA = -18
  base.backForeA = -68
  base.frontArmA = 12
  base.frontForeA = -14
  base.swordA = -22

  if (state === 'idle') {
    const w = Math.sin(u * Math.PI * 2)
    const w2 = Math.cos(u * Math.PI * 2)
    const bow = Math.pow(Math.max(0, Math.sin(u * Math.PI * 2 - 0.7)), 2)
    base.py = 1.6 + w * 0.45 + bow * 0.8
    base.torsoRot = 1.0 + w * 0.8 + bow * 8.0
    base.headRot = -1.0 - w * 0.6 + bow * 6.0
    base.wave = w2 * 4.0 + bow * 5.0
    base.capeA = 12 + w2 * 3.5 + bow * 6.0
    base.capeB = 10 + w * 4.0
    base.frontLegA = 8 + w * 0.5
    base.frontKneeA = -(8 + w * 0.5)
    base.backLegA = -(9 + w * 0.5)
    base.backKneeA = 9 + w * 0.5
    const wp = clamp01(weaponAlpha)
    base.frontArmA = lerp(12 + w * 1.4 + bow * 4, -22 + w * 1.2 - bow * 6, wp)
    base.frontForeA = lerp(-14 + w * 1.0 + bow * 6, -44 + w * 1.0, wp)
    base.swordA = -22 - w * 1.2
    base.backArmA = -18 - bow * 24
    base.backForeA = -68 - bow * 32
    return base
  }
  if (state === 'run') {
    const c = u * Math.PI * 2
    const s = Math.sin(c)
    const cs = Math.cos(c)
    base.py = -Math.abs(s) * 3.6 + 1.8
    base.pelvisRot = 10 + s * 2.5
    base.torsoRot = 16 + cs * 2.8
    base.headRot = -11 - cs * 1.8
    base.wave = 18 + s * 6
    base.capeA = 56 + s * 10
    base.capeB = 22 + cs * 10
    base.backLegA = -s * 38
    base.backKneeA = Math.max(6, cs * 32 + 16)
    base.frontLegA = s * 38
    base.frontKneeA = Math.max(6, -cs * 32 + 16)
    const wp = clamp01(weaponAlpha)
    base.frontArmA = lerp(24 - s * 26, 48 + s * 6, wp)
    base.frontForeA = lerp(-28, 16, wp)
    base.swordA = 92
    base.backArmA = -28 - s * 22
    base.backForeA = -32
    return base
  }
  if (state === 'jump') {
    const rising = vy < 0
    base.torsoRot = rising ? 10 : -5
    base.headRot = rising ? -7 : 5
    base.wave = rising ? 16 : -14
    base.capeA = rising ? 54 : -16
    base.capeB = rising ? 20 : -12
    base.frontLegA = rising ? -28 : 18
    base.frontKneeA = rising ? 50 : 22
    base.backLegA = rising ? 22 : -16
    base.backKneeA = rising ? 28 : 16
    base.frontArmA = rising ? 32 : 16
    base.frontForeA = 10
    base.swordA = rising ? 84 : 66
    base.backArmA = rising ? -46 : -70
    base.backForeA = -26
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
          frontArmA: 46,
          frontForeA: 14,
          swordA: 96,
          backArmA: -40,
          backForeA: -24,
          frontLegA: 24,
          frontKneeA: 22,
          backLegA: -32,
          backKneeA: 20
        },
        {
          u: 0.2,
          py: 7.5,
          torsoRot: 36,
          headRot: -22,
          frontArmA: 58,
          frontForeA: 12,
          swordA: 98,
          backArmA: -54,
          backForeA: -18,
          frontLegA: 46,
          frontKneeA: 18,
          backLegA: -52,
          backKneeA: 24
        },
        {
          u: 0.64,
          py: 7.0,
          torsoRot: 34,
          headRot: -20,
          frontArmA: 54,
          frontForeA: 12,
          swordA: 96,
          backArmA: -50,
          backForeA: -20,
          frontLegA: 40,
          frontKneeA: 18,
          backLegA: -46,
          backKneeA: 22
        },
        {
          u: 1.0,
          py: 1.6,
          torsoRot: 1.0,
          headRot: -1.0,
          frontArmA: 12,
          frontForeA: -14,
          swordA: -22,
          backArmA: -18,
          backForeA: -68,
          frontLegA: 8,
          frontKneeA: -8,
          backLegA: -9,
          backKneeA: 9
        }
      ],
      u,
      base
    )
    base.capeA = 76
    base.capeB = 24
    base.wave = 26
    base.invulnAura = u >= 0.06 && u <= 0.72 ? 1 : 0
    return base
  }
  if (state === 'a1') {
    applySampledKeyframes(
      [
        {
          u: 0.0,
          py: 2,
          torsoRot: -16,
          headRot: 8,
          frontArmA: -134,
          frontForeA: -22,
          swordA: -30,
          backArmA: -108,
          backForeA: -24,
          frontLegA: 14,
          backLegA: -18
        },
        {
          u: 0.34,
          py: 2,
          torsoRot: 24,
          headRot: -14,
          frontArmA: -32,
          frontForeA: 6,
          swordA: 82,
          backArmA: -24,
          backForeA: -12,
          frontLegA: 30,
          backLegA: -36
        },
        {
          u: 0.68,
          py: 3,
          torsoRot: 20,
          headRot: -10,
          frontArmA: -18,
          frontForeA: 10,
          swordA: 88,
          backArmA: 12,
          backForeA: -20,
          frontLegA: 24,
          backLegA: -28
        },
        {
          u: 1.0,
          py: 1.6,
          torsoRot: 1.0,
          headRot: -1.0,
          frontArmA: -22,
          frontForeA: -44,
          swordA: -22,
          backArmA: -18,
          backForeA: -68,
          frontLegA: 8,
          backLegA: -9
        }
      ],
      u,
      base
    )
    base.capeA = 44
    base.wave = 14
    if (u >= 0.22 && u <= 0.68) {
      base.slashMode = 1
      base.slashProgress = (u - 0.22) / 0.46
    }
    return base
  }
  if (state === 'a2') {
    applySampledKeyframes(
      [
        {
          u: 0.0,
          py: 4,
          torsoRot: 22,
          headRot: -12,
          frontArmA: 40,
          frontForeA: 10,
          swordA: 72,
          backArmA: 18,
          backForeA: -20,
          frontLegA: 24,
          backLegA: -28
        },
        {
          u: 0.36,
          py: -2,
          torsoRot: -16,
          headRot: 8,
          frontArmA: -140,
          frontForeA: -12,
          swordA: 82,
          backArmA: -124,
          backForeA: -18,
          frontLegA: 22,
          backLegA: -26
        },
        {
          u: 0.68,
          py: 0,
          torsoRot: -10,
          headRot: 6,
          frontArmA: -128,
          frontForeA: -16,
          swordA: 70,
          backArmA: -96,
          backForeA: -28,
          frontLegA: 16,
          backLegA: -18
        },
        {
          u: 1.0,
          py: 1.6,
          torsoRot: 1.0,
          headRot: -1.0,
          frontArmA: -22,
          frontForeA: -44,
          swordA: -22,
          backArmA: -18,
          backForeA: -68,
          frontLegA: 8,
          backLegA: -9
        }
      ],
      u,
      base
    )
    base.capeA = 48
    base.wave = 16
    if (u >= 0.2 && u <= 0.68) {
      base.slashMode = 2
      base.slashProgress = (u - 0.2) / 0.48
    }
    return base
  }
  if (state === 'a3') {
    applySampledKeyframes(
      [
        {
          u: 0.0,
          py: 2,
          torsoRot: -16,
          headRot: 8,
          frontArmA: -144,
          frontForeA: -16,
          swordA: -22,
          backArmA: -134,
          backForeA: -18,
          frontLegA: 12,
          backLegA: -16
        },
        {
          u: 0.24,
          py: -8,
          torsoRot: -22,
          headRot: 12,
          frontArmA: -166,
          frontForeA: -8,
          swordA: 64,
          backArmA: -156,
          backForeA: -10,
          frontLegA: -14,
          backLegA: 18
        },
        {
          u: 0.44,
          py: 6,
          torsoRot: 32,
          headRot: -16,
          frontArmA: -36,
          frontForeA: 10,
          swordA: 82,
          backArmA: -32,
          backForeA: -8,
          frontLegA: 34,
          backLegA: -40
        },
        {
          u: 0.72,
          py: 5,
          torsoRot: 28,
          headRot: -14,
          frontArmA: -34,
          frontForeA: 10,
          swordA: 82,
          backArmA: -28,
          backForeA: -10,
          frontLegA: 30,
          backLegA: -36
        },
        {
          u: 1.0,
          py: 1.6,
          torsoRot: 1.0,
          headRot: -1.0,
          frontArmA: -22,
          frontForeA: -44,
          swordA: -22,
          backArmA: -18,
          backForeA: -68,
          frontLegA: 8,
          backLegA: -9
        }
      ],
      u,
      base
    )
    base.capeA = u < 0.3 ? -10 : 54
    base.wave = u < 0.3 ? -10 : 18
    if (u >= 0.34 && u <= 0.76) {
      base.slashMode = 3
      base.slashProgress = (u - 0.34) / 0.42
    }
    return base
  }
  if (state === 'skill') {
    applySampledKeyframes(
      [
        {
          u: 0.0,
          py: 3,
          torsoRot: 6,
          headRot: -4,
          frontArmA: -38,
          frontForeA: -46,
          swordA: -18,
          backArmA: -36,
          backForeA: -76,
          frontLegA: 14,
          backLegA: -16
        },
        {
          u: 0.24,
          py: 5,
          torsoRot: 12,
          headRot: -8,
          frontArmA: -48,
          frontForeA: -54,
          swordA: -12,
          backArmA: -50,
          backForeA: -84,
          frontLegA: 20,
          backLegA: -22
        },
        {
          u: 0.46,
          py: 0,
          torsoRot: -10,
          headRot: 6,
          frontArmA: -104,
          frontForeA: -12,
          swordA: 64,
          backArmA: 52,
          backForeA: -16,
          frontLegA: 24,
          backLegA: -26
        },
        {
          u: 0.76,
          py: 1,
          torsoRot: -4,
          headRot: 2,
          frontArmA: -74,
          frontForeA: -22,
          swordA: 42,
          backArmA: 28,
          backForeA: -32,
          frontLegA: 16,
          backLegA: -18
        },
        {
          u: 1.0,
          py: 1.6,
          torsoRot: 1.0,
          headRot: -1.0,
          frontArmA: -22,
          frontForeA: -44,
          swordA: -22,
          backArmA: -18,
          backForeA: -68,
          frontLegA: 8,
          backLegA: -9
        }
      ],
      u,
      base
    )
    base.capeA = 56
    base.wave = 18
    if (u >= 0.28 && u <= 0.8) {
      base.slashMode = 4
      base.slashProgress = (u - 0.28) / 0.52
    }
    return base
  }
  if (state === 'ult') {
    applySampledKeyframes(
      [
        {
          u: 0.0,
          py: 2,
          torsoRot: -6,
          headRot: 4,
          frontArmA: -74,
          frontForeA: -34,
          swordA: 14,
          backArmA: -62,
          backForeA: -36,
          frontLegA: 12,
          backLegA: -14
        },
        {
          u: 0.28,
          py: 3,
          torsoRot: -22,
          headRot: 12,
          frontArmA: -142,
          frontForeA: -14,
          swordA: -20,
          backArmA: -124,
          backForeA: -18,
          frontLegA: 18,
          backLegA: -22
        },
        {
          u: 0.46,
          py: 2,
          torsoRot: 30,
          headRot: -16,
          frontArmA: -82,
          frontForeA: 0,
          swordA: 84,
          backArmA: 48,
          backForeA: -16,
          frontLegA: 36,
          backLegA: -44
        },
        {
          u: 0.78,
          py: 2,
          torsoRot: 24,
          headRot: -12,
          frontArmA: -72,
          frontForeA: 4,
          swordA: 86,
          backArmA: 38,
          backForeA: -20,
          frontLegA: 30,
          backLegA: -36
        },
        {
          u: 1.0,
          py: 1.6,
          torsoRot: 1.0,
          headRot: -1.0,
          frontArmA: -22,
          frontForeA: -44,
          swordA: -22,
          backArmA: -18,
          backForeA: -68,
          frontLegA: 8,
          backLegA: -9
        }
      ],
      u,
      base
    )
    base.capeA = u < 0.34 ? 22 : 74
    base.wave = u < 0.34 ? 10 : 28
    base.invulnAura = u <= 0.72 ? 1 : 0
    if (u >= 0.34 && u <= 0.86) {
      base.slashMode = 5
      base.slashProgress = (u - 0.34) / 0.52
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
          swordA: 40,
          backArmA: -40,
          frontLegA: 14,
          backLegA: -14
        },
        {
          u: 0.18,
          py: -3,
          torsoRot: -24,
          headRot: 18,
          frontArmA: -44,
          frontForeA: -16,
          swordA: 34,
          backArmA: 50,
          backForeA: 14,
          frontLegA: 24,
          backLegA: -28
        },
        {
          u: 0.55,
          py: 2,
          torsoRot: -16,
          headRot: 12,
          frontArmA: -22,
          frontForeA: -12,
          swordA: 20,
          backArmA: 30,
          backForeA: 8,
          frontLegA: 18,
          backLegA: -20
        },
        {
          u: 1.0,
          py: 1.6,
          torsoRot: 1.0,
          headRot: -1.0,
          frontArmA: 12,
          frontForeA: -14,
          swordA: -22,
          backArmA: -18,
          backForeA: -68,
          frontLegA: 8,
          backLegA: -9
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
function addNoelleClaymore(
  w: PrimWriter,
  handFrame: FrameTransform,
  giantMode: boolean,
  alphaMul: number
): void {
  if (alphaMul <= 0.02) return
  const a = clamp01(alphaMul)
  w(handFrame, PRIM_IMG.RECT, 22.5, 0, 36.5, 10.6, 0, PAL.ink, a)
  w(handFrame, PRIM_IMG.RECT, 22.0, 0, 33.6, 7.8, 0, PAL.swordMid, a)
  w(handFrame, PRIM_IMG.RECT, 41.0, 0, 4.8, 7.8, 0, PAL.ink, a)
  w(handFrame, PRIM_IMG.RECT, 40.6, 0, 3.2, 5.6, 0, PAL.swordHi, a)
  w(handFrame, PRIM_IMG.RECT, 22.4, -2.4, 33.0, 2.0, 0, PAL.swordHi, a)
  w(handFrame, PRIM_IMG.RECT, 22.0, 0.4, 29.0, 2.2, 0, PAL.goldMid, a)

  if (giantMode) {
    w(handFrame, PRIM_IMG.RECT, 46.0, 0, 82.0, 19.5, 0, PAL.geoMain, 0.38 * a, true)
    w(handFrame, PRIM_IMG.RECT, 45.0, 0, 78.0, 13.6, 0, PAL.geoMid, 0.78 * a, true)
    w(handFrame, PRIM_IMG.RECT, 46.0, -1.6, 74.0, 6.2, 0, PAL.geoCore, 0.94 * a, true)
    w(handFrame, PRIM_IMG.RECT, 85.0, 0, 6.4, 11.0, 0, PAL.geoCore, 0.9 * a, true)
    w(handFrame, PRIM_IMG.RECT, 34, 0, 5.6, 5.6, 45, PAL.white, 0.95 * a, true)
    w(handFrame, PRIM_IMG.RECT, 54, 0, 5.2, 5.2, 45, PAL.white, 0.92 * a, true)
    w(handFrame, PRIM_IMG.RECT, 72, 0, 4.4, 4.4, 45, PAL.white, 0.88 * a, true)
  }

  w(handFrame, PRIM_IMG.RECT, 3.8, 0, 5.8, 15.6, 0, PAL.ink, a)
  w(handFrame, PRIM_IMG.RECT, 3.8, 0, 3.8, 13.4, 0, PAL.goldMid, a)
  w(handFrame, PRIM_IMG.RECT, 4.4, -5.2, 4.2, 3.0, -16, PAL.goldHi, a)
  w(handFrame, PRIM_IMG.RECT, 4.4, 5.2, 4.2, 3.0, 16, PAL.goldHi, a)
  w(handFrame, PRIM_IMG.RECT, 4.0, 0, 3.8, 3.8, 45, giantMode ? PAL.geoCore : PAL.visionGlow, a)

  w(handFrame, PRIM_IMG.RECT, -6.2, 0, 14.0, 4.0, 0, PAL.ink, a)
  w(handFrame, PRIM_IMG.RECT, -6.2, 0, 12.0, 2.2, 0, PAL.dressMid, a)
  w(handFrame, PRIM_IMG.RECT, -13.0, 0, 4.0, 4.0, 45, PAL.ink, a)
  w(handFrame, PRIM_IMG.RECT, -13.0, 0, 2.4, 2.4, 45, PAL.goldHi, a)

  if (a > 0.04 && a < 0.96) {
    const dissolve = Math.sin(a * Math.PI)
    const drift = (1 - a) * 14
    w(
      handFrame,
      PRIM_IMG.RECT,
      12,
      -4 - drift * 0.6,
      4.2,
      4.2,
      45,
      PAL.geoCore,
      dissolve * 0.95,
      true
    )
    w(handFrame, PRIM_IMG.RECT, 24, 5 + drift * 0.5, 3.8, 3.8, 45, PAL.geoMid, dissolve * 0.9, true)
    w(
      handFrame,
      PRIM_IMG.RECT,
      36,
      -6 - drift * 0.8,
      4.6,
      4.6,
      45,
      PAL.white,
      dissolve * 0.92,
      true
    )
  }
}
function buildNoellePrims(
  out: RigBox[],
  startIdx: number,
  originX: number,
  originY: number,
  facing: 1 | -1,
  scale: number,
  pose: CommonRigPose,
  giantMode: boolean,
  shieldActive: boolean,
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

  const ribTop = childFrame(pelvis, -8.5, 0, pose.capeA)
  const ribBot = childFrame(ribTop, -1.5, 13.0, pose.capeB)
  w(ribTop, PRIM_IMG.RECT, -1.8, 6.5, 8.6, 15.6, 12, PAL.ink)
  w(ribTop, PRIM_IMG.RECT, -1.8, 6.5, 6.2, 13.0, 12, PAL.roseDark)
  w(ribBot, PRIM_IMG.RECT, -2.4, 6.5, 9.6, 15.0, 8, PAL.ink)
  w(ribBot, PRIM_IMG.RECT, -2.4, 6.5, 7.0, 12.4, 8, PAL.roseMid)
  w(ribBot, PRIM_IMG.RECT, -2.6, 11.4, 6.6, 1.8, 8, PAL.goldMid)

  const bSh = childFrame(torso, 5.0, -17.0, pose.backArmA)
  const bEl = childFrame(bSh, 0, 9.5, pose.backForeA)
  w(bSh, PRIM_IMG.RECT, 0.2, 4.2, 9.2, 12.6, 0, PAL.ink)
  w(bSh, PRIM_IMG.RECT, 0.2, 4.2, 6.8, 10.4, 0, PAL.laceShade)
  w(bEl, PRIM_IMG.RECT, 0, 4.0, 7.6, 12.0, 0, PAL.ink)
  w(bEl, PRIM_IMG.RECT, 0, 4.0, 5.4, 9.8, 0, PAL.armorDark)
  w(bEl, PRIM_IMG.RECT, 0, 9.4, 5.4, 4.8, 0, PAL.ink)
  w(bEl, PRIM_IMG.RECT, 0, 9.4, 3.6, 3.2, 0, PAL.glove)

  const bHip = childFrame(pelvis, 2.2, 3.5, pose.backLegA)
  const bKnee = childFrame(bHip, 0, 11, pose.backKneeA)
  w(bHip, PRIM_IMG.RECT, 0, 5.5, 9.0, 14.2, 0, PAL.ink)
  w(bHip, PRIM_IMG.RECT, 0, 5.5, 6.8, 12.0, 0, PAL.dressDark)
  w(bKnee, PRIM_IMG.RECT, 0, 5.8, 9.2, 13.2, 0, PAL.ink)
  w(bKnee, PRIM_IMG.RECT, 0, 5.8, 7.0, 11.0, 0, PAL.armorDark)
  w(bKnee, PRIM_IMG.RECT, 0, 1.8, 7.2, 2.0, 0, PAL.goldDark)
  w(bKnee, PRIM_IMG.RECT, 2.0, 12.2, 11.4, 5.6, 0, PAL.ink)
  w(bKnee, PRIM_IMG.RECT, 2.0, 12.2, 9.2, 3.6, 0, PAL.boot)

  const fHip = childFrame(pelvis, -2.2, 3.5, pose.frontLegA)
  const fKnee = childFrame(fHip, 0, 11, pose.frontKneeA)
  w(fHip, PRIM_IMG.RECT, 0, 5.5, 9.4, 14.2, 0, PAL.ink)
  w(fHip, PRIM_IMG.RECT, 0, 5.5, 7.2, 12.0, 0, PAL.dressMid)
  w(fKnee, PRIM_IMG.RECT, 0, 5.8, 9.6, 13.2, 0, PAL.ink)
  w(fKnee, PRIM_IMG.RECT, 0, 5.8, 7.4, 11.0, 0, PAL.armorMid)
  w(fKnee, PRIM_IMG.RECT, 1.4, 1.4, 4.4, 4.4, 45, PAL.goldHi)
  w(fKnee, PRIM_IMG.RECT, 2.2, 12.2, 12.0, 5.8, 0, PAL.ink)
  w(fKnee, PRIM_IMG.RECT, 2.2, 12.2, 9.8, 3.8, 0, PAL.armorHi)
  w(fKnee, PRIM_IMG.RECT, 5.8, 11.8, 3.6, 2.6, -12, PAL.goldMid)
  w(pelvis, PRIM_IMG.RECT, 0, 6.2, 28.4, 15.0, 0, PAL.ink)
  w(pelvis, PRIM_IMG.RECT, 0, 6.2, 25.4, 12.4, 0, PAL.dressMid)
  w(pelvis, PRIM_IMG.RECT, 0, 11.4, 26.8, 3.4, 0, PAL.lace)
  w(pelvis, PRIM_IMG.RECT, -10.8, 6.0, 10.6, 13.8, 16, PAL.ink)
  w(pelvis, PRIM_IMG.RECT, -10.8, 6.0, 8.2, 11.4, 16, PAL.armorMid)
  w(pelvis, PRIM_IMG.RECT, -10.4, 10.2, 8.0, 2.2, 16, PAL.goldMid)
  w(pelvis, PRIM_IMG.RECT, 10.6, 5.6, 10.2, 13.0, -16, PAL.ink)
  w(pelvis, PRIM_IMG.RECT, 10.6, 5.6, 7.8, 10.6, -16, PAL.armorHi)
  w(pelvis, PRIM_IMG.RECT, 10.2, 9.6, 7.6, 2.2, -16, PAL.goldMid)
  w(pelvis, PRIM_IMG.RECT, 1.2, 6.2, 10.2, 12.2, 0, PAL.ink)
  w(pelvis, PRIM_IMG.RECT, 1.2, 6.2, 8.0, 10.2, 0, PAL.lace)
  w(pelvis, PRIM_IMG.RECT, 1.2, 10.0, 7.6, 1.8, 0, PAL.goldMid)
  w(pelvis, PRIM_IMG.RECT, 0, -1.0, 23.4, 5.0, 0, PAL.ink)
  w(pelvis, PRIM_IMG.RECT, 0, -1.0, 20.8, 2.8, 0, PAL.dressDark)
  w(pelvis, PRIM_IMG.RECT, -5.4, -0.4, 7.4, 4.4, -10, PAL.roseMid)
  w(pelvis, PRIM_IMG.ELLIPSE, 7.4, 0.8, 8.2, 8.2, 0, PAL.ink)
  w(pelvis, PRIM_IMG.ELLIPSE, 7.4, 0.8, 6.6, 6.6, 0, PAL.goldHi)
  w(pelvis, PRIM_IMG.ELLIPSE, 7.4, 0.8, 4.4, 4.4, 0, PAL.visionGlow)
  w(pelvis, PRIM_IMG.ELLIPSE, 6.8, 0.1, 1.7, 1.7, 0, PAL.visionCore)

  w(torso, PRIM_IMG.RECT, 0, -10.2, 22.8, 23.8, 0, PAL.ink)
  w(torso, PRIM_IMG.RECT, 0, -10.2, 19.8, 21.0, 0, PAL.dressMid)
  w(torso, PRIM_IMG.RECT, 0.4, -13.0, 19.4, 12.6, 0, PAL.ink)
  w(torso, PRIM_IMG.RECT, 0.4, -13.0, 16.8, 10.2, 0, PAL.armorMid)
  w(torso, PRIM_IMG.RECT, 2.4, -13.4, 11.4, 8.2, 0, PAL.armorHi)
  w(torso, PRIM_IMG.RECT, 0.4, -17.0, 16.6, 2.0, 0, PAL.goldMid)
  w(torso, PRIM_IMG.RECT, 0.4, -8.8, 16.6, 2.0, 0, PAL.goldMid)
  w(torso, PRIM_IMG.ELLIPSE, 2.2, -13.0, 5.8, 5.8, 0, PAL.ink)
  w(torso, PRIM_IMG.ELLIPSE, 2.2, -13.0, 4.2, 4.2, 0, PAL.roseMid)
  w(torso, PRIM_IMG.ELLIPSE, 2.2, -13.0, 1.8, 1.8, 0, PAL.roseHi)
  w(torso, PRIM_IMG.RECT, 0.8, -23.0, 10.6, 8.0, 0, PAL.ink)
  w(torso, PRIM_IMG.RECT, 0.8, -23.0, 7.8, 6.0, 0, PAL.skinShade)
  w(torso, PRIM_IMG.RECT, 0.4, -20.6, 17.6, 5.4, 0, PAL.ink)
  w(torso, PRIM_IMG.RECT, 0.4, -20.6, 15.0, 3.2, 0, PAL.lace)

  const hw = pose.wave
  w(head, PRIM_IMG.RECT, -8.8, -12.6, 13.6, 23.0, 6, PAL.ink)
  w(head, PRIM_IMG.RECT, -8.8, -12.6, 10.8, 20.2, 6, PAL.hairDark)
  w(head, PRIM_IMG.RECT, -11.0, -5.2, 9.8, 11.2, -10 + hw * 0.25, PAL.ink)
  w(head, PRIM_IMG.RECT, -11.0, -5.2, 7.2, 8.6, -10 + hw * 0.25, PAL.hairMid)
  w(head, PRIM_IMG.RECT, 1.2, -14.8, 24.0, 22.8, -2, PAL.ink)
  w(head, PRIM_IMG.RECT, 1.4, -14.8, 20.8, 19.6, -2, PAL.skin)
  w(head, PRIM_IMG.RECT, -5.4, -14.2, 7.4, 18.4, -2, PAL.skinShade)
  w(head, PRIM_IMG.RECT, -0.4, -9.0, 3.4, 1.5, 0, PAL.blush, 0.48)
  w(head, PRIM_IMG.RECT, 10.0, -9.0, 2.8, 1.5, 0, PAL.blush, 0.48)
  w(head, PRIM_IMG.RECT, 1.4, -13.2, 5.4, 5.8, 0, PAL.eyeWhite)
  w(head, PRIM_IMG.RECT, 1.8, -13.8, 4.0, 3.2, 0, PAL.eyeDeep)
  w(head, PRIM_IMG.RECT, 1.8, -11.6, 4.0, 2.2, 0, PAL.eyeMid)
  w(head, PRIM_IMG.RECT, 2.4, -14.2, 1.6, 1.6, 0, PAL.white)
  w(head, PRIM_IMG.RECT, 1.8, -10.8, 2.6, 1.1, 0, PAL.eyeGlow, 0.92)
  w(head, PRIM_IMG.RECT, 1.3, -16.2, 6.2, 1.8, 2, PAL.ink)
  w(head, PRIM_IMG.RECT, 9.0, -13.2, 4.6, 5.6, 0, PAL.eyeWhite)
  w(head, PRIM_IMG.RECT, 8.8, -13.8, 3.6, 3.0, 0, PAL.eyeDeep)
  w(head, PRIM_IMG.RECT, 8.8, -11.6, 3.6, 2.2, 0, PAL.eyeMid)
  w(head, PRIM_IMG.RECT, 9.2, -14.2, 1.4, 1.4, 0, PAL.white)
  w(head, PRIM_IMG.RECT, 8.8, -10.8, 2.4, 1.1, 0, PAL.eyeGlow, 0.92)
  w(head, PRIM_IMG.RECT, 9.0, -16.2, 5.2, 1.8, -2, PAL.ink)
  w(head, PRIM_IMG.RECT, 1.4, -18.4, 5.0, 1.2, 4, PAL.brow)
  w(head, PRIM_IMG.RECT, 9.0, -18.4, 4.2, 1.2, -4, PAL.brow)
  w(head, PRIM_IMG.RECT, 5.8, -8.2, 3.4, 1.2, -6, PAL.ink, 0.8)
  w(head, PRIM_IMG.RECT, 0.8, -25.0, 25.0, 9.6, -2, PAL.ink)
  w(head, PRIM_IMG.RECT, 0.8, -25.0, 22.0, 7.2, -2, PAL.hairMid)
  w(head, PRIM_IMG.RECT, 1.8, -26.4, 17.6, 2.4, -2, PAL.hairHi)
  w(head, PRIM_IMG.RECT, 1.4, -20.6, 21.8, 5.4, -2, PAL.ink)
  w(head, PRIM_IMG.RECT, 1.4, -20.6, 19.6, 3.6, -2, PAL.hairMid)
  w(head, PRIM_IMG.RECT, 2.0, -21.4, 16.4, 1.4, -2, PAL.hairHi)
  w(head, PRIM_IMG.RECT, -2.4, -19.2, 1.2, 2.6, 0, PAL.ink)
  w(head, PRIM_IMG.RECT, 4.4, -19.2, 1.2, 2.6, 0, PAL.ink)
  w(head, PRIM_IMG.RECT, -8.8, -12.8, 6.2, 17.2, 2, PAL.ink)
  w(head, PRIM_IMG.RECT, -8.8, -12.8, 4.2, 15.0, 2, PAL.hairMid)
  w(head, PRIM_IMG.RECT, -7.2, -4.6, 6.2, 5.6, -16, PAL.ink)
  w(head, PRIM_IMG.RECT, -7.2, -4.6, 4.2, 3.8, -16, PAL.hairMid)
  w(head, PRIM_IMG.RECT, -8.6, -15.4, 3.4, 3.4, 45, PAL.hairHi)
  w(head, PRIM_IMG.RECT, -8.6, -11.8, 3.4, 3.4, 45, PAL.hairDark)
  w(head, PRIM_IMG.RECT, -8.6, -8.2, 3.4, 3.4, 45, PAL.hairHi)
  w(head, PRIM_IMG.RECT, 12.6, -13.6, 4.8, 15.4, -4, PAL.ink)
  w(head, PRIM_IMG.RECT, 12.6, -13.6, 2.8, 13.4, -4, PAL.hairMid)

  const hb = childFrame(head, 0.2, -28.6, -3)
  w(hb, PRIM_IMG.RECT, 0, 0, 24.4, 6.2, 0, PAL.ink)
  w(hb, PRIM_IMG.RECT, 0, -0.6, 21.8, 4.0, 0, PAL.lace)
  w(hb, PRIM_IMG.RECT, 0, 1.0, 21.8, 2.2, 0, PAL.dressDark)
  w(hb, PRIM_IMG.ELLIPSE, -8.8, 0.4, 8.6, 8.6, 0, PAL.ink)
  w(hb, PRIM_IMG.ELLIPSE, -8.8, 0.4, 6.6, 6.6, 0, PAL.roseMid)
  w(hb, PRIM_IMG.ELLIPSE, -8.8, 0.4, 3.2, 3.2, 0, PAL.roseHi)
  w(hb, PRIM_IMG.RECT, -4.2, -0.4, 4.0, 4.0, 45, PAL.goldHi)

  const fSh = childFrame(torso, -4.4, -17.0, pose.frontArmA)
  const fEl = childFrame(fSh, 0, 9.5, pose.frontForeA)
  const fHand = childFrame(fEl, 0, 8.5, pose.swordA)
  w(fSh, PRIM_IMG.RECT, -0.2, 4.2, 9.4, 12.6, 0, PAL.ink)
  w(fSh, PRIM_IMG.RECT, -0.2, 4.2, 7.0, 10.4, 0, PAL.lace)
  w(fSh, PRIM_IMG.RECT, -0.8, -0.6, 13.4, 8.8, 10, PAL.ink)
  w(fSh, PRIM_IMG.RECT, -0.8, -0.4, 10.8, 6.4, 10, PAL.armorHi)
  w(fSh, PRIM_IMG.RECT, -1.0, -2.2, 11.0, 2.2, 10, PAL.goldMid)
  w(fSh, PRIM_IMG.RECT, -4.2, -0.6, 3.0, 3.0, 45, PAL.roseMid)
  w(fEl, PRIM_IMG.RECT, 0, 4.0, 8.2, 12.0, 0, PAL.ink)
  w(fEl, PRIM_IMG.RECT, 0, 4.0, 6.0, 9.8, 0, PAL.armorMid)
  w(fEl, PRIM_IMG.RECT, 0, 2.2, 6.2, 2.0, 0, PAL.goldMid)
  if (weaponAlpha > 0.02) {
    addNoelleClaymore(w, fHand, giantMode, weaponAlpha)
  }
  const fOff = weaponAlpha > 0.02 ? -2.8 : 0
  w(fHand, PRIM_IMG.RECT, fOff, 0, 6.2, 5.6, 0, PAL.ink)
  w(fHand, PRIM_IMG.RECT, fOff, 0, 4.2, 3.8, 0, PAL.glove)
  w(fHand, PRIM_IMG.RECT, weaponAlpha > 0.02 ? -2.2 : 0, 0, 2.0, 2.2, 0, PAL.goldMid)
  if (pose.slashMode > 0) {
    const sp = clamp01(pose.slashProgress)
    const fade = sp < 0.22 ? sp / 0.22 : 1 - (sp - 0.22) / 0.78
    const fxOrigin = childFrame(torso, 14, -8, 0)
    const reachScale = giantMode ? 1.65 : 1.0
    const useGeo = giantMode || pose.slashMode >= 4
    const mainCol = useGeo ? PAL.geoMid : PAL.slashGray
    const edgeCol = useGeo ? PAL.geoMain : PAL.goldMid
    const coreCol = useGeo ? PAL.geoCore : PAL.white

    if (pose.slashMode === 1 || pose.slashMode === 2) {
      const dir = pose.slashMode === 1 ? 1 : -1
      const count = giantMode ? 9 : 6
      for (let i = 0; i < count; i++) {
        const ang = (-64 + i * (128 / (count - 1)) + sp * 28) * dir
        const f = childFrame(fxOrigin, 4, 0, ang)
        const r = 42 * reachScale
        w(
          f,
          PRIM_IMG.RECT,
          r,
          0,
          22 * reachScale - i * 1.1,
          8.6 * (giantMode ? 1.35 : 1),
          80 * dir,
          edgeCol,
          fade * 0.8,
          true
        )
        w(
          f,
          PRIM_IMG.RECT,
          r + 2,
          0,
          16 * reachScale - i * 0.8,
          3.8 * (giantMode ? 1.25 : 1),
          80 * dir,
          coreCol,
          fade * 0.96,
          true
        )
      }
    } else if (pose.slashMode === 3) {
      const slamOrigin = childFrame(root, pose.px + 28 * reachScale, 0, 0)
      const spread = (20 + sp * 62) * reachScale
      w(
        slamOrigin,
        PRIM_IMG.RECT,
        0,
        -4,
        spread * 1.4,
        8.0 * fade + 2,
        0,
        edgeCol,
        fade * 0.86,
        true
      )
      w(slamOrigin, PRIM_IMG.RECT, 0, -5, spread * 0.9, 3.8, 0, coreCol, fade * 0.96, true)
      for (let j = -1; j <= 1; j++) {
        const h = 38 * reachScale * (1 - sp * 0.35)
        w(
          slamOrigin,
          PRIM_IMG.RECT,
          j * 20 * reachScale,
          -h * 0.45,
          9,
          h,
          j * 18,
          mainCol,
          fade * 0.84,
          true
        )
        w(
          slamOrigin,
          PRIM_IMG.RECT,
          j * 20 * reachScale,
          -h * 0.45,
          4,
          h * 0.8,
          j * 18,
          coreCol,
          fade * 0.95,
          true
        )
      }
    } else if (pose.slashMode === 4) {
      const shOrigin = childFrame(root, pose.px, pose.py - 32, 0)
      const rad = 24 + sp * 54
      w(shOrigin, PRIM_IMG.ELLIPSE, 0, 0, rad * 2.0, rad * 2.0, 0, PAL.geoMain, fade * 0.24, true)
      for (let i = 0; i < 8; i++) {
        const f = childFrame(shOrigin, 0, 0, i * 45 + sp * 45)
        w(f, PRIM_IMG.RECT, rad, 0, 7.5, 16, 0, PAL.geoMid, fade * 0.86, true)
        w(f, PRIM_IMG.RECT, rad - 2, 0, 3.5, 12, 0, PAL.geoCore, fade * 0.95, true)
      }
    } else if (pose.slashMode === 5) {
      const qOrigin = childFrame(root, pose.px, pose.py - 34, 0)
      const spread = 42 + sp * 110
      w(
        qOrigin,
        PRIM_IMG.RECT,
        0,
        0,
        spread * 2.1,
        22 * fade + 6,
        0,
        PAL.geoMain,
        fade * 0.72,
        true
      )
      w(qOrigin, PRIM_IMG.RECT, 0, 0, spread * 1.9, 10 * fade + 4, 0, PAL.geoMid, fade * 0.9, true)
      w(qOrigin, PRIM_IMG.RECT, 0, 0, spread * 1.7, 4.4, 0, PAL.white, fade * 0.98, true)
      for (const dir of [-1, 1]) {
        w(
          qOrigin,
          PRIM_IMG.RECT,
          dir * spread * 0.95,
          0,
          12,
          42 * fade + 8,
          dir * 16,
          PAL.geoCore,
          fade * 0.9,
          true
        )
      }
    }
  }

  if (shieldActive) {
    const sOrigin = childFrame(root, pose.px, pose.py - 36, 0)
    w(sOrigin, PRIM_IMG.ELLIPSE, 0, 0, 72, 76, 0, PAL.geoMain, 0.16, true)
    for (let i = 0; i < 4; i++) {
      const ang = worldTime * 3.0 + i * (Math.PI * 0.5)
      w(
        sOrigin,
        PRIM_IMG.RECT,
        Math.cos(ang) * 36,
        Math.sin(ang) * 20,
        7,
        7,
        45,
        PAL.geoCore,
        0.92,
        true
      )
    }
  }
  return countRef.n
}

export function renderNoelleRig(
  out: RigBox[],
  startIdx: number,
  p: PlayerState,
  _heroProto: HeroProto,
  _behavior: HeroCombatBehavior,
  moveDef: MoveBalanceDef,
  effTime: number,
  worldTime: number
): number {
  const giantMode = getRuntimeNum(p, 'sweepingTimer', 0) > 0 || p.actionState === 'ult'
  const shieldActive = getRuntimeNum(p, 'shieldTimer', 0) > 0 || p.actionState === 'skill'
  const weaponAlpha = getRuntimeNum(
    p,
    'weaponAlpha',
    p.actionState === 'idle' && !giantMode ? 0 : 1
  )
  return finalizeRigWithTrailsAndHurt(
    out,
    startIdx,
    p,
    PAL.afterimage,
    (count, footX, footY, facing, state, t, dur, overrideColor, alphaMul) => {
      const st =
        state === 'jump' || (!p.grounded && (state === 'idle' || state === 'run')) ? 'jump' : state
      const pose = getNoellePose(st, t, dur, weaponAlpha, p.vy)
      return buildNoellePrims(
        out,
        count,
        footX,
        footY,
        facing,
        HERO_RIG_SCALE,
        pose,
        giantMode,
        shieldActive,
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
