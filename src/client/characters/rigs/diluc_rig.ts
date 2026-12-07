/**
 * 迪卢克 (Q版) 图元骨骼渲染器（1:1 还原 previews/q (3).html）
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
  smooth,
  type CommonRigPose,
  type FrameTransform,
  type PrimWriter,
  type Rgb
} from './rig_pose_utils'

const PAL = {
  ink: [21, 15, 18] as Rgb,
  skin: [252, 226, 204] as Rgb,
  skinShade: [227, 181, 150] as Rgb,
  hairDark: [127, 17, 27] as Rgb,
  hairMid: [196, 29, 41] as Rgb,
  hairHi: [239, 68, 68] as Rgb,
  brow: [110, 16, 24] as Rgb,
  eyeDeep: [127, 17, 27] as Rgb,
  eyeMid: [220, 38, 38] as Rgb,
  eyeGlow: [252, 165, 165] as Rgb,
  eyeWhite: [251, 248, 246] as Rgb,
  coatDark: [23, 23, 31] as Rgb,
  coatMid: [36, 37, 48] as Rgb,
  coatHi: [58, 60, 77] as Rgb,
  coatLining: [136, 19, 32] as Rgb,
  vest: [43, 36, 44] as Rgb,
  cravat: [243, 244, 246] as Rgb,
  pants: [25, 26, 36] as Rgb,
  boot: [20, 18, 24] as Rgb,
  glove: [29, 27, 36] as Rgb,
  leather: [41, 31, 34] as Rgb,
  goldDark: [154, 109, 36] as Rgb,
  goldMid: [223, 178, 82] as Rgb,
  goldHi: [252, 229, 157] as Rgb,
  gem: [239, 68, 68] as Rgb,
  visionGlow: [249, 115, 22] as Rgb,
  visionCore: [254, 240, 138] as Rgb,
  swordDark: [27, 26, 34] as Rgb,
  swordMid: [55, 54, 66] as Rgb,
  swordRed: [239, 68, 68] as Rgb,
  swordHi: [251, 146, 60] as Rgb,
  slashMain: [249, 115, 22] as Rgb,
  slashEdge: [220, 38, 38] as Rgb,
  slashCore: [254, 240, 138] as Rgb,
  slashGray: [203, 213, 225] as Rgb,
  afterimage: [251, 146, 60] as Rgb,
  white: [255, 255, 255] as Rgb
} as const

function getDilucPose(
  state: string,
  t: number,
  dur: number,
  weaponAlpha: number,
  vy: number
): CommonRigPose {
  const u = clamp01(t / Math.max(0.01, dur))
  const base = createDefaultRigPose()
  base.capeA = 10
  base.capeB = 8
  base.backLegA = -11
  base.backKneeA = 11
  base.frontLegA = 10
  base.frontKneeA = -10
  base.backArmA = -16
  base.backForeA = -62
  base.frontArmA = 12
  base.frontForeA = -10
  base.swordA = 78

  if (state === 'idle') {
    const w = Math.sin(u * Math.PI * 2)
    const w2 = Math.cos(u * Math.PI * 2)
    const glovePull = Math.pow(Math.max(0, Math.sin(u * Math.PI * 2 - 0.8)), 2)
    const wp = clamp01(weaponAlpha)
    base.py = 1.6 + w * 0.45
    base.torsoRot = -1.5 + w * 1.0
    base.headRot = 1.5 - w * 0.9
    base.wave = w2 * 4.5
    base.capeA = 10 + w2 * 3.5
    base.capeB = 8 + w * 4.0
    base.frontLegA = 10 + w * 0.6
    base.frontKneeA = -(10 + w * 0.6)
    base.backLegA = -(11 + w * 0.6)
    base.backKneeA = 11 + w * 0.6
    base.frontArmA = lerp(12 + w * 1.4, 28 + w * 1.4, wp)
    base.frontForeA = lerp(-10 + w * 1.0, 14 + w * 1.0, wp)
    base.swordA = 78 - w * 1.5
    base.backArmA = -16 - glovePull * 24
    base.backForeA = -62 - glovePull * 28
    return base
  }
  if (state === 'run') {
    const c = u * Math.PI * 2
    const s = Math.sin(c)
    const cs = Math.cos(c)
    const wp = clamp01(weaponAlpha)
    base.py = -Math.abs(s) * 3.8 + 2.2
    base.pelvisRot = 12 + s * 2.5
    base.torsoRot = 19 + cs * 3.0
    base.headRot = -14 - cs * 2.0
    base.wave = 22 + s * 8
    base.capeA = 62 + s * 10
    base.capeB = 24 + cs * 10
    base.backLegA = -s * 40
    base.backKneeA = Math.max(6, cs * 34 + 16)
    base.frontLegA = s * 40
    base.frontKneeA = Math.max(6, -cs * 34 + 16)
    base.frontArmA = lerp(26 - s * 28, 54 + s * 6, wp)
    base.frontForeA = lerp(-26, 18, wp)
    base.swordA = 96
    base.backArmA = -32 - s * 24
    base.backForeA = -34
    return base
  }
  if (state === 'jump') {
    const rising = vy < 0
    base.torsoRot = rising ? 11 : -6
    base.headRot = rising ? -8 : 5
    base.wave = rising ? 20 : -16
    base.capeA = rising ? 58 : -16
    base.capeB = rising ? 22 : -14
    base.frontLegA = rising ? -28 : 18
    base.frontKneeA = rising ? 52 : 22
    base.backLegA = rising ? 22 : -16
    base.backKneeA = rising ? 28 : 16
    base.frontArmA = rising ? 36 : 18
    base.frontForeA = 12
    base.swordA = rising ? 88 : 68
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
          frontArmA: 52,
          frontForeA: 14,
          swordA: 96,
          backArmA: -40,
          backForeA: -22,
          frontLegA: 26,
          frontKneeA: 22,
          backLegA: -34,
          backKneeA: 20
        },
        {
          u: 0.2,
          py: 8.0,
          torsoRot: 36,
          headRot: -22,
          frontArmA: 64,
          frontForeA: 12,
          swordA: 98,
          backArmA: -54,
          backForeA: -18,
          frontLegA: 48,
          frontKneeA: 18,
          backLegA: -54,
          backKneeA: 24
        },
        {
          u: 0.64,
          py: 7.5,
          torsoRot: 34,
          headRot: -20,
          frontArmA: 60,
          frontForeA: 12,
          swordA: 96,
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
          torsoRot: -1.5,
          headRot: 1.5,
          frontArmA: 12,
          frontForeA: -10,
          swordA: 78,
          backArmA: -16,
          backForeA: -62,
          frontLegA: 10,
          frontKneeA: -10,
          backLegA: -11,
          backKneeA: 11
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
  if (state === 'a1' || state === 'e1') {
    const isE = state === 'e1'
    applySampledKeyframes(
      [
        {
          u: 0.0,
          py: 2,
          torsoRot: -16,
          headRot: 8,
          frontArmA: -136,
          frontForeA: -22,
          swordA: -26,
          backArmA: -114,
          backForeA: -24,
          frontLegA: 14,
          backLegA: -18
        },
        {
          u: 0.34,
          py: 2,
          torsoRot: 26,
          headRot: -14,
          frontArmA: -32,
          frontForeA: 6,
          swordA: 82,
          backArmA: -26,
          backForeA: -12,
          frontLegA: 32,
          backLegA: -38
        },
        {
          u: 0.68,
          py: 3,
          torsoRot: 20,
          headRot: -10,
          frontArmA: -18,
          frontForeA: 10,
          swordA: 88,
          backArmA: 14,
          backForeA: -20,
          frontLegA: 24,
          backLegA: -28
        },
        {
          u: 1.0,
          py: 1.6,
          torsoRot: -1.5,
          headRot: 1.5,
          frontArmA: 28,
          frontForeA: 14,
          swordA: 78,
          backArmA: -16,
          backForeA: -62,
          frontLegA: 10,
          backLegA: -11
        }
      ],
      u,
      base
    )
    base.capeA = isE ? 64 : 46
    base.wave = isE ? 22 : 14
    if (u >= 0.22 && u <= 0.68) {
      base.slashMode = isE ? 4 : 1
      base.slashProgress = (u - 0.22) / 0.46
    }
    return base
  }
  if (state === 'a2' || state === 'e2') {
    const isE = state === 'e2'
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
          py: isE ? -10 : -2,
          torsoRot: -18,
          headRot: 10,
          frontArmA: -144,
          frontForeA: -10,
          swordA: 84,
          backArmA: -126,
          backForeA: -16,
          frontLegA: isE ? -16 : 22,
          backLegA: isE ? 22 : -26
        },
        {
          u: 0.68,
          py: 0,
          torsoRot: -10,
          headRot: 6,
          frontArmA: -130,
          frontForeA: -14,
          swordA: 72,
          backArmA: -98,
          backForeA: -26,
          frontLegA: 16,
          backLegA: -18
        },
        {
          u: 1.0,
          py: 1.6,
          torsoRot: -1.5,
          headRot: 1.5,
          frontArmA: 28,
          frontForeA: 14,
          swordA: 78,
          backArmA: -16,
          backForeA: -62,
          frontLegA: 10,
          backLegA: -11
        }
      ],
      u,
      base
    )
    base.capeA = isE ? 66 : 48
    base.wave = isE ? 24 : 16
    if (u >= 0.2 && u <= 0.68) {
      base.slashMode = isE ? 5 : 2
      base.slashProgress = (u - 0.2) / 0.48
    }
    return base
  }
  if (state === 'a3' || state === 'e3') {
    const isE = state === 'e3'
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
          u: 0.26,
          py: isE ? -16 : -8,
          torsoRot: -24,
          headRot: 12,
          frontArmA: -168,
          frontForeA: -8,
          swordA: 64,
          backArmA: -158,
          backForeA: -10,
          frontLegA: -18,
          backLegA: 22
        },
        {
          u: 0.46,
          py: 6,
          torsoRot: 34,
          headRot: -18,
          frontArmA: -36,
          frontForeA: 10,
          swordA: 82,
          backArmA: -32,
          backForeA: -8,
          frontLegA: 36,
          backLegA: -42
        },
        {
          u: 0.74,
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
          torsoRot: -1.5,
          headRot: 1.5,
          frontArmA: 28,
          frontForeA: 14,
          swordA: 78,
          backArmA: -16,
          backForeA: -62,
          frontLegA: 10,
          backLegA: -11
        }
      ],
      u,
      base
    )
    base.capeA = u < 0.3 ? -10 : isE ? 68 : 54
    base.wave = u < 0.3 ? -12 : 22
    if (u >= 0.34 && u <= 0.78) {
      base.slashMode = isE ? 6 : 3
      base.slashProgress = (u - 0.34) / 0.44
    }
    return base
  }
  if (state === 'ult') {
    applySampledKeyframes(
      [
        {
          u: 0.0,
          py: 2,
          torsoRot: -4,
          headRot: 2,
          frontArmA: -58,
          frontForeA: -36,
          swordA: 4,
          backArmA: -54,
          backForeA: -40,
          frontLegA: 12,
          backLegA: -14
        },
        {
          u: 0.32,
          py: 3,
          torsoRot: -16,
          headRot: 8,
          frontArmA: -64,
          frontForeA: -42,
          swordA: -6,
          backArmA: -58,
          backForeA: -44,
          frontLegA: 18,
          backLegA: -22
        },
        {
          u: 0.5,
          py: 2,
          torsoRot: 32,
          headRot: -18,
          frontArmA: -86,
          frontForeA: 0,
          swordA: 86,
          backArmA: 52,
          backForeA: -14,
          frontLegA: 38,
          backLegA: -46
        },
        {
          u: 0.8,
          py: 2,
          torsoRot: 24,
          headRot: -12,
          frontArmA: -76,
          frontForeA: 4,
          swordA: 88,
          backArmA: 42,
          backForeA: -18,
          frontLegA: 30,
          backLegA: -36
        },
        {
          u: 1.0,
          py: 1.6,
          torsoRot: -1.5,
          headRot: 1.5,
          frontArmA: 28,
          frontForeA: 14,
          swordA: 78,
          backArmA: -16,
          backForeA: -62,
          frontLegA: 10,
          backLegA: -11
        }
      ],
      u,
      base
    )
    base.aux0 = u < 0.42 ? smooth(u / 0.42) : Math.max(0, 1 - (u - 0.42) / 0.35)
    base.invulnAura = u <= 0.72 ? 1 : 0
    base.capeA = u < 0.36 ? 20 : 78
    base.wave = u < 0.36 ? 10 : 32
    if (u >= 0.38 && u <= 0.86) {
      base.slashMode = 7
      base.slashProgress = (u - 0.38) / 0.48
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
          torsoRot: -1.5,
          headRot: 1.5,
          frontArmA: 12,
          frontForeA: -10,
          swordA: 78,
          backArmA: -16,
          backForeA: -62,
          frontLegA: 10,
          backLegA: -11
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
function addWolfsGravestone(
  w: PrimWriter,
  handFrame: FrameTransform,
  infused: boolean,
  burstCharge: number,
  alphaMul: number
): void {
  if (alphaMul <= 0.02) return
  const a = clamp01(alphaMul)
  const glowAlpha = infused ? 0.34 : burstCharge > 0.05 ? burstCharge * 0.45 : 0
  if (glowAlpha > 0) {
    w(handFrame, PRIM_IMG.RECT, 28, 0, 48, 16.5, 0, PAL.slashMain, glowAlpha * a, true)
    w(handFrame, PRIM_IMG.RECT, 30, 0, 42, 11.0, 0, PAL.slashCore, glowAlpha * 0.85 * a, true)
  }

  w(handFrame, PRIM_IMG.RECT, 25.5, 0, 42.0, 11.4, 0, PAL.ink, a)
  w(handFrame, PRIM_IMG.RECT, 25.0, 0, 38.6, 8.6, 0, PAL.swordDark, a)
  w(handFrame, PRIM_IMG.RECT, 47.0, 0, 5.2, 8.6, 0, PAL.ink, a)
  w(handFrame, PRIM_IMG.RECT, 46.5, 0, 3.6, 6.2, 0, PAL.swordMid, a)

  w(handFrame, PRIM_IMG.RECT, 25.5, -2.9, 38.0, 2.4, 0, infused ? PAL.slashCore : PAL.swordRed, a)
  w(handFrame, PRIM_IMG.RECT, 25.5, -1.3, 36.0, 1.3, 0, infused ? PAL.slashMain : PAL.swordHi, a)
  w(handFrame, PRIM_IMG.RECT, 16, 1.8, 4.4, 2.6, 0, PAL.swordRed, a)
  w(handFrame, PRIM_IMG.RECT, 26, 1.8, 4.4, 2.6, 0, PAL.swordRed, a)
  w(handFrame, PRIM_IMG.RECT, 36, 1.8, 4.4, 2.6, 0, PAL.swordRed, a)

  w(handFrame, PRIM_IMG.RECT, 4.2, 0, 6.2, 16.4, 0, PAL.ink, a)
  w(handFrame, PRIM_IMG.RECT, 4.2, 0, 4.2, 14.0, 0, PAL.swordMid, a)
  w(handFrame, PRIM_IMG.RECT, 4.2, -5.6, 4.4, 3.4, 0, PAL.goldMid, a)
  w(handFrame, PRIM_IMG.RECT, 4.2, 5.6, 4.4, 3.4, 0, PAL.goldMid, a)
  w(handFrame, PRIM_IMG.RECT, 4.6, 0, 4.0, 4.0, 45, infused ? PAL.slashCore : PAL.slashMain, a)

  w(handFrame, PRIM_IMG.RECT, -6.8, 0, 15.6, 4.2, 0, PAL.ink, a)
  w(handFrame, PRIM_IMG.RECT, -6.8, 0, 13.6, 2.4, 0, PAL.coatLining, a)
  w(handFrame, PRIM_IMG.RECT, -6.0, 0, 3.2, 2.6, 0, PAL.leather, a)
  w(handFrame, PRIM_IMG.RECT, -14.4, 0, 4.4, 4.4, 45, PAL.ink, a)
  w(handFrame, PRIM_IMG.RECT, -14.4, 0, 2.8, 2.8, 45, PAL.goldMid, a)

  if (infused) {
    w(handFrame, PRIM_IMG.RECT, 22, -7.2, 3.4, 3.4, 45, PAL.slashCore, 0.9 * a, true)
    w(handFrame, PRIM_IMG.RECT, 38, 6.8, 3.0, 3.0, 45, PAL.slashMain, 0.85 * a, true)
  }
  if (a > 0.04 && a < 0.96) {
    const dissolve = Math.sin(a * Math.PI)
    const drift = (1 - a) * 14
    w(
      handFrame,
      PRIM_IMG.RECT,
      14,
      -5 - drift * 0.6,
      4.4,
      4.4,
      45,
      PAL.slashCore,
      dissolve * 0.95,
      true
    )
    w(
      handFrame,
      PRIM_IMG.RECT,
      28,
      6 + drift * 0.5,
      4.0,
      4.0,
      45,
      PAL.slashMain,
      dissolve * 0.9,
      true
    )
    w(
      handFrame,
      PRIM_IMG.RECT,
      40,
      -6 - drift * 0.8,
      4.8,
      4.8,
      45,
      PAL.white,
      dissolve * 0.92,
      true
    )
  }
}
function buildDilucPrims(
  out: RigBox[],
  startIdx: number,
  originX: number,
  originY: number,
  facing: 1 | -1,
  scale: number,
  pose: CommonRigPose,
  infused: boolean,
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

  const coatTop = childFrame(torso, -7.5, -16.0, pose.capeA)
  const coatBot = childFrame(coatTop, -0.5, 19.5, pose.capeB)
  w(coatTop, PRIM_IMG.RECT, -2.0, 9.8, 14.4, 23.0, 8, PAL.ink)
  w(coatTop, PRIM_IMG.RECT, -2.0, 9.8, 11.4, 20.2, 8, PAL.coatDark)
  w(coatTop, PRIM_IMG.RECT, 0.4, 9.8, 4.2, 18.8, 8, PAL.coatLining)
  w(coatBot, PRIM_IMG.RECT, -3.0, 10.4, 16.0, 21.8, 6, PAL.ink)
  w(coatBot, PRIM_IMG.RECT, -3.0, 10.4, 13.0, 19.0, 6, PAL.coatMid)
  w(coatBot, PRIM_IMG.RECT, -0.4, 10.0, 4.0, 17.2, 6, PAL.coatLining)
  w(coatBot, PRIM_IMG.RECT, -3.2, 17.2, 12.4, 2.4, 6, PAL.goldMid)

  const bSh = childFrame(torso, 5.2, -17.0, pose.backArmA)
  const bEl = childFrame(bSh, 0, 9.5, pose.backForeA)
  w(bSh, PRIM_IMG.RECT, 0.2, 4.2, 9.4, 12.6, 0, PAL.ink)
  w(bSh, PRIM_IMG.RECT, 0.2, 4.2, 7.0, 10.4, 0, PAL.coatDark)
  w(bEl, PRIM_IMG.RECT, 0, 4.0, 7.8, 12.0, 0, PAL.ink)
  w(bEl, PRIM_IMG.RECT, 0, 4.0, 5.6, 9.8, 0, PAL.glove)
  w(bEl, PRIM_IMG.RECT, 0, 6.8, 5.8, 1.8, 0, PAL.coatLining)
  w(bEl, PRIM_IMG.RECT, 0, 9.4, 5.6, 4.8, 0, PAL.ink)
  w(bEl, PRIM_IMG.RECT, 0, 9.4, 3.8, 3.2, 0, PAL.glove)

  const bHip = childFrame(pelvis, 2.4, 3.5, pose.backLegA)
  const bKnee = childFrame(bHip, 0, 11, pose.backKneeA)
  w(bHip, PRIM_IMG.RECT, 0, 5.5, 9.6, 14.4, 0, PAL.ink)
  w(bHip, PRIM_IMG.RECT, 0, 5.5, 7.4, 12.2, 0, PAL.pants)
  w(bKnee, PRIM_IMG.RECT, 0, 5.8, 9.4, 13.2, 0, PAL.ink)
  w(bKnee, PRIM_IMG.RECT, 0, 5.8, 7.2, 11.0, 0, PAL.boot)
  w(bKnee, PRIM_IMG.RECT, 0, 2.0, 7.4, 2.0, 0, PAL.goldDark)
  w(bKnee, PRIM_IMG.RECT, 2.2, 12.2, 11.8, 5.8, 0, PAL.ink)
  w(bKnee, PRIM_IMG.RECT, 2.2, 12.2, 9.6, 3.8, 0, PAL.boot)

  const fHip = childFrame(pelvis, -2.4, 3.5, pose.frontLegA)
  const fKnee = childFrame(fHip, 0, 11, pose.frontKneeA)
  w(fHip, PRIM_IMG.RECT, 0, 5.5, 10.0, 14.4, 0, PAL.ink)
  w(fHip, PRIM_IMG.RECT, 0, 5.5, 7.8, 12.2, 0, PAL.pants)
  w(fKnee, PRIM_IMG.RECT, 0, 5.8, 9.8, 13.2, 0, PAL.ink)
  w(fKnee, PRIM_IMG.RECT, 0, 5.8, 7.6, 11.0, 0, PAL.boot)
  w(fKnee, PRIM_IMG.RECT, 0, 1.8, 7.8, 2.2, 0, PAL.goldMid)
  w(fKnee, PRIM_IMG.RECT, 2.4, 12.2, 12.6, 6.0, 0, PAL.ink)
  w(fKnee, PRIM_IMG.RECT, 2.4, 12.2, 10.2, 4.0, 0, PAL.boot)
  w(fKnee, PRIM_IMG.RECT, 6.4, 11.8, 3.8, 2.6, -12, PAL.coatHi)
  w(pelvis, PRIM_IMG.RECT, 0, 2.8, 23.2, 11.6, 0, PAL.ink)
  w(pelvis, PRIM_IMG.RECT, 0, 2.8, 20.2, 9.0, 0, PAL.pants)
  w(pelvis, PRIM_IMG.RECT, -7.2, 6.0, 11.0, 13.2, 12, PAL.ink)
  w(pelvis, PRIM_IMG.RECT, -7.2, 6.0, 8.6, 10.8, 12, PAL.coatMid)
  w(pelvis, PRIM_IMG.RECT, -6.8, 10.0, 8.4, 2.0, 12, PAL.goldMid)
  w(pelvis, PRIM_IMG.RECT, 7.0, 5.2, 10.2, 11.6, -12, PAL.ink)
  w(pelvis, PRIM_IMG.RECT, 7.0, 5.2, 7.8, 9.2, -12, PAL.coatMid)
  w(pelvis, PRIM_IMG.RECT, 6.8, 8.6, 7.6, 1.8, -12, PAL.goldMid)
  w(pelvis, PRIM_IMG.RECT, 0, -1.2, 24.4, 5.2, 0, PAL.ink)
  w(pelvis, PRIM_IMG.RECT, 0, -1.2, 21.8, 3.0, 0, PAL.leather)
  w(pelvis, PRIM_IMG.RECT, 1.6, -1.2, 5.0, 4.0, 0, PAL.goldMid)
  w(pelvis, PRIM_IMG.ELLIPSE, 8.0, 1.0, 8.4, 8.4, 0, PAL.ink)
  w(pelvis, PRIM_IMG.ELLIPSE, 8.0, 1.0, 6.8, 6.8, 0, PAL.goldHi)
  w(pelvis, PRIM_IMG.ELLIPSE, 8.0, 1.0, 4.6, 4.6, 0, PAL.visionGlow)
  w(pelvis, PRIM_IMG.ELLIPSE, 7.3, 0.3, 1.8, 1.8, 0, PAL.visionCore)

  w(torso, PRIM_IMG.RECT, 0, -10.2, 24.2, 24.0, 0, PAL.ink)
  w(torso, PRIM_IMG.RECT, 0, -10.2, 21.2, 21.2, 0, PAL.coatMid)
  w(torso, PRIM_IMG.RECT, 1.0, -11.4, 11.4, 16.4, 0, PAL.vest)
  w(torso, PRIM_IMG.RECT, -6.6, -11.8, 6.6, 17.6, 4, PAL.coatMid)
  w(torso, PRIM_IMG.RECT, -3.6, -11.8, 1.8, 16.6, 4, PAL.goldMid)
  w(torso, PRIM_IMG.RECT, 7.4, -12.0, 6.2, 16.6, -4, PAL.coatHi)
  w(torso, PRIM_IMG.RECT, 4.6, -12.0, 1.8, 15.6, -4, PAL.goldMid)
  w(torso, PRIM_IMG.RECT, 1.2, -16.0, 7.0, 8.4, 0, PAL.ink)
  w(torso, PRIM_IMG.RECT, 1.2, -16.0, 5.0, 6.8, 0, PAL.cravat)
  w(torso, PRIM_IMG.RECT, 1.2, -17.6, 3.6, 3.6, 45, PAL.gem)
  w(torso, PRIM_IMG.RECT, 0.8, -23.0, 11.0, 8.2, 0, PAL.ink)
  w(torso, PRIM_IMG.RECT, 0.8, -23.0, 8.2, 6.2, 0, PAL.skinShade)
  w(torso, PRIM_IMG.RECT, 0.4, -20.2, 19.6, 5.6, 0, PAL.ink)
  w(torso, PRIM_IMG.RECT, 0.4, -20.2, 17.0, 3.4, 0, PAL.coatDark)
  w(torso, PRIM_IMG.RECT, 0.4, -18.8, 17.0, 1.4, 0, PAL.goldMid)

  const hw = pose.wave
  const ptLow = childFrame(head, -11.2, -9.8, 16 + hw * 0.42)
  const ptTail = childFrame(ptLow, -1.6, 14.0, 10 + hw * 0.28)
  w(head, PRIM_IMG.RECT, -10.8, -16.8, 10.8, 16.4, 10, PAL.ink)
  w(head, PRIM_IMG.RECT, -10.8, -16.8, 8.2, 13.8, 10, PAL.hairDark)
  w(ptLow, PRIM_IMG.RECT, 0, 7.0, 11.4, 16.8, 0, PAL.ink)
  w(ptLow, PRIM_IMG.RECT, 0, 7.0, 8.8, 14.2, 0, PAL.hairMid)
  w(ptLow, PRIM_IMG.RECT, 1.6, 6.4, 2.8, 12.6, 0, PAL.hairHi)
  w(ptTail, PRIM_IMG.RECT, -0.4, 7.4, 10.8, 15.6, 0, PAL.ink)
  w(ptTail, PRIM_IMG.RECT, -0.4, 7.4, 8.2, 13.0, 0, PAL.hairDark)
  w(head, PRIM_IMG.RECT, -10.8, -9.4, 6.4, 4.4, 12, PAL.ink)
  w(head, PRIM_IMG.RECT, -10.8, -9.4, 4.2, 2.6, 12, PAL.coatDark)
  w(head, PRIM_IMG.RECT, -10.8, -9.4, 2.2, 2.2, 45, PAL.goldHi)

  w(head, PRIM_IMG.RECT, 1.2, -14.8, 24.4, 23.0, -2, PAL.ink)
  w(head, PRIM_IMG.RECT, 1.4, -14.8, 21.2, 19.8, -2, PAL.skin)
  w(head, PRIM_IMG.RECT, -5.4, -14.2, 7.6, 18.6, -2, PAL.skinShade)
  w(head, PRIM_IMG.RECT, 1.4, -13.2, 5.4, 5.4, 0, PAL.eyeWhite)
  w(head, PRIM_IMG.RECT, 1.8, -13.8, 4.0, 3.0, 0, PAL.eyeDeep)
  w(head, PRIM_IMG.RECT, 1.8, -11.6, 4.0, 2.0, 0, PAL.eyeMid)
  w(head, PRIM_IMG.RECT, 2.4, -14.0, 1.4, 1.4, 0, PAL.white)
  w(head, PRIM_IMG.RECT, 1.8, -10.8, 2.4, 1.0, 0, PAL.eyeGlow, 0.85)
  w(head, PRIM_IMG.RECT, 1.3, -16.0, 6.4, 2.0, 6, PAL.ink)
  w(head, PRIM_IMG.RECT, 9.2, -13.2, 4.6, 5.2, 0, PAL.eyeWhite)
  w(head, PRIM_IMG.RECT, 9.0, -13.8, 3.6, 2.8, 0, PAL.eyeDeep)
  w(head, PRIM_IMG.RECT, 9.0, -11.6, 3.6, 2.0, 0, PAL.eyeMid)
  w(head, PRIM_IMG.RECT, 9.4, -14.0, 1.2, 1.2, 0, PAL.white)
  w(head, PRIM_IMG.RECT, 9.0, -10.8, 2.2, 1.0, 0, PAL.eyeGlow, 0.85)
  w(head, PRIM_IMG.RECT, 9.2, -16.0, 5.4, 2.0, -6, PAL.ink)
  w(head, PRIM_IMG.RECT, 1.4, -18.2, 5.6, 1.5, 10, PAL.brow)
  w(head, PRIM_IMG.RECT, 9.2, -18.2, 4.8, 1.5, -10, PAL.brow)
  w(head, PRIM_IMG.RECT, 5.8, -8.2, 3.8, 1.3, 0, PAL.ink, 0.85)
  w(head, PRIM_IMG.RECT, -2.4, -26.2, 18.8, 10.6, -12, PAL.ink)
  w(head, PRIM_IMG.RECT, -2.4, -26.2, 16.0, 8.2, -12, PAL.hairMid)
  w(head, PRIM_IMG.RECT, 6.6, -26.0, 14.6, 9.8, 14, PAL.ink)
  w(head, PRIM_IMG.RECT, 6.6, -26.0, 12.0, 7.4, 14, PAL.hairMid)
  w(head, PRIM_IMG.RECT, 2.4, -28.4, 12.6, 4.6, -4, PAL.hairHi)
  w(head, PRIM_IMG.RECT, -3.0, -31.8, 8.8, 6.8, -22 + hw * 0.35, PAL.ink)
  w(head, PRIM_IMG.RECT, -3.0, -31.8, 6.4, 4.8, -22 + hw * 0.35, PAL.hairHi)
  w(head, PRIM_IMG.RECT, -1.0, -20.6, 14.2, 6.0, -18, PAL.ink)
  w(head, PRIM_IMG.RECT, -1.0, -20.6, 12.0, 4.0, -18, PAL.hairMid)
  w(head, PRIM_IMG.RECT, 6.2, -19.2, 6.4, 10.8, 16, PAL.ink)
  w(head, PRIM_IMG.RECT, 6.2, -19.2, 4.4, 8.8, 16, PAL.hairHi)
  w(head, PRIM_IMG.RECT, -9.4, -12.0, 6.0, 17.8, 16, PAL.ink)
  w(head, PRIM_IMG.RECT, -9.4, -12.0, 4.0, 15.6, 16, PAL.hairMid)
  w(head, PRIM_IMG.RECT, 13.2, -12.4, 5.0, 16.4, -16, PAL.ink)
  w(head, PRIM_IMG.RECT, 13.2, -12.4, 3.0, 14.4, -16, PAL.hairMid)

  const fSh = childFrame(torso, -4.5, -17.0, pose.frontArmA)
  const fEl = childFrame(fSh, 0, 9.5, pose.frontForeA)
  const fHand = childFrame(fEl, 0, 8.5, pose.swordA)
  w(fSh, PRIM_IMG.RECT, -0.2, 4.2, 9.8, 12.6, 0, PAL.ink)
  w(fSh, PRIM_IMG.RECT, -0.2, 4.2, 7.4, 10.4, 0, PAL.coatMid)
  w(fSh, PRIM_IMG.RECT, -0.8, -0.8, 13.2, 8.8, 10, PAL.ink)
  w(fSh, PRIM_IMG.RECT, -0.8, -0.6, 10.6, 6.4, 10, PAL.coatDark)
  w(fSh, PRIM_IMG.RECT, -1.0, -2.4, 10.8, 2.4, 10, PAL.goldMid)
  w(fEl, PRIM_IMG.RECT, 0, 4.0, 8.4, 12.0, 0, PAL.ink)
  w(fEl, PRIM_IMG.RECT, 0, 4.0, 6.2, 9.8, 0, PAL.glove)
  w(fEl, PRIM_IMG.RECT, 0, 6.6, 6.4, 2.0, 0, PAL.coatLining)
  w(fEl, PRIM_IMG.RECT, 0, 7.8, 6.4, 1.4, 0, PAL.goldMid)
  if (weaponAlpha > 0.02) {
    addWolfsGravestone(w, fHand, infused, pose.aux0, weaponAlpha)
  }
  const fOff = weaponAlpha > 0.02 ? -3.0 : 0
  w(fHand, PRIM_IMG.RECT, fOff, 0, 6.8, 6.2, 0, PAL.ink)
  w(fHand, PRIM_IMG.RECT, fOff, 0, 4.6, 4.2, 0, PAL.glove)
  w(fHand, PRIM_IMG.RECT, weaponAlpha > 0.02 ? -2.4 : 0, 0, 2.0, 2.4, 0, PAL.coatLining)
  if (pose.slashMode > 0) {
    const sp = clamp01(pose.slashProgress)
    const fade = sp < 0.22 ? sp / 0.22 : 1 - (sp - 0.22) / 0.78
    const fxOrigin = childFrame(torso, 14, -8, 0)
    const isPyro = infused || pose.slashMode >= 4
    const mainCol = isPyro ? PAL.slashMain : PAL.slashGray
    const edgeCol = isPyro ? PAL.slashEdge : PAL.slashMain
    const coreCol = isPyro ? PAL.slashCore : PAL.white

    if (
      pose.slashMode === 1 ||
      pose.slashMode === 2 ||
      pose.slashMode === 4 ||
      pose.slashMode === 5
    ) {
      const dir = pose.slashMode === 1 || pose.slashMode === 4 ? 1 : -1
      const count = isPyro ? 8 : 6
      for (let i = 0; i < count; i++) {
        const ang = (-62 + i * (124 / (count - 1)) + sp * 30) * dir
        const f = childFrame(fxOrigin, 4, 0, ang)
        w(
          f,
          PRIM_IMG.RECT,
          42,
          0,
          22 - i * 1.1,
          isPyro ? 8.8 : 6.4,
          80 * dir,
          edgeCol,
          fade * 0.82,
          true
        )
        w(
          f,
          PRIM_IMG.RECT,
          44,
          0,
          16 - i * 0.8,
          isPyro ? 4.0 : 2.8,
          80 * dir,
          coreCol,
          fade * 0.96,
          true
        )
      }
    } else if (pose.slashMode === 3 || pose.slashMode === 6) {
      const slamOrigin = childFrame(root, pose.px + 30, 0, 0)
      const spread = 24 + sp * (pose.slashMode === 6 ? 78 : 56)
      w(
        slamOrigin,
        PRIM_IMG.RECT,
        0,
        -4,
        spread * 1.4,
        9.0 * fade + 2,
        0,
        edgeCol,
        fade * 0.86,
        true
      )
      w(slamOrigin, PRIM_IMG.RECT, 0, -5, spread * 0.9, 4.0, 0, coreCol, fade * 0.96, true)
      for (let j = -1; j <= 1; j++) {
        const h = (pose.slashMode === 6 ? 48 : 34) * (1 - sp * 0.35)
        w(slamOrigin, PRIM_IMG.RECT, j * 22, -h * 0.45, 10, h, j * 16, mainCol, fade * 0.85, true)
        w(
          slamOrigin,
          PRIM_IMG.RECT,
          j * 22,
          -h * 0.45,
          4.4,
          h * 0.8,
          j * 16,
          coreCol,
          fade * 0.96,
          true
        )
      }
    } else if (pose.slashMode === 7) {
      const qOrigin = childFrame(torso, 24, -10, 0)
      const dist = 24 + sp * 78
      w(
        qOrigin,
        PRIM_IMG.RECT,
        dist * 0.5,
        0,
        dist * 1.2,
        22 * fade + 6,
        0,
        PAL.slashEdge,
        fade * 0.78,
        true
      )
      w(
        qOrigin,
        PRIM_IMG.RECT,
        dist * 0.6,
        0,
        dist * 0.95,
        10 * fade + 3,
        0,
        PAL.slashMain,
        fade * 0.92,
        true
      )
      w(qOrigin, PRIM_IMG.RECT, dist * 0.68, 0, dist * 0.75, 4.0, 0, PAL.white, fade * 0.98, true)
    }
  }
  return countRef.n
}

export function renderDilucRig(
  out: RigBox[],
  startIdx: number,
  p: PlayerState,
  _heroProto: HeroProto,
  _behavior: HeroCombatBehavior,
  moveDef: MoveBalanceDef,
  effTime: number,
  _worldTime: number
): number {
  const infused = getRuntimeNum(p, 'pyroInfuseTimer', 0) > 0 || p.actionState === 'ult'
  const weaponAlpha = getRuntimeNum(p, 'weaponAlpha', p.actionState === 'idle' && !infused ? 0 : 1)
  return finalizeRigWithTrailsAndHurt(
    out,
    startIdx,
    p,
    PAL.afterimage,
    (count, footX, footY, facing, state, t, dur, overrideColor, alphaMul) => {
      const st =
        state === 'jump' || (!p.grounded && (state === 'idle' || state === 'run')) ? 'jump' : state
      const pose = getDilucPose(st, t, dur, weaponAlpha, p.vy)
      return buildDilucPrims(
        out,
        count,
        footX,
        footY,
        facing,
        HERO_RIG_SCALE,
        pose,
        infused,
        weaponAlpha,
        overrideColor,
        alphaMul
      )
    },
    effTime,
    moveDef.duration
  )
}
