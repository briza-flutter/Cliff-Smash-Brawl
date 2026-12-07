/**
 * 冒险岛风 2D RPG - 主角骨骼与纸娃娃渲染共用图元工具
 */

import type { PlayerState } from '../world/types'
import type { HeroCombatBehavior, MoveBalanceDef } from './combat_types'
import { clamp01, type RigBox } from './rig_common'
import type { HeroProto, SpritePart, WeaponBossTier, WeaponProto } from './types'

export const HERO_HURT_FLASH_COL: readonly [number, number, number, number] = [255, 212, 192, 255]

/** 计算主角 / AI / 远端玩家当前帧的柔和受击染色强度（0~1，极短指数衰减，不常驻泛白） */
export function resolveHeroHurtTintStrength(p: PlayerState, guardShatterFlash = false): number {
  let s = 0
  if (p.hurtBlinkTimer > 0) {
    s = clamp01(p.hurtBlinkTimer / 0.1)
  } else if (p.actionState === 'hurt' && p.actionTime < 0.09) {
    s = 1 - p.actionTime / 0.09
  }
  if (guardShatterFlash && s < 0.55) {
    s = 0.55
  }
  return s
}

export function writeRigSlot(
  out: RigBox[],
  count: number,
  x: number,
  y: number,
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
    slot = { x: 0, y: 0, w: 0, h: 0, rot: 0, r: 0, g: 0, b: 0, a: 0 }
    out.push(slot)
  }
  slot.x = x
  slot.y = y
  slot.w = w
  slot.h = h
  slot.rot = rot
  slot.r = r
  slot.g = g
  slot.b = b
  slot.a = a
  return count + 1
}

export function appendInvulnAuraBox(
  out: RigBox[],
  count: number,
  footX: number,
  footY: number,
  col: readonly [number, number, number] | readonly [number, number, number, number]
): number {
  return writeRigSlot(out, count, footX, footY - 40, 50, 88, 0, col[0], col[1], col[2], 38)
}

/** 霸体状态金黄护体光环 + 双侧坚盾光弧（供本地角色、联机对手与 AI 对手统一辨识） */
export function appendSuperArmorAuraBoxes(
  out: RigBox[],
  count: number,
  footX: number,
  footY: number,
  worldTime: number
): number {
  const pulse = 0.5 + 0.5 * Math.sin(worldTime * 11)
  const outerAlpha = Math.round(42 + pulse * 30)
  const edgeAlpha = Math.round(135 + pulse * 75)
  const expand = pulse * 3
  let idx = count
  idx = writeRigSlot(
    out,
    idx,
    footX,
    footY - 38,
    56 + expand * 2,
    84 + expand * 2,
    0,
    255,
    204,
    64,
    outerAlpha
  )
  idx = writeRigSlot(out, idx, footX - 28 - expand, footY - 38, 4, 62, -6, 255, 230, 118, edgeAlpha)
  idx = writeRigSlot(out, idx, footX + 28 + expand, footY - 38, 4, 62, 6, 255, 230, 118, edgeAlpha)
  return idx
}

export function resolveWeaponTierFromList(
  weapons: readonly WeaponProto[],
  weaponId: string
): WeaponBossTier {
  for (let i = 0; i < weapons.length; i++) {
    if (weapons[i].id === weaponId) {
      return weapons[i].bossTier
    }
  }
  return 0
}

function appendPartsListToRig(
  out: RigBox[],
  startIdx: number,
  parts: readonly SpritePart[],
  footX: number,
  footY: number,
  entityW: number,
  entityH: number,
  facing: 1 | -1,
  stride: number,
  atkSwing: number,
  overrideColor: readonly [number, number, number, number] | undefined,
  alphaScale: number,
  flashWhiteMix: number
): number {
  let idx = startIdx
  const baseX = footX - entityW * 0.5
  const baseY = footY - entityH
  const bodyBob = -Math.abs(stride) * 2

  for (let i = 0; i < parts.length; i++) {
    const part = parts[i]
    let dyOff = 0
    let dxOff = 0
    let rot = 0

    if (part.role === 'legL') {
      dyOff = stride * 3
    } else if (part.role === 'legR') {
      dyOff = -stride * 3
    } else if (part.role === 'body' || part.role === 'head' || part.role === 'accent') {
      dyOff = bodyBob
    } else if (part.role === 'weapon') {
      dxOff = facing * atkSwing * 12
      dyOff = bodyBob
      rot = facing * (-28 * atkSwing)
    }

    const px = facing > 0 ? baseX + part.dx : baseX + entityW - part.dx - part.w
    const cx = px + part.w * 0.5 + dxOff
    const cy = baseY + part.dy + part.h * 0.5 + dyOff
    const srcCol = overrideColor ?? part.color
    const isDark = srcCol[0] + srcCol[1] + srcCol[2] < 135
    const effMix = flashWhiteMix * (isDark ? 0.08 : 0.34)
    const inv = 1 - effMix
    const r = Math.round(srcCol[0] * inv + 255 * effMix)
    const g = Math.round(srcCol[1] * inv + 212 * effMix)
    const b = Math.round(srcCol[2] * inv + 192 * effMix)
    const a = Math.round(part.color[3] * alphaScale)

    idx = writeRigSlot(out, idx, cx, cy, part.w, part.h, rot, r, g, b, a)
  }

  return idx
}

export function renderPartsEntityRig(
  out: RigBox[],
  startIdx: number,
  p: PlayerState,
  heroProto: HeroProto,
  _behavior: HeroCombatBehavior,
  moveDef: MoveBalanceDef,
  effTime: number,
  _worldTime: number
): number {
  let idx = startIdx
  const footX = p.x + p.w * 0.5
  const footY = p.y + p.h
  const trailLen = p.trailSamples.length
  const startTrail = Math.max(0, trailLen - 2)

  for (let ti = startTrail; ti < trailLen; ti++) {
    const sample = p.trailSamples[ti]
    const alphaScale = ti === trailLen - 1 ? 0.26 : 0.14
    idx = appendPartsListToRig(
      out,
      idx,
      heroProto.parts,
      sample.footX,
      sample.footY,
      p.w,
      p.h,
      sample.facing,
      0,
      0,
      heroProto.themeColor,
      alphaScale,
      0
    )
  }

  if (p.invulnTimer > 0) {
    idx = appendInvulnAuraBox(out, idx, footX, footY, heroProto.themeColor)
  }

  const stride = p.actionState === 'run' ? Math.sin(effTime * 14) : 0
  const isAttack =
    p.actionState !== 'idle' &&
    p.actionState !== 'run' &&
    p.actionState !== 'dodge' &&
    p.actionState !== 'dodge_r' &&
    p.actionState !== 'hurt'
  const atkSwing = isAttack
    ? Math.sin(clamp01(effTime / Math.max(0.05, moveDef.duration)) * Math.PI)
    : 0
  const flashMix = resolveHeroHurtTintStrength(p)

  return appendPartsListToRig(
    out,
    idx,
    heroProto.parts,
    footX,
    footY,
    p.w,
    p.h,
    p.facing,
    stride,
    atkSwing,
    undefined,
    1.0,
    flashMix
  )
}
