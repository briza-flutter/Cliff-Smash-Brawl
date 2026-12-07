/**
 * 达达利亚 (Q版) 图元骨骼渲染器（1:1 还原 previews/q (1).html）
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
  getRuntimeStr,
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
  ink: [23, 21, 33] as Rgb,
  skin: [253, 227, 204] as Rgb,
  skinShade: [232, 185, 153] as Rgb,
  blush: [239, 127, 127] as Rgb,
  hairDark: [150, 59, 24] as Rgb,
  hairMid: [212, 103, 44] as Rgb,
  hairHi: [244, 161, 82] as Rgb,
  brow: [124, 48, 20] as Rgb,
  eyeDeep: [16, 41, 89] as Rgb,
  eyeMid: [33, 94, 184] as Rgb,
  eyeGlow: [92, 200, 250] as Rgb,
  eyeWhite: [251, 248, 246] as Rgb,
  maskWhite: [244, 247, 252] as Rgb,
  maskRed: [200, 35, 55] as Rgb,
  scarfDark: [107, 19, 34] as Rgb,
  scarfMid: [181, 31, 51] as Rgb,
  scarfHi: [224, 62, 80] as Rgb,
  coatDark: [85, 96, 117] as Rgb,
  coatMid: [145, 157, 179] as Rgb,
  coatHi: [216, 225, 239] as Rgb,
  shirt: [34, 39, 54] as Rgb,
  pants: [40, 48, 66] as Rgb,
  boot: [26, 31, 45] as Rgb,
  leather: [44, 35, 41] as Rgb,
  goldDark: [156, 113, 38] as Rgb,
  goldMid: [223, 178, 82] as Rgb,
  goldHi: [252, 229, 157] as Rgb,
  visionGlow: [56, 189, 248] as Rgb,
  visionCore: [224, 242, 254] as Rgb,
  bowBody: [203, 213, 225] as Rgb,
  bowAccent: [2, 132, 199] as Rgb,
  bladeEdge: [11, 79, 138] as Rgb,
  bladeAura: [56, 189, 248] as Rgb,
  bladeMid: [34, 184, 245] as Rgb,
  bladeCore: [239, 250, 255] as Rgb,
  slashMain: [56, 189, 248] as Rgb,
  slashCore: [255, 255, 255] as Rgb,
  slashEdge: [2, 132, 199] as Rgb,
  slashCyan: [125, 211, 252] as Rgb,
  afterimage: [56, 189, 248] as Rgb,
  white: [255, 255, 255] as Rgb
} as const

const WEAPON_BOW = 1
const WEAPON_DAGGERS = 2
const WEAPON_POLEARM = 3

function getTartagliaPose(
  state: string,
  t: number,
  dur: number,
  stance: string,
  weaponAlpha: number,
  vy: number
): CommonRigPose {
  const u = clamp01(t / Math.max(0.01, dur))
  const base = createDefaultRigPose()
  base.capeA = 12
  base.capeB = 10
  base.backArmA = -22
  base.backForeA = -44
  base.backSwordA = 40
  base.frontArmA = 14
  base.frontForeA = -48
  base.swordA = 40
  base.weaponMode = stance === 'melee' ? WEAPON_DAGGERS : WEAPON_BOW

  if (state === 'idle') {
    const w = Math.sin(u * Math.PI * 2)
    const w2 = Math.cos(u * Math.PI * 2)
    const wp = clamp01(weaponAlpha)
    base.py = 1.8 + w * 0.5
    base.torsoRot = -1.5 + w * 1.1
    base.headRot = 1.5 - w * 0.9
    base.wave = w2 * 5.0
    base.capeA = 12 + w2 * 4.0
    base.capeB = 9 + w * 4.5
    base.frontLegA = 11 + w * 0.6
    base.frontKneeA = -(11 + w * 0.6)
    base.backLegA = -(11 + w * 0.6)
    base.backKneeA = 11 + w * 0.6
    if (stance === 'melee') {
      base.frontArmA = lerp(18 + w * 1.5, 24 + w * 1.5, wp)
      base.frontForeA = lerp(-54, -22, wp)
      base.swordA = 56 - w * 1.5
      base.backArmA = lerp(-12, -26, wp)
      base.backForeA = lerp(-24, -46, wp)
      base.backSwordA = 62
    } else {
      base.frontArmA = lerp(18 + w * 1.5, -24 + w * 1.5, wp)
      base.frontForeA = lerp(-54, -26, wp)
      base.swordA = 96
      base.backArmA = lerp(-12, 12, wp)
      base.backForeA = lerp(-24, -32, wp)
    }
    return base
  }
  if (state === 'run') {
    const c = u * Math.PI * 2
    const s = Math.sin(c)
    const cs = Math.cos(c)
    const wp = clamp01(weaponAlpha)
    base.py = -Math.abs(s) * 4.0 + 1.6
    base.pelvisRot = 10 + s * 2.5
    base.torsoRot = 16 + cs * 3.0
    base.headRot = -12 - cs * 2.0
    base.wave = 22 + s * 8
    base.capeA = 58 + s * 10
    base.capeB = 24 + cs * 10
    base.backLegA = -s * 42
    base.backKneeA = Math.max(6, cs * 36 + 16)
    base.frontLegA = s * 42
    base.frontKneeA = Math.max(6, -cs * 36 + 16)
    base.frontArmA = lerp(28 - s * 28, 48 + s * 10, wp)
    base.frontForeA = lerp(-24, 14, wp)
    base.swordA = stance === 'melee' ? 46 : 86
    base.backArmA = lerp(-28 + s * 28, 52 - s * 12, wp)
    base.backForeA = lerp(-24, 14, wp)
    base.backSwordA = 50
    return base
  }
  if (state === 'jump') {
    const rising = vy < 0
    base.torsoRot = rising ? 12 : -5
    base.headRot = rising ? -8 : 5
    base.wave = rising ? 18 : -16
    base.capeA = rising ? 58 : -16
    base.capeB = rising ? 22 : -14
    base.frontLegA = rising ? -30 : 20
    base.frontKneeA = rising ? 54 : 24
    base.backLegA = rising ? 24 : -18
    base.backKneeA = rising ? 30 : 16
    base.frontArmA = rising ? 34 : 14
    base.frontForeA = 10
    base.swordA = 68
    base.backArmA = rising ? -46 : -70
    base.backForeA = -24
    base.backSwordA = 44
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
          frontArmA: 56,
          frontForeA: 12,
          swordA: 42,
          backArmA: 64,
          backForeA: 10,
          backSwordA: 38,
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
          frontArmA: 72,
          frontForeA: 12,
          swordA: 38,
          backArmA: 78,
          backForeA: 10,
          backSwordA: 34,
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
          frontArmA: 68,
          frontForeA: 12,
          swordA: 40,
          backArmA: 74,
          backForeA: 10,
          backSwordA: 36,
          frontLegA: 42,
          frontKneeA: 18,
          backLegA: -48,
          backKneeA: 22
        },
        {
          u: 1.0,
          py: 1.8,
          torsoRot: -1.5,
          headRot: 1.5,
          frontArmA: 18,
          frontForeA: -48,
          swordA: 56,
          backArmA: -14,
          backForeA: -26,
          backSwordA: 52,
          frontLegA: 11,
          frontKneeA: -11,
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
  if (state === 'b1' || state === 'a1') {
    applySampledKeyframes(
      [
        {
          u: 0.0,
          py: 1.5,
          torsoRot: 4,
          headRot: -3,
          frontArmA: -78,
          frontForeA: -4,
          swordA: 82,
          backArmA: -62,
          backForeA: -44,
          frontLegA: 14,
          backLegA: -16
        },
        {
          u: 0.26,
          py: 2.0,
          torsoRot: 6,
          headRot: -4,
          frontArmA: -76,
          frontForeA: -4,
          swordA: 80,
          backArmA: 34,
          backForeA: -102,
          frontLegA: 18,
          backLegA: -20
        },
        {
          u: 0.48,
          py: 1.5,
          torsoRot: 2,
          headRot: -2,
          frontArmA: -82,
          frontForeA: -2,
          swordA: 84,
          backArmA: 54,
          backForeA: -56,
          frontLegA: 16,
          backLegA: -18
        },
        {
          u: 1.0,
          py: 1.8,
          torsoRot: 0,
          headRot: 0,
          frontArmA: -30,
          frontForeA: -26,
          swordA: 92,
          backArmA: 10,
          backForeA: -30,
          frontLegA: 12,
          backLegA: -12
        }
      ],
      u,
      base
    )
    base.weaponMode = WEAPON_BOW
    base.aux0 = u < 0.28 ? smooth(u / 0.28) : u < 0.42 ? 1 - (u - 0.28) / 0.14 : 0
    base.capeA = 24
    base.wave = 8
    return base
  }
  if (state === 'b2' || state === 'a2') {
    applySampledKeyframes(
      [
        {
          u: 0.0,
          py: 4.0,
          torsoRot: 16,
          headRot: -10,
          frontArmA: -86,
          frontForeA: -4,
          swordA: 74,
          backArmA: -40,
          backForeA: -60,
          frontLegA: 28,
          frontKneeA: -28,
          backLegA: -30,
          backKneeA: 30
        },
        {
          u: 0.26,
          py: 6.5,
          torsoRot: 24,
          headRot: -16,
          frontArmA: -94,
          frontForeA: -4,
          swordA: 74,
          backArmA: 48,
          backForeA: -112,
          frontLegA: 42,
          frontKneeA: -44,
          backLegA: -44,
          backKneeA: 46
        },
        {
          u: 0.52,
          py: 5.5,
          torsoRot: 20,
          headRot: -14,
          frontArmA: -96,
          frontForeA: -2,
          swordA: 78,
          backArmA: 68,
          backForeA: -48,
          frontLegA: 38,
          frontKneeA: -38,
          backLegA: -40,
          backKneeA: 40
        },
        {
          u: 1.0,
          py: 1.8,
          torsoRot: 2,
          headRot: -2,
          frontArmA: -30,
          frontForeA: -26,
          swordA: 92,
          backArmA: 10,
          backForeA: -30,
          frontLegA: 12,
          frontKneeA: -12,
          backLegA: -12,
          backKneeA: 12
        }
      ],
      u,
      base
    )
    base.weaponMode = WEAPON_BOW
    base.aux0 = u < 0.28 ? smooth(u / 0.28) : u < 0.44 ? 1 - (u - 0.28) / 0.16 : 0
    base.capeA = 50
    base.wave = 18
    return base
  }
  if (state === 'b3' || state === 'a3') {
    applySampledKeyframes(
      [
        {
          u: 0.0,
          py: 2.0,
          torsoRot: -10,
          headRot: 6,
          frontArmA: 32,
          frontForeA: -18,
          swordA: 76,
          backArmA: -126,
          backForeA: -30,
          frontLegA: 14,
          backLegA: -18
        },
        {
          u: 0.3,
          py: 0.5,
          torsoRot: -22,
          headRot: 12,
          frontArmA: 46,
          frontForeA: -12,
          swordA: 64,
          backArmA: -168,
          backForeA: -22,
          frontLegA: -8,
          backLegA: -24
        },
        {
          u: 0.5,
          py: 3.0,
          torsoRot: 26,
          headRot: -14,
          frontArmA: 56,
          frontForeA: 6,
          swordA: 54,
          backArmA: -56,
          backForeA: 8,
          frontLegA: 36,
          backLegA: -42
        },
        {
          u: 0.74,
          py: 2.5,
          torsoRot: 20,
          headRot: -10,
          frontArmA: 48,
          frontForeA: 2,
          swordA: 60,
          backArmA: -44,
          backForeA: 10,
          frontLegA: 28,
          backLegA: -32
        },
        {
          u: 1.0,
          py: 1.8,
          torsoRot: 0,
          headRot: 0,
          frontArmA: -30,
          frontForeA: -26,
          swordA: 92,
          backArmA: 10,
          backForeA: -30,
          frontLegA: 12,
          backLegA: -12
        }
      ],
      u,
      base
    )
    base.weaponMode = WEAPON_BOW
    base.aux0 = 0
    base.aux1 = u < 0.36 ? 1 : 0
    base.capeA = u < 0.34 ? 18 : 60
    base.wave = u < 0.34 ? -8 : 22
    if (u >= 0.34 && u <= 0.72) {
      base.slashMode = 7
      base.slashProgress = (u - 0.34) / 0.38
    }
    return base
  }
  if (state === 'burst_bow' || state === 'ult') {
    applySampledKeyframes(
      [
        {
          u: 0.0,
          py: 2,
          torsoRot: 4,
          headRot: -2,
          frontArmA: -78,
          frontForeA: -4,
          swordA: 82,
          backArmA: -36,
          backForeA: -76,
          frontLegA: 18,
          backLegA: -22
        },
        {
          u: 0.34,
          py: -9,
          torsoRot: 8,
          headRot: -6,
          frontArmA: -82,
          frontForeA: -2,
          swordA: 78,
          backArmA: 52,
          backForeA: -116,
          frontLegA: -16,
          backLegA: 20
        },
        {
          u: 0.54,
          py: 3,
          torsoRot: -6,
          headRot: 4,
          frontArmA: -88,
          frontForeA: 0,
          swordA: 92,
          backArmA: 72,
          backForeA: -38,
          frontLegA: 28,
          backLegA: -34
        },
        {
          u: 1.0,
          py: 1.8,
          torsoRot: 0,
          headRot: 0,
          frontArmA: -30,
          frontForeA: -26,
          swordA: 92,
          backArmA: 10,
          backForeA: -30,
          frontLegA: 12,
          backLegA: -12
        }
      ],
      u,
      base
    )
    base.weaponMode = WEAPON_BOW
    base.aux0 = u < 0.38 ? smooth(u / 0.38) : u < 0.5 ? 1 - (u - 0.38) / 0.12 : 0
    base.invulnAura = u <= 0.68 ? 1 : 0
    base.capeA = 62
    base.wave = 24
    if (u >= 0.36 && u <= 0.78) {
      base.slashMode = 5
      base.slashProgress = (u - 0.36) / 0.42
    }
    return base
  }
  if (state === 'm1') {
    applySampledKeyframes(
      [
        {
          u: 0.0,
          py: 2,
          torsoRot: -14,
          headRot: 8,
          frontArmA: -120,
          frontForeA: -32,
          swordA: -26,
          backArmA: 32,
          backForeA: 12,
          backSwordA: 48,
          frontLegA: 18,
          backLegA: -22
        },
        {
          u: 0.3,
          py: 0,
          torsoRot: 22,
          headRot: -12,
          frontArmA: 52,
          frontForeA: 8,
          swordA: 28,
          backArmA: 42,
          backForeA: 10,
          backSwordA: 46,
          frontLegA: 30,
          backLegA: -36
        },
        {
          u: 0.64,
          py: 1,
          torsoRot: 16,
          headRot: -8,
          frontArmA: 68,
          frontForeA: 10,
          swordA: 34,
          backArmA: -34,
          backForeA: -20,
          backSwordA: 22,
          frontLegA: 22,
          backLegA: -26
        },
        {
          u: 1.0,
          py: 1.8,
          torsoRot: 0,
          headRot: 0,
          frontArmA: 24,
          frontForeA: -22,
          swordA: 56,
          backArmA: -26,
          backForeA: -46,
          backSwordA: 62,
          frontLegA: 11,
          backLegA: -11
        }
      ],
      u,
      base
    )
    base.weaponMode = WEAPON_DAGGERS
    base.capeA = 44
    base.wave = 14
    if (u >= 0.16 && u <= 0.68) {
      base.slashMode = 1
      base.slashProgress = (u - 0.16) / 0.52
    }
    return base
  }
  if (state === 'm2') {
    applySampledKeyframes(
      [
        {
          u: 0.0,
          py: 3,
          torsoRot: 16,
          headRot: -10,
          frontArmA: 62,
          frontForeA: 12,
          swordA: 36,
          backArmA: 54,
          backForeA: 22,
          backSwordA: 62,
          frontLegA: 20,
          backLegA: -24
        },
        {
          u: 0.34,
          py: -2,
          torsoRot: -14,
          headRot: 8,
          frontArmA: 46,
          frontForeA: 8,
          swordA: 44,
          backArmA: -132,
          backForeA: -18,
          backSwordA: -18,
          frontLegA: 28,
          backLegA: -34
        },
        {
          u: 0.66,
          py: 1,
          torsoRot: -6,
          headRot: 4,
          frontArmA: -76,
          frontForeA: -24,
          swordA: -20,
          backArmA: -136,
          backForeA: -14,
          backSwordA: -14,
          frontLegA: 20,
          backLegA: -22
        },
        {
          u: 1.0,
          py: 1.8,
          torsoRot: 0,
          headRot: 0,
          frontArmA: 24,
          frontForeA: -22,
          swordA: 56,
          backArmA: -26,
          backForeA: -46,
          backSwordA: 62,
          frontLegA: 11,
          backLegA: -11
        }
      ],
      u,
      base
    )
    base.weaponMode = WEAPON_DAGGERS
    base.capeA = 48
    base.wave = 16
    if (u >= 0.16 && u <= 0.68) {
      base.slashMode = 2
      base.slashProgress = (u - 0.16) / 0.52
    }
    return base
  }
  if (state === 'm3') {
    applySampledKeyframes(
      [
        {
          u: 0.0,
          py: 3,
          torsoRot: -18,
          headRot: 10,
          frontArmA: -116,
          frontForeA: -24,
          swordA: 72,
          backArmA: -62,
          backForeA: -34,
          frontLegA: 18,
          backLegA: -24
        },
        {
          u: 0.36,
          py: 2,
          torsoRot: 28,
          headRot: -16,
          frontArmA: -86,
          frontForeA: 0,
          swordA: 86,
          backArmA: 44,
          backForeA: -18,
          frontLegA: 36,
          backLegA: -44
        },
        {
          u: 0.7,
          py: 2,
          torsoRot: 22,
          headRot: -12,
          frontArmA: -76,
          frontForeA: 4,
          swordA: 88,
          backArmA: 36,
          backForeA: -20,
          frontLegA: 30,
          backLegA: -36
        },
        {
          u: 1.0,
          py: 1.8,
          torsoRot: 0,
          headRot: 0,
          frontArmA: 24,
          frontForeA: -22,
          swordA: 56,
          backArmA: -26,
          backForeA: -46,
          backSwordA: 62,
          frontLegA: 11,
          backLegA: -11
        }
      ],
      u,
      base
    )
    base.weaponMode = WEAPON_POLEARM
    base.capeA = 64
    base.wave = 24
    if (u >= 0.22 && u <= 0.76) {
      base.slashMode = 3
      base.slashProgress = (u - 0.22) / 0.54
    }
    return base
  }
  if (state === 'stance_switch' || state === 'skill') {
    applySampledKeyframes(
      [
        {
          u: 0.0,
          py: 3,
          torsoRot: 8,
          headRot: -6,
          frontArmA: -32,
          frontForeA: -52,
          swordA: 64,
          backArmA: -26,
          backForeA: -58,
          backSwordA: 64,
          frontLegA: 16,
          backLegA: -18
        },
        {
          u: 0.34,
          py: -2,
          torsoRot: -12,
          headRot: 6,
          frontArmA: 66,
          frontForeA: 6,
          swordA: 56,
          backArmA: -110,
          backForeA: -6,
          backSwordA: 72,
          frontLegA: 28,
          backLegA: -32
        },
        {
          u: 0.72,
          py: 1,
          torsoRot: -4,
          headRot: 2,
          frontArmA: 44,
          frontForeA: -8,
          swordA: 56,
          backArmA: -68,
          backForeA: -24,
          backSwordA: 60,
          frontLegA: 18,
          backLegA: -20
        },
        {
          u: 1.0,
          py: 1.8,
          torsoRot: 0,
          headRot: 0,
          frontArmA: 24,
          frontForeA: -22,
          swordA: 56,
          backArmA: -26,
          backForeA: -46,
          backSwordA: 62,
          frontLegA: 11,
          backLegA: -11
        }
      ],
      u,
      base
    )
    base.weaponMode = stance === 'melee' ? WEAPON_DAGGERS : WEAPON_BOW
    base.capeA = 62
    base.wave = 22
    if (u >= 0.16 && u <= 0.76) {
      base.slashMode = 4
      base.slashProgress = (u - 0.16) / 0.6
    }
    return base
  }
  if (state === 'burst_melee') {
    applySampledKeyframes(
      [
        {
          u: 0.0,
          py: 2,
          torsoRot: -8,
          headRot: 4,
          frontArmA: -74,
          frontForeA: -32,
          swordA: 16,
          backArmA: -62,
          backForeA: -36,
          frontLegA: 14,
          backLegA: -16
        },
        {
          u: 0.28,
          py: 4,
          torsoRot: -24,
          headRot: 12,
          frontArmA: -146,
          frontForeA: -14,
          swordA: -18,
          backArmA: -124,
          backForeA: -18,
          frontLegA: 20,
          backLegA: -24
        },
        {
          u: 0.48,
          py: 1,
          torsoRot: 32,
          headRot: -18,
          frontArmA: -84,
          frontForeA: 0,
          swordA: 86,
          backArmA: 50,
          backForeA: -14,
          frontLegA: 38,
          backLegA: -46
        },
        {
          u: 0.78,
          py: 2,
          torsoRot: 24,
          headRot: -12,
          frontArmA: -74,
          frontForeA: 4,
          swordA: 88,
          backArmA: 40,
          backForeA: -18,
          frontLegA: 30,
          backLegA: -36
        },
        {
          u: 1.0,
          py: 1.8,
          torsoRot: 0,
          headRot: 0,
          frontArmA: 24,
          frontForeA: -22,
          swordA: 56,
          backArmA: -26,
          backForeA: -46,
          backSwordA: 62,
          frontLegA: 11,
          backLegA: -11
        }
      ],
      u,
      base
    )
    base.weaponMode = WEAPON_POLEARM
    base.invulnAura = u <= 0.72 ? 1 : 0
    base.capeA = u < 0.34 ? 22 : 76
    base.wave = u < 0.34 ? 10 : 30
    if (u >= 0.34 && u <= 0.86) {
      base.slashMode = 6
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
          backSwordA: 10,
          frontLegA: 14,
          backLegA: -14
        },
        {
          u: 0.18,
          py: -3,
          torsoRot: -26,
          headRot: 20,
          frontArmA: -48,
          frontForeA: -18,
          swordA: -24,
          backArmA: 56,
          backForeA: 16,
          backSwordA: 46,
          frontLegA: 26,
          backLegA: -30
        },
        {
          u: 0.55,
          py: 2,
          torsoRot: -18,
          headRot: 14,
          frontArmA: -26,
          frontForeA: -12,
          swordA: 10,
          backArmA: 36,
          backForeA: 10,
          backSwordA: 42,
          frontLegA: 20,
          backLegA: -22
        },
        {
          u: 1.0,
          py: 1.8,
          torsoRot: -1.5,
          headRot: 1.5,
          frontArmA: 18,
          frontForeA: -48,
          swordA: 56,
          backArmA: -14,
          backForeA: -26,
          backSwordA: 52,
          frontLegA: 11,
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
function addRiptideStar(
  w: PrimWriter,
  f: FrameTransform,
  cx: number,
  cy: number,
  size: number,
  rotDeg: number,
  outerCol: Rgb,
  coreCol: Rgb,
  alpha: number
): void {
  w(f, PRIM_IMG.RECT, cx, cy, size, size * 0.26, rotDeg, outerCol, alpha, true)
  w(f, PRIM_IMG.RECT, cx, cy, size * 0.26, size, rotDeg, outerCol, alpha, true)
  w(f, PRIM_IMG.RECT, cx, cy, size * 0.42, size * 0.42, rotDeg + 45, coreCol, alpha, true)
}

function addHydroBow(
  w: PrimWriter,
  handFrame: FrameTransform,
  drawRatio: number,
  alphaMul: number
): void {
  if (alphaMul <= 0.02) return
  const a = clamp01(alphaMul)
  w(handFrame, PRIM_IMG.RECT, 8.0, -7.8, 4.2, 12.6, -24, PAL.ink, a)
  w(handFrame, PRIM_IMG.RECT, 8.0, -7.8, 2.5, 10.6, -24, PAL.bowBody, a)
  w(handFrame, PRIM_IMG.RECT, 4.8, -14.8, 3.8, 7.2, -46, PAL.ink, a)
  w(handFrame, PRIM_IMG.RECT, 4.8, -14.8, 2.2, 5.4, -46, PAL.bowAccent, a)

  w(handFrame, PRIM_IMG.RECT, 8.0, 7.8, 4.2, 12.6, 24, PAL.ink, a)
  w(handFrame, PRIM_IMG.RECT, 8.0, 7.8, 2.5, 10.6, 24, PAL.bowBody, a)
  w(handFrame, PRIM_IMG.RECT, 4.8, 14.8, 3.8, 7.2, 46, PAL.ink, a)
  w(handFrame, PRIM_IMG.RECT, 4.8, 14.8, 2.2, 5.4, 46, PAL.bowAccent, a)

  w(handFrame, PRIM_IMG.RECT, 9.2, 0, 4.8, 8.2, 0, PAL.ink, a)
  w(handFrame, PRIM_IMG.RECT, 9.2, 0, 3.0, 6.4, 0, PAL.goldMid, a)
  w(handFrame, PRIM_IMG.RECT, 10.0, 0, 3.0, 3.0, 45, PAL.bladeCore, a)

  const pullX = 2.6 - drawRatio * 10.5
  const strAng = drawRatio * 26
  w(
    handFrame,
    PRIM_IMG.RECT,
    (pullX + 2.6) * 0.5,
    -7.6,
    1.4,
    16.0,
    strAng,
    PAL.bladeCore,
    0.85 * a,
    true
  )
  w(
    handFrame,
    PRIM_IMG.RECT,
    (pullX + 2.6) * 0.5,
    7.6,
    1.4,
    16.0,
    -strAng,
    PAL.bladeCore,
    0.85 * a,
    true
  )

  if (drawRatio > 0.08) {
    const ax = pullX + 12.5
    w(handFrame, PRIM_IMG.RECT, ax, 0, 22, 4.0, 0, PAL.bladeAura, 0.45 * a, true)
    w(handFrame, PRIM_IMG.RECT, ax, 0, 20, 2.0, 0, PAL.bladeCore, 0.96 * a, true)
    w(handFrame, PRIM_IMG.RECT, ax + 10.5, 0, 4.2, 4.2, 45, PAL.bladeMid, 0.95 * a, true)
  }
  if (a > 0.04 && a < 0.96) {
    const dis = Math.sin(a * Math.PI)
    w(handFrame, PRIM_IMG.RECT, 7, -10, 3.8, 3.8, 45, PAL.bladeCore, dis * 0.95, true)
    w(handFrame, PRIM_IMG.RECT, 7, 10, 3.8, 3.8, 45, PAL.bladeAura, dis * 0.9, true)
  }
}

function addHydroBlade(
  w: PrimWriter,
  handFrame: FrameTransform,
  scale: number,
  alphaMul: number
): void {
  if (alphaMul <= 0.02) return
  const a = clamp01(alphaMul)
  const s = scale
  w(handFrame, PRIM_IMG.RECT, 19 * s, 0.3 * s, 32 * s, 10.8 * s, 0, PAL.bladeAura, 0.28 * a, true)
  w(handFrame, PRIM_IMG.RECT, 14.2 * s, 0, 18.8 * s, 7.4 * s, 0, PAL.bladeEdge, a)
  w(handFrame, PRIM_IMG.RECT, 14.0 * s, 0, 16.8 * s, 5.2 * s, 0, PAL.bladeMid, a)
  w(handFrame, PRIM_IMG.RECT, 14.2 * s, -0.7 * s, 15.6 * s, 2.3 * s, 0, PAL.bladeCore, 0.95 * a)
  w(handFrame, PRIM_IMG.RECT, 27.6 * s, -1.6 * s, 13.6 * s, 6.2 * s, -12, PAL.bladeEdge, a)
  w(handFrame, PRIM_IMG.RECT, 27.4 * s, -1.6 * s, 11.6 * s, 4.2 * s, -12, PAL.bladeMid, a)
  w(handFrame, PRIM_IMG.RECT, 27.6 * s, -2.1 * s, 10.6 * s, 2.0 * s, -12, PAL.bladeCore, 0.96 * a)
  w(handFrame, PRIM_IMG.RECT, 3.4 * s, 0, 4.6 * s, 11.4 * s, 0, PAL.ink, a)
  w(handFrame, PRIM_IMG.RECT, 3.4 * s, 0, 2.8 * s, 9.2 * s, 0, PAL.bladeCore, a)
  w(handFrame, PRIM_IMG.RECT, 3.8 * s, 0, 2.6 * s, 5.2 * s, 0, PAL.bladeMid, a)
  w(handFrame, PRIM_IMG.RECT, -4.8 * s, 0, 10.4 * s, 3.6 * s, 0, PAL.ink, a)
  w(handFrame, PRIM_IMG.RECT, -4.8 * s, 0, 8.6 * s, 2.0 * s, 0, PAL.leather, a)
  w(handFrame, PRIM_IMG.RECT, -9.4 * s, 0, 2.6 * s, 3.2 * s, 0, PAL.goldMid, a)
}

function addHydroPolearm(
  w: PrimWriter,
  handFrame: FrameTransform,
  giantMode: boolean,
  alphaMul: number
): void {
  if (alphaMul <= 0.02) return
  const a = clamp01(alphaMul)
  const len = giantMode ? 1.45 : 1.0
  w(handFrame, PRIM_IMG.RECT, 12 * len, 0, 74 * len, 8.8, 0, PAL.bladeAura, 0.34 * a, true)
  w(handFrame, PRIM_IMG.RECT, 12 * len, 0, 68 * len, 4.8, 0, PAL.bladeEdge, a)
  w(handFrame, PRIM_IMG.RECT, 12 * len, 0, 66 * len, 2.4, 0, PAL.bladeCore, 0.96 * a)
  w(handFrame, PRIM_IMG.RECT, 48 * len, 0, 22 * len, 11.4, 0, PAL.bladeEdge, a)
  w(handFrame, PRIM_IMG.RECT, 48 * len, 0, 19 * len, 8.2, 0, PAL.bladeMid, a)
  w(handFrame, PRIM_IMG.RECT, 49 * len, -1.2, 17 * len, 3.4, 0, PAL.bladeCore, 0.98 * a)
  w(handFrame, PRIM_IMG.RECT, 36 * len, 0, 5.2, 15.0, 0, PAL.bladeCore, 0.92 * a)
  w(handFrame, PRIM_IMG.RECT, -24 * len, 0, 15 * len, 8.8, 0, PAL.bladeEdge, a)
  w(handFrame, PRIM_IMG.RECT, -24 * len, 0, 12.5 * len, 6.0, 0, PAL.bladeMid, a)
  w(handFrame, PRIM_IMG.RECT, -24 * len, -0.8, 11 * len, 2.4, 0, PAL.bladeCore, 0.95 * a)
}
function buildTartagliaPrims(
  out: RigBox[],
  startIdx: number,
  originX: number,
  originY: number,
  facing: 1 | -1,
  scale: number,
  pose: CommonRigPose,
  state: string,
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
  const isGiantPolearm = state === 'burst_melee'

  const scarfTop = childFrame(torso, -7, -17.5, pose.capeA)
  const scarfBot = childFrame(scarfTop, 0, 18.5, pose.capeB)
  w(scarfTop, PRIM_IMG.RECT, -2, 9.5, 13.5, 22.5, 9, PAL.ink)
  w(scarfTop, PRIM_IMG.RECT, -2, 9.5, 10.6, 19.8, 9, PAL.scarfDark)
  w(scarfTop, PRIM_IMG.RECT, -0.2, 9.5, 4.6, 18.5, 9, PAL.scarfMid)
  w(scarfBot, PRIM_IMG.RECT, -3.2, 10.0, 15.0, 21.0, 6, PAL.ink)
  w(scarfBot, PRIM_IMG.RECT, -3.2, 10.0, 12.0, 18.2, 6, PAL.scarfMid)
  w(scarfBot, PRIM_IMG.RECT, -1.2, 9.5, 4.2, 16.5, 6, PAL.scarfHi)
  w(scarfBot, PRIM_IMG.RECT, -3.6, 16.4, 11.4, 2.2, 6, PAL.goldMid)
  w(scarfBot, PRIM_IMG.RECT, -3.2, 10.8, 3.8, 3.8, 51, PAL.goldHi)

  const bSh = childFrame(torso, 5.2, -17.0, pose.backArmA)
  const bEl = childFrame(bSh, 0, 9.5, pose.backForeA)
  const bHand = childFrame(bEl, 0, 8.5, pose.backSwordA)
  w(bSh, PRIM_IMG.RECT, 0.2, 4.2, 9.4, 12.6, 0, PAL.ink)
  w(bSh, PRIM_IMG.RECT, 0.2, 4.2, 7.0, 10.4, 0, PAL.coatDark)
  w(bEl, PRIM_IMG.RECT, 0, 4.0, 7.8, 12.0, 0, PAL.ink)
  w(bEl, PRIM_IMG.RECT, 0, 4.0, 5.6, 9.8, 0, PAL.shirt)
  w(bEl, PRIM_IMG.RECT, 0, 6.8, 5.8, 2.0, 0, PAL.goldDark)
  if (pose.weaponMode === WEAPON_DAGGERS && weaponAlpha > 0.02) {
    addHydroBlade(w, bHand, 0.94, weaponAlpha)
  } else if (pose.aux1 > 0 && weaponAlpha > 0.02) {
    w(bHand, PRIM_IMG.RECT, 6, 0, 24, 5.2, 0, PAL.bladeAura, 0.5 * weaponAlpha, true)
    w(bHand, PRIM_IMG.RECT, 6, 0, 22, 2.6, 0, PAL.bladeCore, 0.98 * weaponAlpha, true)
    w(bHand, PRIM_IMG.RECT, 17, 0, 5.2, 5.2, 45, PAL.bladeMid, 0.96 * weaponAlpha, true)
  }
  const bOff = pose.weaponMode === WEAPON_DAGGERS && weaponAlpha > 0.02 ? -2.6 : 0
  w(bHand, PRIM_IMG.RECT, bOff, 0, 6.2, 5.6, 0, PAL.ink)
  w(bHand, PRIM_IMG.RECT, bOff, 0, 4.2, 3.6, 0, PAL.shirt)

  const bHip = childFrame(pelvis, 2.4, 3.5, pose.backLegA)
  const bKnee = childFrame(bHip, 0, 11, pose.backKneeA)
  w(bHip, PRIM_IMG.RECT, 0, 5.5, 9.6, 14.4, 0, PAL.ink)
  w(bHip, PRIM_IMG.RECT, 0, 5.5, 7.4, 12.2, 0, PAL.pants)
  w(bKnee, PRIM_IMG.RECT, 0, 5.8, 9.2, 13.2, 0, PAL.ink)
  w(bKnee, PRIM_IMG.RECT, 0, 5.8, 7.0, 11.0, 0, PAL.boot)
  w(bKnee, PRIM_IMG.RECT, 0, 2.2, 7.2, 2.0, 0, PAL.scarfDark)
  w(bKnee, PRIM_IMG.RECT, 2.2, 12.2, 11.6, 5.8, 0, PAL.ink)
  w(bKnee, PRIM_IMG.RECT, 2.2, 12.2, 9.4, 3.8, 0, PAL.boot)

  const fHip = childFrame(pelvis, -2.4, 3.5, pose.frontLegA)
  const fKnee = childFrame(fHip, 0, 11, pose.frontKneeA)
  w(fHip, PRIM_IMG.RECT, 0, 5.5, 10.0, 14.4, 0, PAL.ink)
  w(fHip, PRIM_IMG.RECT, 0, 5.5, 7.8, 12.2, 0, PAL.pants)
  w(fHip, PRIM_IMG.RECT, 2.2, 5.5, 1.8, 11.4, 0, PAL.coatMid)
  w(fKnee, PRIM_IMG.RECT, 0, 5.8, 9.6, 13.2, 0, PAL.ink)
  w(fKnee, PRIM_IMG.RECT, 0, 5.8, 7.4, 11.0, 0, PAL.boot)
  w(fKnee, PRIM_IMG.RECT, 0, 1.8, 7.6, 2.2, 0, PAL.scarfMid)
  w(fKnee, PRIM_IMG.RECT, 1.5, 5.6, 7.4, 1.8, 0, PAL.coatMid)
  w(fKnee, PRIM_IMG.RECT, 2.4, 12.2, 12.6, 6.0, 0, PAL.ink)
  w(fKnee, PRIM_IMG.RECT, 2.4, 12.2, 10.2, 4.0, 0, PAL.boot)
  w(fKnee, PRIM_IMG.RECT, 6.4, 11.8, 3.8, 2.6, -12, PAL.coatMid)
  w(pelvis, PRIM_IMG.RECT, 0, 2.8, 22.8, 11.6, 0, PAL.ink)
  w(pelvis, PRIM_IMG.RECT, 0, 2.8, 19.8, 9.0, 0, PAL.pants)
  w(pelvis, PRIM_IMG.RECT, -6.8, 5.4, 10.6, 12.0, 12, PAL.ink)
  w(pelvis, PRIM_IMG.RECT, -6.8, 5.4, 8.2, 9.6, 12, PAL.coatDark)
  w(pelvis, PRIM_IMG.RECT, -6.4, 8.8, 8.0, 2.0, 12, PAL.scarfMid)
  w(pelvis, PRIM_IMG.RECT, 6.8, 4.8, 9.8, 10.8, -12, PAL.ink)
  w(pelvis, PRIM_IMG.RECT, 6.8, 4.8, 7.4, 8.6, -12, PAL.coatMid)
  w(pelvis, PRIM_IMG.RECT, 0, -1.2, 24.0, 5.2, 0, PAL.ink)
  w(pelvis, PRIM_IMG.RECT, 0, -1.2, 21.4, 3.0, 0, PAL.leather)
  w(pelvis, PRIM_IMG.RECT, 1.8, -1.2, 4.8, 4.2, 0, PAL.goldMid)
  w(pelvis, PRIM_IMG.ELLIPSE, 8.0, 1.2, 8.4, 8.4, 0, PAL.ink)
  w(pelvis, PRIM_IMG.ELLIPSE, 8.0, 1.2, 6.8, 6.8, 0, PAL.goldHi)
  w(pelvis, PRIM_IMG.ELLIPSE, 8.0, 1.2, 4.6, 4.6, 0, PAL.visionGlow)
  w(pelvis, PRIM_IMG.ELLIPSE, 7.3, 0.5, 1.8, 1.8, 0, PAL.visionCore)

  w(torso, PRIM_IMG.RECT, 0, -10.2, 24.0, 24.0, 0, PAL.ink)
  w(torso, PRIM_IMG.RECT, 0, -10.2, 21.0, 21.2, 0, PAL.shirt)
  w(torso, PRIM_IMG.RECT, 6.0, -4.6, 5.2, 5.4, 0, PAL.skin)
  w(torso, PRIM_IMG.RECT, 4.4, -4.6, 2.0, 5.4, 0, PAL.skinShade)
  w(torso, PRIM_IMG.RECT, -6.2, -13.0, 9.6, 15.8, 2, PAL.coatMid)
  w(torso, PRIM_IMG.RECT, -8.4, -13.0, 4.0, 14.8, 2, PAL.coatDark)
  w(torso, PRIM_IMG.RECT, 6.6, -14.2, 8.4, 12.6, -2, PAL.coatMid)
  w(torso, PRIM_IMG.RECT, 8.8, -14.4, 3.6, 11.4, -2, PAL.coatHi)
  w(torso, PRIM_IMG.RECT, 0.2, -12.6, 21.5, 3.6, -26, PAL.ink)
  w(torso, PRIM_IMG.RECT, 0.2, -12.6, 20.0, 2.2, -26, PAL.leather)
  w(torso, PRIM_IMG.RECT, 3.4, -14.2, 3.4, 3.4, -26, PAL.coatHi)
  w(torso, PRIM_IMG.ELLIPSE, 1.6, -15.4, 2.4, 2.4, 0, PAL.goldHi)
  w(torso, PRIM_IMG.ELLIPSE, 1.4, -10.2, 2.4, 2.4, 0, PAL.goldMid)
  w(torso, PRIM_IMG.RECT, 0.8, -23.0, 11.4, 8.2, 0, PAL.ink)
  w(torso, PRIM_IMG.RECT, 0.8, -23.0, 8.6, 6.2, 0, PAL.skinShade)
  w(torso, PRIM_IMG.RECT, 0.4, -20.2, 20.2, 6.4, 0, PAL.ink)
  w(torso, PRIM_IMG.RECT, 0.4, -20.2, 17.6, 4.2, 0, PAL.scarfMid)
  w(torso, PRIM_IMG.RECT, 1.4, -21.2, 13.0, 1.6, 0, PAL.scarfHi)

  const hw = pose.wave
  w(head, PRIM_IMG.RECT, -9.8, -14.8, 12.2, 18.6, 12 + hw * 0.16, PAL.ink)
  w(head, PRIM_IMG.RECT, -9.8, -14.8, 9.6, 16.0, 12 + hw * 0.16, PAL.hairDark)
  w(head, PRIM_IMG.RECT, -12.6, -19.4, 8.4, 7.0, -18 + hw * 0.28, PAL.ink)
  w(head, PRIM_IMG.RECT, -12.6, -19.4, 6.2, 4.8, -18 + hw * 0.28, PAL.hairMid)
  w(head, PRIM_IMG.RECT, -12.8, -10.2, 8.6, 7.6, 22 + hw * 0.24, PAL.ink)
  w(head, PRIM_IMG.RECT, -12.8, -10.2, 6.4, 5.4, 22 + hw * 0.24, PAL.hairMid)
  w(head, PRIM_IMG.RECT, 1.2, -14.8, 24.4, 23.0, -2, PAL.ink)
  w(head, PRIM_IMG.RECT, 1.4, -14.8, 21.2, 19.8, -2, PAL.skin)
  w(head, PRIM_IMG.RECT, -5.4, -14.2, 7.6, 18.6, -2, PAL.skinShade)
  w(head, PRIM_IMG.RECT, -0.4, -9.2, 3.4, 1.5, 0, PAL.blush, 0.45)
  w(head, PRIM_IMG.RECT, 10.2, -9.2, 2.8, 1.5, 0, PAL.blush, 0.45)
  w(head, PRIM_IMG.RECT, 1.4, -13.2, 5.4, 5.8, 0, PAL.eyeWhite)
  w(head, PRIM_IMG.RECT, 1.8, -13.8, 4.0, 3.2, 0, PAL.eyeDeep)
  w(head, PRIM_IMG.RECT, 1.8, -11.6, 4.0, 2.2, 0, PAL.eyeMid)
  w(head, PRIM_IMG.RECT, 1.8, -10.8, 2.6, 1.2, 0, PAL.eyeGlow, 0.85)
  w(head, PRIM_IMG.RECT, 1.3, -16.2, 6.2, 1.8, 3, PAL.ink)
  w(head, PRIM_IMG.RECT, 9.2, -13.2, 4.6, 5.6, 0, PAL.eyeWhite)
  w(head, PRIM_IMG.RECT, 9.0, -13.8, 3.6, 3.0, 0, PAL.eyeDeep)
  w(head, PRIM_IMG.RECT, 9.0, -11.6, 3.6, 2.2, 0, PAL.eyeMid)
  w(head, PRIM_IMG.RECT, 9.0, -10.8, 2.4, 1.2, 0, PAL.eyeGlow, 0.85)
  w(head, PRIM_IMG.RECT, 9.2, -16.2, 5.2, 1.8, -3, PAL.ink)
  w(head, PRIM_IMG.RECT, 1.4, -18.5, 5.4, 1.4, 8, PAL.brow)
  w(head, PRIM_IMG.RECT, 9.2, -18.5, 4.6, 1.4, -8, PAL.brow)
  w(head, PRIM_IMG.RECT, 5.8, -8.2, 4.2, 1.4, -10, PAL.ink, 0.88)
  w(head, PRIM_IMG.RECT, -1.8, -25.6, 19.6, 9.4, -8, PAL.ink)
  w(head, PRIM_IMG.RECT, -1.8, -25.6, 16.8, 7.0, -8, PAL.hairMid)
  w(head, PRIM_IMG.RECT, 6.4, -25.4, 13.4, 8.6, 12, PAL.ink)
  w(head, PRIM_IMG.RECT, 6.4, -25.4, 10.8, 6.2, 12, PAL.hairMid)
  w(head, PRIM_IMG.RECT, 5.2, -26.8, 9.4, 2.4, 6, PAL.hairHi)
  w(head, PRIM_IMG.RECT, -0.4, -30.2, 7.6, 7.0, -16 + hw * 0.42, PAL.ink)
  w(head, PRIM_IMG.RECT, -0.4, -30.2, 5.4, 5.0, -16 + hw * 0.42, PAL.hairHi)
  w(head, PRIM_IMG.RECT, 5.4, -30.4, 6.0, 6.2, 22 + hw * 0.48, PAL.ink)
  w(head, PRIM_IMG.RECT, 5.4, -30.4, 4.0, 4.4, 22 + hw * 0.48, PAL.hairMid)
  w(head, PRIM_IMG.RECT, -5.4, -20.6, 5.0, 8.2, 22, PAL.ink)
  w(head, PRIM_IMG.RECT, -5.4, -20.6, 3.2, 6.6, 22, PAL.hairMid)
  w(head, PRIM_IMG.RECT, -0.6, -20.4, 4.6, 7.6, -14, PAL.ink)
  w(head, PRIM_IMG.RECT, -0.6, -20.4, 2.8, 6.0, -14, PAL.hairHi)
  w(head, PRIM_IMG.RECT, 4.6, -19.2, 4.8, 10.6, 8, PAL.ink)
  w(head, PRIM_IMG.RECT, 4.6, -19.2, 3.0, 8.8, 8, PAL.hairMid)
  w(head, PRIM_IMG.RECT, 9.6, -20.8, 4.6, 7.2, -20, PAL.ink)
  w(head, PRIM_IMG.RECT, 9.6, -20.8, 2.8, 5.6, -20, PAL.hairHi)
  w(head, PRIM_IMG.RECT, -8.8, -16.8, 5.0, 9.6, 10, PAL.ink)
  w(head, PRIM_IMG.RECT, -8.8, -16.8, 3.2, 7.6, 10, PAL.hairMid)
  w(head, PRIM_IMG.RECT, 12.6, -16.6, 4.0, 9.0, -10, PAL.ink)
  w(head, PRIM_IMG.RECT, 12.6, -16.6, 2.2, 7.2, -10, PAL.hairMid)

  w(head, PRIM_IMG.ELLIPSE, -8.2, -8.8, 2.4, 2.4, 0, PAL.goldHi)
  w(head, PRIM_IMG.RECT, -8.2, -5.6, 3.8, 5.6, 0, PAL.ink)
  w(head, PRIM_IMG.RECT, -8.2, -5.6, 2.2, 4.0, 0, PAL.scarfHi)

  const mask = childFrame(head, -5.6, -25.4, -24)
  w(mask, PRIM_IMG.RECT, 0, 0, 14.4, 9.6, 0, PAL.ink)
  w(mask, PRIM_IMG.RECT, 0, 0, 11.8, 7.2, 0, PAL.maskWhite)
  w(mask, PRIM_IMG.RECT, -3.0, 0, 2.6, 6.8, -12, PAL.maskRed)
  w(mask, PRIM_IMG.RECT, 3.0, -2.0, 3.6, 1.8, 6, PAL.maskRed)
  w(mask, PRIM_IMG.RECT, -2.6, 0.8, 3.4, 1.4, -14, PAL.ink)
  w(mask, PRIM_IMG.RECT, 2.8, 0.8, 3.2, 1.4, 10, PAL.ink)
  w(mask, PRIM_IMG.RECT, 0.2, -1.6, 2.4, 2.4, 45, PAL.goldHi)

  const fSh = childFrame(torso, -4.5, -17.0, pose.frontArmA)
  const fEl = childFrame(fSh, 0, 9.5, pose.frontForeA)
  const fHand = childFrame(fEl, 0, 8.5, pose.swordA)
  w(fSh, PRIM_IMG.RECT, -0.2, 4.2, 9.8, 12.6, 0, PAL.ink)
  w(fSh, PRIM_IMG.RECT, -0.2, 4.2, 7.4, 10.4, 0, PAL.coatMid)
  w(fSh, PRIM_IMG.RECT, -0.6, -0.8, 12.6, 8.8, 10, PAL.ink)
  w(fSh, PRIM_IMG.RECT, -0.6, -0.6, 10.0, 6.4, 10, PAL.coatMid)
  w(fSh, PRIM_IMG.RECT, -0.4, -2.6, 10.4, 3.0, 10, PAL.scarfMid)
  w(fSh, PRIM_IMG.RECT, -3.4, -2.6, 2.6, 2.6, 45, PAL.goldHi)
  w(fEl, PRIM_IMG.RECT, 0, 4.0, 8.4, 12.0, 0, PAL.ink)
  w(fEl, PRIM_IMG.RECT, 0, 4.0, 6.2, 9.8, 0, PAL.shirt)
  w(fEl, PRIM_IMG.RECT, 0, 7.0, 6.4, 2.2, 0, PAL.goldMid)
  if (weaponAlpha > 0.02) {
    if (pose.weaponMode === WEAPON_BOW) addHydroBow(w, fHand, pose.aux0, weaponAlpha)
    else if (pose.weaponMode === WEAPON_POLEARM)
      addHydroPolearm(w, fHand, isGiantPolearm, weaponAlpha)
    else addHydroBlade(w, fHand, 1.0, weaponAlpha)
  }
  const fOff = pose.weaponMode === WEAPON_DAGGERS && weaponAlpha > 0.02 ? -2.6 : 0
  w(fHand, PRIM_IMG.RECT, fOff, 0, 6.4, 5.8, 0, PAL.ink)
  w(fHand, PRIM_IMG.RECT, fOff, 0, 4.4, 3.8, 0, PAL.shirt)
  if (pose.slashMode > 0) {
    const sp = clamp01(pose.slashProgress)
    const fade = sp < 0.2 ? sp / 0.2 : 1 - (sp - 0.2) / 0.8
    const fxOrigin = childFrame(torso, 12, -8, 0)
    if (pose.slashMode === 1 || pose.slashMode === 2) {
      const dir = pose.slashMode === 1 ? 1 : -1
      for (let i = 0; i < 6; i++) {
        const ang = (-56 + i * 21 + sp * 32) * dir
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
      const poleOrigin = childFrame(torso, 18, -8, 0)
      const spread = 24 + sp * 68
      w(
        poleOrigin,
        PRIM_IMG.RECT,
        spread * 0.5,
        0,
        spread * 1.35,
        13 * fade + 4,
        0,
        PAL.slashEdge,
        fade * 0.78,
        true
      )
      w(
        poleOrigin,
        PRIM_IMG.RECT,
        spread * 0.55,
        0,
        spread * 1.15,
        6.5 * fade + 2,
        0,
        PAL.slashMain,
        fade * 0.9,
        true
      )
      w(
        poleOrigin,
        PRIM_IMG.RECT,
        spread * 0.6,
        0,
        spread * 0.95,
        3.0,
        0,
        PAL.slashCore,
        fade * 0.98,
        true
      )
      addRiptideStar(
        w,
        poleOrigin,
        spread * 0.9,
        0,
        18 * fade + 4,
        sp * 60,
        PAL.slashMain,
        PAL.slashCore,
        fade * 0.94
      )
    } else if (pose.slashMode === 4) {
      const swOrigin = childFrame(root, pose.px, pose.py - 32, 0)
      const rad = 22 + sp * 52
      w(swOrigin, PRIM_IMG.ELLIPSE, 0, 0, rad * 2, rad * 2, 0, PAL.slashMain, fade * 0.22, true)
      for (let i = 0; i < 6; i++) {
        const f = childFrame(swOrigin, 0, 0, i * 60 + sp * 50)
        w(f, PRIM_IMG.RECT, rad, 0, 7, 15, 0, PAL.slashCyan, fade * 0.86, true)
        w(f, PRIM_IMG.RECT, rad - 2, 0, 3.2, 11, 0, PAL.slashCore, fade * 0.95, true)
      }
    } else if (pose.slashMode === 5) {
      const bowOrigin = childFrame(torso, 26, -10, 0)
      addRiptideStar(
        w,
        bowOrigin,
        0,
        0,
        32 * fade + 6,
        sp * 80,
        PAL.slashMain,
        PAL.slashCore,
        fade * 0.92
      )
      w(
        bowOrigin,
        PRIM_IMG.RECT,
        22 + sp * 30,
        0,
        36,
        9 * fade + 2,
        0,
        PAL.slashCyan,
        fade * 0.85,
        true
      )
    } else if (pose.slashMode === 6) {
      const qOrigin = childFrame(root, pose.px, pose.py - 34, 0)
      const spread = 42 + sp * 116
      w(
        qOrigin,
        PRIM_IMG.RECT,
        0,
        0,
        spread * 2.1,
        24 * fade + 6,
        0,
        PAL.slashEdge,
        fade * 0.72,
        true
      )
      w(
        qOrigin,
        PRIM_IMG.RECT,
        0,
        0,
        spread * 1.9,
        11 * fade + 4,
        0,
        PAL.slashMain,
        fade * 0.9,
        true
      )
      w(qOrigin, PRIM_IMG.RECT, 0, 0, spread * 1.7, 4.6, 0, PAL.white, fade * 0.98, true)
      for (const dir of [-1, 1]) {
        w(
          qOrigin,
          PRIM_IMG.RECT,
          dir * spread * 0.92,
          0,
          14,
          48 * fade + 10,
          dir * 18,
          PAL.slashCyan,
          fade * 0.92,
          true
        )
        addRiptideStar(
          w,
          qOrigin,
          dir * spread * 0.72,
          -16,
          20 * fade + 4,
          sp * 90 * dir,
          PAL.slashMain,
          PAL.slashCore,
          fade * 0.95
        )
      }
    } else if (pose.slashMode === 7) {
      const throwOrigin = childFrame(torso, 12, -16, 0)
      for (let i = 0; i < 5; i++) {
        const f = childFrame(throwOrigin, 0, 0, -58 + i * 24 + sp * 30)
        w(f, PRIM_IMG.RECT, 28, 0, 14 - i * 1.2, 4.2, 78, PAL.slashCyan, fade * 0.78, true)
        w(f, PRIM_IMG.RECT, 30, 0, 10 - i * 0.8, 2.0, 78, PAL.slashCore, fade * 0.95, true)
      }
    }
  }
  return countRef.n
}

export function renderTartagliaRig(
  out: RigBox[],
  startIdx: number,
  p: PlayerState,
  _heroProto: HeroProto,
  _behavior: HeroCombatBehavior,
  moveDef: MoveBalanceDef,
  effTime: number,
  _worldTime: number
): number {
  const defaultStance =
    p.actionState === 'm1' ||
    p.actionState === 'm2' ||
    p.actionState === 'm3' ||
    p.actionState === 'burst_melee'
      ? 'melee'
      : 'bow'
  const stance = getRuntimeStr(p, 'stance', defaultStance)
  const fallbackAlpha = p.actionState === 'idle' ? 0 : 1
  const weaponAlpha = getRuntimeNum(p, 'weaponAlpha', fallbackAlpha)
  return finalizeRigWithTrailsAndHurt(
    out,
    startIdx,
    p,
    PAL.afterimage,
    (count, footX, footY, facing, state, t, dur, overrideColor, alphaMul) => {
      const st =
        state === 'jump' || (!p.grounded && (state === 'idle' || state === 'run')) ? 'jump' : state
      const pose = getTartagliaPose(st, t, dur, stance, weaponAlpha, p.vy)
      return buildTartagliaPrims(
        out,
        count,
        footX,
        footY,
        facing,
        HERO_RIG_SCALE,
        pose,
        st,
        weaponAlpha,
        overrideColor,
        alphaMul
      )
    },
    effTime,
    moveDef.duration
  )
}
