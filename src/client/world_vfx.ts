/**
 * 竞技场与英雄战斗世界特效渲染器（重构版）
 *
 * 设计原则：
 * - 彻底摒弃“粗圆环 + 五角星”廉价拼装，改用高辨识度纯几何剪影与流线动效
 * - 角色防御/护体层严格互斥（仅显示最高优先级 1 项），避免多层光圈糊脸
 * - 全部图元经由 ShapeEmit / FxBoxEmit 写入 entity_renderer 高水位复用池，零新增控件、零 GC
 */

import {
  clamp01,
  easeOutCubic,
  FX_IMG,
  fxCrossSlash,
  fxCrown,
  fxDiamond,
  fxDroplet,
  fxFlame,
  fxGlow,
  fxPetal,
  fxRing,
  fxShield,
  fxSparkBurst,
  fxStreak,
  fxWindBlade,
  type Rgb,
  type ShapeEmit
} from './fx_shapes'
import type { MapleWorld } from './world'
import { KOTH_MATCH, KOTH_ZONES } from './world/smash/koth_rules'
import { PVP_ARENA_MAP_ID } from './world/pvp_rules'
import { isArenaBattleMapId, KOTH_ARENA_MAP_ID, SMASH_BLAST } from './world/smash/smash_rules'
import type { SmashFighterState, SmashState } from './world/smash/smash_types'

export type FxBoxEmit = (
  x: number,
  y: number,
  w: number,
  h: number,
  rot: number,
  r: number,
  g: number,
  b: number,
  a: number
) => void

const VFC = {
  WHITE: [255, 255, 255] as Rgb,
  INK: [22, 24, 34] as Rgb,
  GOLD: [250, 204, 21] as Rgb,
  GOLD_LIGHT: [254, 240, 138] as Rgb,
  GOLD_DEEP: [180, 130, 24] as Rgb,
  GALE: [52, 211, 153] as Rgb,
  GALE_LIGHT: [167, 243, 208] as Rgb,
  GALE_CYAN: [94, 234, 212] as Rgb,
  HYDRO: [56, 189, 248] as Rgb,
  HYDRO_LIGHT: [186, 230, 255] as Rgb,
  HYDRO_CORE: [224, 248, 255] as Rgb,
  PYRO: [249, 115, 22] as Rgb,
  PYRO_DEEP: [220, 38, 38] as Rgb,
  PYRO_LIGHT: [254, 215, 102] as Rgb,
  LANCE: [148, 198, 255] as Rgb,
  LANCE_TIP: [216, 180, 255] as Rgb,
  CRYSTAL_RIM: [168, 116, 18] as Rgb,
  PILLAR_IDLE: [192, 132, 252] as Rgb,
  RED: [239, 68, 68] as Rgb,
  BLUE: [56, 189, 248] as Rgb,
  CRIMSON: [244, 63, 94] as Rgb,
  AMBER: [245, 158, 11] as Rgb,
  CYAN_WHITE: [224, 252, 255] as Rgb
} as const

export function renderRiptideMark(
  emitShape: ShapeEmit,
  cx: number,
  cy: number,
  now: number
): void {
  const pulse = 1 + 0.1 * Math.sin(now * 9)
  const rot = Math.sin(now * 3.2) * 8
  fxGlow(emitShape, cx, cy, 30 * pulse, VFC.HYDRO, 82)
  fxCrossSlash(emitShape, cx, cy, 24 * pulse, 4.5, rot, VFC.HYDRO, VFC.HYDRO_CORE, 230)
}

function renderArenaSprings(
  smash: SmashState,
  smNow: number,
  emitShape: ShapeEmit,
  emitFxBox: FxBoxEmit
): void {
  for (let si = 0; si < smash.springs.length; si++) {
    const sp = smash.springs[si]
    const ready = sp.cdTimer <= 0
    emitFxBox(sp.x, sp.y - 2, sp.w + 4, 8, 0, 26, 36, 52, 235)
    const barCol = ready ? VFC.GALE_CYAN : ([96, 108, 128] as Rgb)
    emitFxBox(sp.x, sp.y - 5, sp.w - 4, 4, 0, barCol[0], barCol[1], barCol[2], ready ? 245 : 150)
    if (ready) {
      const lift1 = ((smNow * 1.4 + si * 0.4) % 1) * 16
      const lift2 = ((smNow * 1.4 + si * 0.4 + 0.5) % 1) * 16
      emitShape(
        FX_IMG.TRI,
        sp.x,
        sp.y - 12 - lift1,
        20,
        10,
        0,
        VFC.GALE_LIGHT[0],
        VFC.GALE_LIGHT[1],
        VFC.GALE_LIGHT[2],
        Math.round(230 * (1 - lift1 / 18))
      )
      emitShape(
        FX_IMG.TRI,
        sp.x,
        sp.y - 12 - lift2,
        16,
        8,
        0,
        VFC.GALE_CYAN[0],
        VFC.GALE_CYAN[1],
        VFC.GALE_CYAN[2],
        Math.round(210 * (1 - lift2 / 18))
      )
    }
  }
}

function renderArenaOrbs(
  smash: SmashState,
  smNow: number,
  emitShape: ShapeEmit,
  emitFxBox: FxBoxEmit
): void {
  for (let oi = 0; oi < smash.orbs.length; oi++) {
    const orb = smash.orbs[oi]
    const oy = orb.y + Math.sin(orb.bobPhase) * 5
    const glowCol =
      orb.kind === 'gale'
        ? VFC.GOLD
        : orb.kind === 'bomb'
          ? VFC.PYRO
          : orb.kind === 'lance'
            ? VFC.HYDRO
            : orb.kind === 'crystal'
              ? VFC.GOLD_LIGHT
              : VFC.GALE
    fxGlow(emitShape, orb.x, oy, 48, glowCol, 64)

    if (orb.kind === 'gale') {
      fxDiamond(emitShape, orb.x, oy, 22, 26, 0, VFC.INK, 240)
      fxDiamond(emitShape, orb.x, oy, 16, 20, 0, VFC.GOLD, 255)
      fxDiamond(emitShape, orb.x, oy, 9, 12, 0, VFC.GALE_LIGHT, 255)
      for (let wi = 0; wi < 2; wi++) {
        const ang = smNow * 4.0 + wi * Math.PI
        fxWindBlade(
          emitShape,
          orb.x + Math.cos(ang) * 19,
          oy + Math.sin(ang) * 12,
          16,
          4,
          (ang * 180) / Math.PI + 90,
          VFC.GALE_LIGHT,
          230
        )
      }
    } else if (orb.kind === 'lance') {
      emitShape(FX_IMG.RECT, orb.x - 2, oy, 30, 7, -28, 30, 34, 68, 255)
      emitShape(FX_IMG.RECT, orb.x - 2, oy, 26, 4, -28, 148, 198, 255, 255)
      emitShape(FX_IMG.TRI, orb.x + 11, oy - 7, 13, 13, 62, 216, 180, 255, 255)
      emitShape(
        FX_IMG.STAR4,
        orb.x + 12,
        oy - 8,
        14 + 3 * Math.sin(smNow * 16),
        5,
        -28,
        210,
        246,
        255,
        240
      )
    } else if (orb.kind === 'bomb') {
      emitShape(FX_IMG.DISC, orb.x, oy + 2, 26, 26, 0, 20, 22, 30, 255)
      emitShape(FX_IMG.DISC, orb.x, oy + 2, 20, 20, 0, 56, 62, 78, 255)
      emitShape(FX_IMG.DISC, orb.x - 4, oy - 3, 6, 6, 0, 186, 198, 220, 230)
      emitFxBox(orb.x + 6, oy - 10, 3, 9, 32, 214, 166, 72, 255)
      fxFlame(
        emitShape,
        orb.x + 10,
        oy - 13,
        12 + 2.5 * Math.sin(smNow * 20),
        Math.sin(smNow * 14) * 10,
        VFC.PYRO,
        245
      )
    } else if (orb.kind === 'crystal') {
      fxDiamond(emitShape, orb.x, oy, 22, 28, 0, VFC.CRYSTAL_RIM, 250)
      fxDiamond(emitShape, orb.x, oy, 16, 22, 0, VFC.GOLD, 255)
      fxDiamond(emitShape, orb.x - 1, oy - 2, 7, 12, 0, VFC.GOLD_LIGHT, 255)
    } else {
      emitFxBox(orb.x, oy - 12, 10, 7, 0, 22, 32, 28, 255)
      emitFxBox(orb.x, oy - 14, 7, 4, 0, 182, 132, 74, 255)
      emitShape(FX_IMG.DISC, orb.x, oy + 3, 24, 22, 0, 16, 48, 34, 255)
      emitShape(FX_IMG.DISC, orb.x, oy + 3, 18, 16, 0, 52, 211, 153, 255)
      emitShape(FX_IMG.DISC, orb.x, oy + 5, 11, 9, 0, 167, 243, 208, 255)
      emitShape(FX_IMG.DISC, orb.x - 4, oy - 1, 4, 4, 0, 255, 255, 255, 235)
    }
  }
}

interface FighterBoxView {
  readonly x: number
  readonly y: number
  readonly w: number
  readonly h: number
  readonly facing: number
  readonly hurt: boolean
}

function resolveFighterBoxView(world: MapleWorld, f: SmashFighterState): FighterBoxView | undefined {
  if (f.isPlayer) {
    return {
      x: world.player.x,
      y: world.player.y,
      w: world.player.w,
      h: world.player.h,
      facing: world.player.facing,
      hurt: world.player.actionState === 'hurt' && world.player.knockbackTimer > 0.12
    }
  }
  if (f.isRemote && f.pid !== undefined) {
    for (let ri = 0; ri < world.mp.remotes.length; ri++) {
      const rm = world.mp.remotes[ri]
      if (rm.pid === f.pid && !rm.dead) {
        return {
          x: rm.x,
          y: rm.y,
          w: rm.w,
          h: rm.h,
          facing: rm.facing,
          hurt: rm.actionState === 'hurt'
        }
      }
    }
    return undefined
  }
  if (f.actor !== undefined) {
    return {
      x: f.actor.x,
      y: f.actor.y,
      w: f.actor.w,
      h: f.actor.h,
      facing: f.actor.facing,
      hurt: f.actor.actionState === 'hurt' && f.actor.knockbackTimer > 0.12
    }
  }
  return undefined
}

function renderFighterHeldOrbMark(
  f: SmashFighterState,
  fBox: FighterBoxView,
  fi: number,
  smNow: number,
  emitShape: ShapeEmit
): void {
  if (f.heldOrb === '') return
  const fcx = fBox.x + fBox.w * 0.5
  const fcy = fBox.y + fBox.h * 0.5
  const ho = f.heldOrb
  const hoverX = fcx - fBox.facing * 24
  const hoverY = fBox.y + 8 + Math.sin(smNow * 4.6 + fi) * 4

  if (ho === 'bomb') {
    emitShape(FX_IMG.DISC, hoverX, hoverY, 15, 15, 0, 26, 28, 38, 245)
    fxFlame(emitShape, hoverX + 3, hoverY - 6, 9, Math.sin(smNow * 18) * 12, VFC.PYRO, 245)
  } else if (ho === 'lance') {
    const spX = fcx - fBox.facing * 20
    emitShape(FX_IMG.RECT, spX, fcy - 6, 26, 5, fBox.facing * -22, 148, 198, 255, 245)
    emitShape(
      FX_IMG.TRI,
      spX + fBox.facing * 11,
      fcy - 10,
      10,
      10,
      fBox.facing > 0 ? 68 : -68,
      216,
      180,
      255,
      255
    )
  } else if (ho === 'gale') {
    fxDiamond(emitShape, hoverX, hoverY, 12, 15, 0, VFC.GOLD, 245)
    fxDiamond(emitShape, hoverX, hoverY, 6, 9, 0, VFC.GALE_LIGHT, 255)
  } else {
    emitShape(FX_IMG.DISC, hoverX, hoverY, 13, 12, 0, 52, 211, 153, 245)
    emitShape(FX_IMG.DISC, hoverX - 2, hoverY - 2, 4, 4, 0, 255, 255, 255, 235)
  }
}

function renderFighterDefenseLayer(
  f: SmashFighterState,
  fBox: FighterBoxView,
  fi: number,
  smNow: number,
  emitShape: ShapeEmit
): void {
  const fcx = fBox.x + fBox.w * 0.5
  const fcy = fBox.y + fBox.h * 0.5

  // 严格互斥渲染：只绘制最高优先级的 1 层护体状态，彻底告别多环重叠
  if (f.comboProtectTimer > 0) {
    fxGlow(emitShape, fcx, fcy, 68, VFC.GOLD_LIGHT, 115)
    const rise = ((smNow * 2.2) % 1) * 18
    fxStreak(emitShape, fcx - 24, fcy + 14 - rise, fcx - 24, fcy - 16 - rise, 4, VFC.GOLD_LIGHT, 215)
    fxStreak(emitShape, fcx + 24, fcy + 14 - rise, fcx + 24, fcy - 16 - rise, 4, VFC.GOLD_LIGHT, 215)
    return
  }
  if (f.crystalShield > 0 && f.crystalShieldTimer > 0) {
    const bob = Math.sin(smNow * 4.2 + fi) * 4
    fxDiamond(emitShape, fcx - 26, fcy - 4 + bob, 12, 18, 0, VFC.CRYSTAL_RIM, 240)
    fxDiamond(emitShape, fcx - 26, fcy - 4 + bob, 8, 13, 0, VFC.GOLD, 255)
    fxDiamond(emitShape, fcx + 26, fcy + 4 - bob, 12, 18, 0, VFC.CRYSTAL_RIM, 240)
    fxDiamond(emitShape, fcx + 26, fcy + 4 - bob, 8, 13, 0, VFC.GOLD, 255)
    return
  }
  if (f.allyGuardTimer > 0) {
    fxRing(emitShape, fcx, fBox.y + fBox.h - 2, 56, 0.26, VFC.GOLD, 185)
    fxShield(emitShape, fcx + fBox.facing * 20, fcy - 10, 13, VFC.GOLD, 225)
    return
  }
  if (f.nectarBuffTimer > 0) {
    for (let pi = 0; pi < 3; pi++) {
      const ph = (smNow * 1.1 + pi * 0.33) % 1
      const ang = smNow * 2.6 + pi * 2.09
      fxPetal(
        emitShape,
        fcx + Math.cos(ang) * 24,
        fBox.y + fBox.h - 10 - ph * 46,
        10,
        (ang * 180) / Math.PI,
        VFC.GALE_LIGHT,
        Math.round(210 * (1 - ph))
      )
    }
  }
}

function renderArenaFighterStatuses(
  world: MapleWorld,
  smash: SmashState,
  smNow: number,
  isKothFx: boolean,
  emitShape: ShapeEmit
): void {
  for (let fi = 0; fi < smash.fighters.length; fi++) {
    const f = smash.fighters[fi]
    if (!f.alive) continue
    const fBox = resolveFighterBoxView(world, f)
    if (fBox === undefined) continue
    const fcx = fBox.x + fBox.w * 0.5
    const fcy = fBox.y + fBox.h * 0.5

    // A. 持有道具随身微标
    renderFighterHeldOrbMark(f, fBox, fi, smNow, emitShape)

    // B. 狂风超载疾风翼（替代双大粗圆环）
    if (f.galeBuffTimer > 0) {
      const wFlap = Math.sin(smNow * 16) * 8
      fxRing(emitShape, fcx, fBox.y + fBox.h - 2, 58, 0.28, VFC.GALE_CYAN, 175)
      fxWindBlade(
        emitShape,
        fcx - fBox.facing * 22,
        fcy - 10,
        28,
        6,
        fBox.facing * (-28 + wFlap),
        VFC.GALE_LIGHT,
        220
      )
      fxWindBlade(
        emitShape,
        fcx - fBox.facing * 20,
        fcy + 6,
        22,
        5,
        fBox.facing * (24 - wFlap),
        VFC.GOLD,
        205
      )
    }

    // C. 防御/护体层互斥渲染
    renderFighterDefenseLayer(f, fBox, fi, smNow, emitShape)

    // D. 攻击 / 标记 / 元素头顶与侧标
    if (f.justDodgeCounterTimer > 0) {
      emitShape(
        FX_IMG.STAR4,
        fcx + fBox.facing * 18,
        fcy - 4,
        26,
        7,
        fBox.facing * -25,
        186,
        238,
        255,
        240
      )
    }
    if (f.riptideTimer > 0) {
      renderRiptideMark(emitShape, fcx, fcy - 4, smNow)
    }
    if (f.elemAura === 'hydro') {
      fxDroplet(emitShape, fcx, fBox.y - 13, 14, VFC.HYDRO, 235)
    } else if (f.elemAura === 'pyro') {
      fxFlame(emitShape, fcx, fBox.y - 6, 15, Math.sin(smNow * 13 + fi) * 10, VFC.PYRO, 240)
    }
    if (!isKothFx && f.slot === smash.leadSlot) {
      const crownY = f.elemAura !== '' ? fBox.y - 31 : fBox.y - 18
      fxCrown(emitShape, fcx, crownY, 20, VFC.GOLD, 245)
    }
    if (fBox.hurt) {
      const fy = fBox.y - 12
      for (let di = 0; di < 2; di++) {
        const ang = smNow * 7.5 + di * Math.PI
        fxDiamond(
          emitShape,
          fcx + Math.cos(ang) * 15,
          fy + Math.sin(ang) * 4,
          7,
          9,
          (smNow * 240) % 360,
          VFC.GOLD_LIGHT,
          235
        )
      }
    }
  }

  // 推崖边界红光警戒（朝深渊侧贴边弧提示）
  if (!isKothFx) {
    const pcx = world.player.x + world.player.w * 0.5
    const pcy = world.player.y + world.player.h * 0.5
    const nearL = pcx < SMASH_BLAST.LEFT + 95
    const nearR = pcx > SMASH_BLAST.RIGHT - 95
    const nearB = world.player.y + world.player.h > SMASH_BLAST.BOTTOM - 95
    const nearT = pcy < SMASH_BLAST.TOP + 95
    if (nearL || nearR || nearB || nearT) {
      const warnA = Math.round(135 + 85 * Math.sin(smNow * 16))
      fxGlow(emitShape, pcx, pcy, 62, VFC.RED, warnA * 0.55)
      if (nearL || nearR) {
        const sx = nearL ? pcx - 32 : pcx + 32
        fxStreak(emitShape, sx, pcy - 26, sx, pcy + 26, 5, VFC.RED, warnA)
      } else {
        const sy = nearB ? pcy + 36 : pcy - 36
        fxStreak(emitShape, pcx - 26, sy, pcx + 26, sy, 5, VFC.RED, warnA)
      }
    }
  }
}

function renderKothZonesAndPillar(
  smash: SmashState,
  smNow: number,
  emitShape: ShapeEmit,
  emitFxBox: FxBoxEmit
): void {
  const k = smash.koth
  const az = KOTH_ZONES[k.activeZoneIdx]
  const zPulse = 0.72 + 0.28 * Math.sin(smNow * 5.2)
  const zCol =
    k.zoneState === 'red'
      ? VFC.RED
      : k.zoneState === 'blue'
        ? VFC.BLUE
        : k.zoneState === 'contested'
          ? VFC.GOLD
          : VFC.GALE_CYAN
  const azCx = az.x + az.w * 0.5
  const azBottom = az.y + az.h
  emitFxBox(
    azCx,
    azBottom - az.h * 0.5,
    az.w,
    az.h,
    0,
    zCol[0],
    zCol[1],
    zCol[2],
    Math.round(28 * zPulse)
  )
  emitFxBox(azCx, azBottom - 4, az.w, 6, 0, zCol[0], zCol[1], zCol[2], 230)
  emitFxBox(az.x + 3, azBottom - az.h * 0.5, 5, az.h, 0, zCol[0], zCol[1], zCol[2], 205)
  emitFxBox(az.x + az.w - 3, azBottom - az.h * 0.5, 5, az.h, 0, zCol[0], zCol[1], zCol[2], 205)
  // 矿点顶部双层悬浮菱形信标（替代丑五角星）
  const beaconY = az.y - 16 + Math.sin(smNow * 3.4) * 3
  fxDiamond(emitShape, azCx, beaconY, 18, 22, 0, VFC.INK, 230)
  fxDiamond(emitShape, azCx, beaconY, 12, 16, 0, zCol, 245)

  if (k.zoneTimer <= KOTH_MATCH.ZONE_PREVIEW_SEC) {
    const nz = KOTH_ZONES[k.nextZoneIdx]
    const preA = Math.round(80 + 70 * Math.sin(smNow * 10))
    const nzCx = nz.x + nz.w * 0.5
    const nzBottom = nz.y + nz.h
    emitFxBox(nzCx, nzBottom - 3, nz.w, 4, 0, 253, 224, 71, preA)
    emitFxBox(nz.x + 2, nzBottom - 48, 3, 96, 0, 253, 224, 71, preA)
    emitFxBox(nz.x + nz.w - 2, nzBottom - 48, 3, 96, 0, 253, 224, 71, preA)
  }

  if (k.pillarActive) {
    const pCol =
      k.pillarCapTeam === 'red'
        ? VFC.RED
        : k.pillarCapTeam === 'blue'
          ? VFC.BLUE
          : VFC.PILLAR_IDLE
    fxGlow(emitShape, k.pillarX, k.pillarY - 46, 86, pCol, 95)
    emitFxBox(k.pillarX, k.pillarY - 4, 44, 8, 0, 24, 20, 42, 235)
    emitFxBox(k.pillarX, k.pillarY - 48, 20, 88, 0, 24, 20, 42, 235)
    emitFxBox(k.pillarX, k.pillarY - 48, 12, 80, 0, pCol[0], pCol[1], pCol[2], 245)
    fxDiamond(emitShape, k.pillarX - 14, k.pillarY - 26, 8, 24, -22, pCol, 225)
    fxDiamond(emitShape, k.pillarX + 14, k.pillarY - 26, 8, 24, 22, pCol, 225)
    fxDiamond(emitShape, k.pillarX, k.pillarY - 98, 14, 18, 0, VFC.GOLD_LIGHT, 240)
    if (k.pillarProgress > 0) {
      const flow = (smNow * 2.2) % 1
      fxStreak(
        emitShape,
        k.pillarX - 24 * (1 - flow),
        k.pillarY - 12 - flow * 76,
        k.pillarX - 18 * (1 - flow),
        k.pillarY - 24 - flow * 76,
        3.5,
        pCol,
        215
      )
      fxStreak(
        emitShape,
        k.pillarX + 24 * (1 - flow),
        k.pillarY - 12 - flow * 76,
        k.pillarX + 18 * (1 - flow),
        k.pillarY - 24 - flow * 76,
        3.5,
        pCol,
        215
      )
    }
    emitFxBox(k.pillarX, k.pillarY - 116, 68, 8, 0, 16, 18, 28, 220)
    const fillW = Math.max(0, Math.round(64 * (k.pillarProgress / 100)))
    if (fillW > 0) {
      emitFxBox(
        k.pillarX - 32 + fillW * 0.5,
        k.pillarY - 116,
        fillW,
        5,
        0,
        pCol[0],
        pCol[1],
        pCol[2],
        255
      )
    }
  }

  // 破阵震荡炮 1.2s 预警光柱 & 爆裂冲击特效
  if (k.cannonActive) {
    const tz = KOTH_ZONES[k.cannonTargetZoneIdx]
    const tzCx = tz.x + tz.w * 0.5
    const tzBottom = tz.y + tz.h
    const prog = clamp01(1 - k.cannonTimer / KOTH_MATCH.CANNON_TELEGRAPH_SEC)
    const cCol = k.cannonTeam === 'blue' ? VFC.BLUE : VFC.RED
    const warnAlpha = Math.round(70 + 135 * (0.5 + 0.5 * Math.sin(smNow * 24)))
    emitFxBox(tzCx, tzBottom - tz.h * 0.5, tz.w, tz.h, 0, 248, 82, 82, Math.round(45 + 65 * prog))
    emitFxBox(tzCx, tzBottom - 210, 14 + Math.round(28 * prog), 420, 0, cCol[0], cCol[1], cCol[2], warnAlpha)
    emitFxBox(tzCx, tzBottom - 6, tz.w, 10, 0, 250, 204, 21, warnAlpha)
    const barY = tzBottom - Math.round((1 - prog) * tz.h)
    emitFxBox(tzCx, barY, tz.w, 4, 0, 254, 240, 138, 240)
  } else if (k.cannonBlastFxTimer > 0) {
    const tz = KOTH_ZONES[k.cannonTargetZoneIdx]
    const tzCx = tz.x + tz.w * 0.5
    const tzBottom = tz.y + tz.h
    const ratio = clamp01(k.cannonBlastFxTimer / 0.6)
    const blastCol = k.cannonTeam === 'blue' ? VFC.BLUE : VFC.GOLD_LIGHT
    fxGlow(emitShape, tzCx, tzBottom - 54, 180 * (1.2 - ratio * 0.5), blastCol, Math.round(220 * ratio))
    emitFxBox(tzCx, tzBottom - 210, Math.round(tz.w * 0.6 * ratio), 420, 0, 254, 249, 195, Math.round(230 * ratio))
  }
}

function renderSmashWeatherWind(smash: SmashState, smNow: number, emitShape: ShapeEmit): void {
  if (
    smash.phase !== 'fighting' ||
    smash.eventTimer <= 0 ||
    (smash.eventKind !== 'wind_left' && smash.eventKind !== 'wind_right')
  ) {
    return
  }
  const wDir = smash.eventKind === 'wind_right' ? 1 : -1
  for (let wi = 0; wi < 6; wi++) {
    const span = 1280
    const spd = 640 + (wi % 3) * 110
    const rawOffset = (smNow * spd + wi * 220) % span
    const wx = wDir > 0 ? 640 + rawOffset : 1920 - rawOffset
    const wy = 220 + wi * 78 + Math.sin(smNow * 4 + wi) * 10
    const len = 76 + (wi % 2) * 32
    fxWindBlade(emitShape, wx, wy, len, 4.5, 0, VFC.GALE_LIGHT, 145)
  }
}

export function renderArenaWorldVfx(
  world: MapleWorld,
  emitShape: ShapeEmit,
  emitFxBox: FxBoxEmit
): void {
  const inArena = isArenaBattleMapId(world.currentMap.id)
  const inPvpTraining = world.currentMap.id === PVP_ARENA_MAP_ID && world.pvp.phase === 'training'
  if (!inArena && !inPvpTraining) return
  const smash = world.smash
  const smNow = world.worldTime
  const isKothFx = world.currentMap.id === KOTH_ARENA_MAP_ID || inPvpTraining

  if (inArena) {
    renderArenaSprings(smash, smNow, emitShape, emitFxBox)
  }
  renderArenaOrbs(smash, smNow, emitShape, emitFxBox)
  if (smash.phase === 'fighting' || inPvpTraining) {
    renderArenaFighterStatuses(world, smash, smNow, isKothFx, emitShape)
  }
  if (
    world.currentMap.id === KOTH_ARENA_MAP_ID &&
    (smash.phase === 'countdown' || smash.phase === 'fighting')
  ) {
    renderKothZonesAndPillar(smash, smNow, emitShape, emitFxBox)
  }
  if (inArena && !isKothFx) {
    renderSmashWeatherWind(smash, smNow, emitShape)
  }
}

export function renderHeroProjectilesAndFieldsVfx(
  world: MapleWorld,
  emitShape: ShapeEmit
): void {
  for (let pi = 0; pi < world.heroProjectiles.length; pi++) {
    const pr = world.heroProjectiles[pi]
    const cx = pr.x + pr.w * 0.5
    const cy = pr.y + pr.h * 0.5
    if (pr.kind === 'dawn_phoenix') {
      const f = pr.facing
      const sc = 1.08
      const flap = Math.sin(pr.age * 24) * 20
      const fade = pr.age > pr.maxAge - 0.25 ? clamp01((pr.maxAge - pr.age) / 0.25) : 1
      fxGlow(emitShape, cx - f * 4 * sc, cy, 68 * sc, VFC.PYRO, 72 * fade)
      emitShape(
        FX_IMG.RECT,
        cx - f * 8 * sc,
        cy - 18 * sc,
        42 * sc,
        14 * sc,
        f * (-26 + flap),
        220,
        38,
        38,
        Math.round(224 * fade)
      )
      emitShape(
        FX_IMG.RECT,
        cx - f * 6 * sc,
        cy - 18 * sc,
        34 * sc,
        7.5 * sc,
        f * (-26 + flap),
        254,
        240,
        138,
        Math.round(245 * fade)
      )
      emitShape(
        FX_IMG.RECT,
        cx - f * 8 * sc,
        cy + 18 * sc,
        42 * sc,
        14 * sc,
        f * (26 - flap),
        220,
        38,
        38,
        Math.round(224 * fade)
      )
      emitShape(
        FX_IMG.RECT,
        cx - f * 6 * sc,
        cy + 18 * sc,
        34 * sc,
        7.5 * sc,
        f * (26 - flap),
        254,
        240,
        138,
        Math.round(245 * fade)
      )
      emitShape(
        FX_IMG.RECT,
        cx + f * 4 * sc,
        cy,
        48 * sc,
        18 * sc,
        0,
        249,
        115,
        22,
        Math.round(235 * fade)
      )
      emitShape(
        FX_IMG.RECT,
        cx + f * 8 * sc,
        cy,
        36 * sc,
        9 * sc,
        0,
        254,
        240,
        138,
        Math.round(250 * fade)
      )
      emitShape(
        FX_IMG.RECT,
        cx + f * 28 * sc,
        cy - 2 * sc,
        12 * sc,
        10 * sc,
        f * 14,
        254,
        240,
        138,
        Math.round(250 * fade)
      )
      emitShape(
        FX_IMG.RECT,
        cx - f * 28 * sc,
        cy - 5 * sc,
        26 * sc,
        6 * sc,
        f * -10,
        249,
        115,
        22,
        Math.round(204 * fade)
      )
      emitShape(
        FX_IMG.RECT,
        cx - f * 28 * sc,
        cy + 5 * sc,
        26 * sc,
        6 * sc,
        f * 10,
        220,
        38,
        38,
        Math.round(204 * fade)
      )
    } else if (pr.kind === 'item_bomb') {
      fxGlow(emitShape, cx, cy, 42, VFC.PYRO, 95)
      fxStreak(emitShape, cx, cy, cx - pr.facing * 24, cy - pr.vy * 0.03, 10, VFC.PYRO, 145)
      emitShape(FX_IMG.DISC, cx, cy, 24, 24, 0, 24, 26, 36, 255)
      emitShape(FX_IMG.DISC, cx, cy, 16, 16, 0, 249, 115, 22, 235)
      fxFlame(emitShape, cx - pr.facing * 10, cy - 6, 14, pr.facing * -25, VFC.PYRO_LIGHT, 245)
    } else if (pr.kind === 'item_lance') {
      const pf = pr.facing
      fxGlow(emitShape, cx, cy, 46, VFC.LANCE, 120)
      fxStreak(emitShape, cx - pf * 32, cy, cx + pf * 8, cy, 8, VFC.LANCE_TIP, 215)
      fxStreak(emitShape, cx - pf * 24, cy, cx + pf * 14, cy, 4, VFC.HYDRO_CORE, 255)
      emitShape(FX_IMG.TRI, cx + pf * 22, cy, 16, 18, pf > 0 ? 90 : -90, 255, 255, 255, 255)
    } else {
      const isBurst = pr.kind === 'burst_arrow'
      const isRip = pr.kind === 'riptide_arrow'
      const ang = (Math.atan2(pr.vy, pr.vx) * 180) / Math.PI
      const rad = (ang * Math.PI) / 180
      const tailLen = isBurst ? 42 : 26
      const col = isBurst ? VFC.HYDRO_LIGHT : isRip ? VFC.HYDRO : VFC.BLUE
      fxGlow(emitShape, cx, cy, isBurst ? 56 : isRip ? 28 : 20, col, isBurst ? 135 : 90)
      fxStreak(
        emitShape,
        cx - Math.cos(rad) * tailLen,
        cy - Math.sin(rad) * tailLen,
        cx + Math.cos(rad) * 6,
        cy + Math.sin(rad) * 6,
        isBurst ? 10 : 4.5,
        VFC.HYDRO_CORE,
        240
      )
      emitShape(
        FX_IMG.TRI,
        cx + Math.cos(rad) * (isBurst ? 12 : 8),
        cy + Math.sin(rad) * (isBurst ? 12 : 8),
        isBurst ? 20 : 11,
        isBurst ? 22 : 12,
        ang + 90,
        255,
        255,
        255,
        250
      )
    }
  }

  for (let fi = 0; fi < world.heroFields.length; fi++) {
    const f = world.heroFields[fi]
    const p = clamp01(f.age / Math.max(0.01, f.maxAge))
    const fade = 1 - p
    const eased = easeOutCubic(p)

    if (f.kind === 'dandelion_field') {
      const d = f.radius * 2
      const isPyroField = f.infusedElem === 'pyro'
      const isHydroField = f.infusedElem === 'hydro'
      const mainC = isPyroField ? VFC.PYRO : isHydroField ? VFC.HYDRO : VFC.GALE
      const rimC = isPyroField
        ? VFC.PYRO_LIGHT
        : isHydroField
          ? VFC.HYDRO_LIGHT
          : VFC.GALE_LIGHT
      // 仅在地面绘制 1 层极薄透视光域 + 极细边线，不遮挡人物
      emitShape(
        FX_IMG.GLOW,
        f.x,
        f.y - 2,
        d,
        d * 0.28,
        0,
        mainC[0],
        mainC[1],
        mainC[2],
        Math.round(78 * fade)
      )
      fxRing(emitShape, f.x, f.y - 2, d, 0.25, rimC, 195 * fade)
      for (let si = 0; si < 5; si++) {
        const ph = (world.worldTime * 0.85 + si * 0.2) % 1
        const px = f.x + Math.sin(world.worldTime * 1.9 + si * 1.4) * (f.radius * 0.72)
        const py = f.y - 8 - ph * 58
        const pa = 215 * fade * (1 - ph * 0.5)
        if (isPyroField) {
          fxFlame(emitShape, px, py, 12, Math.sin(world.worldTime * 10 + si) * 12, VFC.PYRO, pa)
        } else if (isHydroField) {
          fxDroplet(emitShape, px, py, 12, VFC.HYDRO, pa)
        } else {
          fxPetal(emitShape, px, py, 11, (world.worldTime * 90 + si * 40) % 360, rimC, pa)
        }
      }
    } else if (f.kind === 'clash_spark') {
      const len = f.radius * (0.9 + 0.72 * eased)
      fxGlow(emitShape, f.x, f.y, len * 1.3, VFC.GOLD_LIGHT, 185 * fade)
      fxRing(emitShape, f.x, f.y, len * (1.1 + 0.95 * eased), 0.36, VFC.GOLD, 230 * fade)
      fxRing(emitShape, f.x, f.y, len * (0.72 + 0.7 * eased), 0.24, VFC.WHITE, 210 * fade)
      fxCrossSlash(emitShape, f.x, f.y, len * 1.15, 7, p * 28, VFC.GOLD, VFC.WHITE, 255 * fade)
      for (let si = 0; si < 6; si++) {
        const ang = (si / 6) * Math.PI * 2 + 0.35
        const r0 = len * (0.18 + 0.48 * eased)
        const r1 = r0 + (si % 2 === 0 ? 30 : 20) * fade + 8
        fxStreak(
          emitShape,
          f.x + Math.cos(ang) * r0,
          f.y + Math.sin(ang) * r0,
          f.x + Math.cos(ang) * r1,
          f.y + Math.sin(ang) * r1,
          si % 2 === 0 ? 4.5 : 3.2,
          si % 2 === 0 ? VFC.WHITE : VFC.GOLD_LIGHT,
          245 * fade
        )
      }
    } else if (f.kind === 'clash_crush') {
      const len = f.radius * (0.95 + 0.78 * eased)
      fxGlow(emitShape, f.x, f.y, len * 1.35, VFC.CRIMSON, 195 * fade)
      fxRing(emitShape, f.x, f.y, len * (1.15 + 1.0 * eased), 0.38, VFC.CRIMSON, 235 * fade)
      fxCrossSlash(emitShape, f.x, f.y, len * 1.22, 8.5, p * 22, VFC.CRIMSON, VFC.WHITE, 255 * fade)
      for (let si = 0; si < 4; si++) {
        const ang = (si / 4) * Math.PI * 2 + 0.55
        const r0 = len * (0.2 + 0.52 * eased)
        const r1 = r0 + 34 * fade + 10
        fxStreak(
          emitShape,
          f.x + Math.cos(ang) * r0,
          f.y + Math.sin(ang) * r0,
          f.x + Math.cos(ang) * r1,
          f.y + Math.sin(ang) * r1,
          4.8,
          si % 2 === 0 ? VFC.AMBER : VFC.GOLD_LIGHT,
          250 * fade
        )
      }
    } else if (f.kind === 'just_dodge_ring') {
      const inR = f.radius * (0.75 + 1.15 * eased)
      const outR = f.radius * (1.05 + 1.35 * eased)
      fxGlow(emitShape, f.x, f.y, f.radius * 1.45, VFC.GOLD_LIGHT, 135 * fade)
      fxRing(emitShape, f.x, f.y, inR, 0.34, VFC.GOLD, 240 * fade)
      fxRing(emitShape, f.x, f.y, outR, 0.28, VFC.WHITE, 230 * fade)
      emitShape(
        FX_IMG.STAR4,
        f.x,
        f.y,
        42 * fade + 10,
        14 * fade + 4,
        0,
        255,
        250,
        210,
        Math.round(250 * fade)
      )
      for (let si = 0; si < 4; si++) {
        const sxSign = si % 2 === 0 ? -1 : 1
        const sySign = si < 2 ? -1 : 1
        const ox = sxSign * (14 + 28 * eased)
        const oy = sySign * (8 + 12 * eased)
        fxStreak(
          emitShape,
          f.x + ox - sxSign * 26,
          f.y + oy - sySign * 11,
          f.x + ox + sxSign * 14,
          f.y + oy + sySign * 6,
          si < 2 ? 3.8 : 3.0,
          si < 2 ? VFC.WHITE : VFC.GOLD_LIGHT,
          235 * fade
        )
      }
    } else if (f.kind === 'escape_burst') {
      const spread = f.radius * (0.38 + 0.72 * eased)
      fxGlow(emitShape, f.x, f.y, f.radius * 1.25, VFC.GALE_CYAN, 130 * fade)
      fxRing(emitShape, f.x, f.y, f.radius * (0.9 + 1.1 * eased), 0.32, VFC.CYAN_WHITE, 225 * fade)
      fxWindBlade(emitShape, f.x - spread * 0.65, f.y - 6 - 10 * eased, 34, 6.5, -28, VFC.GALE_CYAN, 235 * fade)
      fxWindBlade(emitShape, f.x + spread * 0.65, f.y - 6 - 10 * eased, 34, 6.5, 28, VFC.GALE_CYAN, 235 * fade)
      fxWindBlade(emitShape, f.x - spread * 0.48, f.y + 8 - 8 * eased, 24, 4.8, -28, VFC.CYAN_WHITE, 215 * fade)
      fxWindBlade(emitShape, f.x + spread * 0.48, f.y + 8 - 8 * eased, 24, 4.8, 28, VFC.CYAN_WHITE, 215 * fade)
      fxStreak(emitShape, f.x - 10, f.y + 8, f.x - spread * 0.9, f.y - 24 - 14 * eased, 3.2, VFC.CYAN_WHITE, 220 * fade)
      fxStreak(emitShape, f.x + 10, f.y + 8, f.x + spread * 0.9, f.y - 24 - 14 * eased, 3.2, VFC.CYAN_WHITE, 220 * fade)
    } else if (f.kind === 'counter_flash') {
      const isPyro = f.infusedElem === 'pyro'
      const mainC = isPyro ? VFC.CRIMSON : VFC.GOLD
      const subC = isPyro ? VFC.AMBER : VFC.WHITE
      const sz = f.radius * (0.7 + 0.85 * eased)
      fxGlow(emitShape, f.x, f.y, sz * 1.15, mainC, 160 * fade)
      fxRing(emitShape, f.x, f.y, sz * 1.45, 0.3, subC, 225 * fade)
      fxDiamond(emitShape, f.x, f.y, sz * 0.56, sz * 0.86, 0, mainC, 220 * fade)
      fxCrossSlash(emitShape, f.x, f.y, sz * 1.25, 6.5, isPyro ? 12 : -12, mainC, VFC.WHITE, 250 * fade)
    } else if (f.kind === 'pillar_pulse') {
      const pCol =
        f.infusedElem === 'pyro'
          ? VFC.RED
          : f.infusedElem === 'hydro'
            ? VFC.BLUE
            : VFC.PILLAR_IDLE
      const climbY = f.y - p * 84
      fxRing(emitShape, f.x, climbY, f.radius * (0.95 + 0.45 * eased), 0.34, pCol, 240 * fade)
      fxStreak(emitShape, f.x, f.y + 6, f.x, f.y - 90, 5.5, pCol, 210 * fade)
      fxDiamond(emitShape, f.x - 16 - 8 * eased, climbY, 8, 13, 0, VFC.WHITE, 230 * fade)
      fxDiamond(emitShape, f.x + 16 + 8 * eased, climbY, 8, 13, 0, pCol, 230 * fade)
      emitShape(FX_IMG.STAR4, f.x, f.y - 86, 26 * fade + 6, 8 * fade + 2, p * 45, 255, 255, 255, Math.round(235 * fade))
    } else if (f.kind === 'shield_block') {
      const sc = 0.8 + 0.45 * eased
      fxShield(emitShape, f.x, f.y, 26 * sc, VFC.GOLD, 220 * fade)
      fxRing(emitShape, f.x, f.y, f.radius * (1.1 + 0.9 * eased), 0.34, VFC.AMBER, 225 * fade)
      fxStreak(emitShape, f.x - 18, f.y - 12, f.x - 36 - 14 * eased, f.y - 26 - 10 * eased, 3.2, VFC.GOLD_LIGHT, 230 * fade)
      fxStreak(emitShape, f.x + 18, f.y - 12, f.x + 36 + 14 * eased, f.y - 26 - 10 * eased, 3.2, VFC.GOLD_LIGHT, 230 * fade)
      fxStreak(emitShape, f.x, f.y - 18, f.x, f.y - 40 - 14 * eased, 3.2, VFC.WHITE, 220 * fade)
    } else if (f.kind === 'shield_break') {
      const sz = f.radius * (0.8 + 0.85 * eased)
      fxGlow(emitShape, f.x, f.y, sz * 1.25, VFC.AMBER, 170 * fade)
      fxRing(emitShape, f.x, f.y, sz * 1.65, 0.32, VFC.CRIMSON, 235 * fade)
      for (let si = 0; si < 4; si++) {
        const ang = (si / 4) * Math.PI * 2 + 0.5
        const dist = f.radius * (0.22 + 0.88 * eased)
        const sx = f.x + Math.cos(ang) * dist
        const sy = f.y + Math.sin(ang) * dist * 0.72 + p * p * 26
        fxDiamond(emitShape, sx, sy, 10 * fade + 4, 15 * fade + 5, (ang * 180) / Math.PI + p * 180, si % 2 === 0 ? VFC.AMBER : VFC.GOLD_LIGHT, 245 * fade)
      }
    } else if (f.kind === 'spike_impact') {
      const spread = f.radius * (0.45 + 0.75 * eased)
      fxStreak(emitShape, f.x, f.y - 68, f.x, f.y + 18, 10 * fade + 2, VFC.CRIMSON, 220 * fade)
      fxStreak(emitShape, f.x, f.y - 64, f.x, f.y + 16, 4.5 * fade + 1, VFC.WHITE, 245 * fade)
      fxRing(emitShape, f.x, f.y + 12, spread * 2.1, 0.28, VFC.AMBER, 235 * fade)
      fxCrossSlash(emitShape, f.x, f.y, spread * 1.05, 6.5, 0, VFC.CRIMSON, VFC.WHITE, 245 * fade)
      fxStreak(emitShape, f.x - 10, f.y + 10, f.x - spread, f.y + 22, 3.6, VFC.GOLD_LIGHT, 235 * fade)
      fxStreak(emitShape, f.x + 10, f.y + 10, f.x + spread, f.y + 22, 3.6, VFC.GOLD_LIGHT, 235 * fade)
    } else if (f.kind === 'spring_boost') {
      const lift = eased * 54
      fxRing(emitShape, f.x, f.y - 4, f.radius * (0.85 + 0.75 * eased), 0.28, VFC.GALE_CYAN, 225 * fade)
      fxWindBlade(emitShape, f.x - 14, f.y - 12 - lift * 0.65, 24, 5.2, -32, VFC.GALE_LIGHT, 235 * fade)
      fxWindBlade(emitShape, f.x + 14, f.y - 12 - lift * 0.65, 24, 5.2, 32, VFC.GALE_LIGHT, 235 * fade)
      fxWindBlade(emitShape, f.x, f.y - 26 - lift, 28, 5.5, 0, VFC.CYAN_WHITE, 235 * fade)
      fxStreak(emitShape, f.x - 16, f.y, f.x - 16, f.y - 42 - lift * 0.5, 3.2, VFC.GALE_CYAN, 210 * fade)
      fxStreak(emitShape, f.x + 16, f.y, f.x + 16, f.y - 42 - lift * 0.5, 3.2, VFC.GALE_CYAN, 210 * fade)
    } else if (f.kind === 'respawn_beam') {
      const beamW = 24 * (1 - p * 0.75) + 4
      fxStreak(emitShape, f.x, f.y, f.x, f.y - 120, beamW, VFC.GALE_CYAN, 170 * fade)
      fxStreak(emitShape, f.x, f.y, f.x, f.y - 116, beamW * 0.42, VFC.WHITE, 235 * fade)
      fxRing(emitShape, f.x, f.y - 2, f.radius * (1.2 - 0.35 * eased), 0.3, VFC.GOLD_LIGHT, 225 * fade)
      fxDiamond(emitShape, f.x - 18, f.y - 18 - p * 56, 8, 12, 0, VFC.GOLD_LIGHT, 225 * fade)
      fxDiamond(emitShape, f.x + 18, f.y - 28 - p * 64, 8, 12, 0, VFC.CYAN_WHITE, 225 * fade)
    } else if (f.kind === 'vaporize_burst') {
      fxGlow(emitShape, f.x, f.y, f.radius * 1.7, VFC.PYRO_LIGHT, 155 * fade)
      fxRing(emitShape, f.x, f.y, f.radius * (1.0 + 0.9 * eased), 0.36, VFC.PYRO, 225 * fade)
      for (let vi = 0; vi < 4; vi++) {
        const ang = (vi / 4) * Math.PI * 2 + 0.45
        const dist = f.radius * (0.28 + 0.58 * eased)
        const vx = f.x + Math.cos(ang) * dist
        const vy = f.y + Math.sin(ang) * dist * 0.65 - p * 34
        const cloudSz = 34 * (0.65 + 0.55 * eased)
        emitShape(FX_IMG.GLOW, vx, vy, cloudSz, cloudSz, 0, 240, 249, 255, Math.round(185 * fade))
        fxStreak(
          emitShape,
          f.x,
          f.y,
          f.x + Math.cos(ang) * (dist + 18),
          f.y + Math.sin(ang) * (dist + 18),
          4.5,
          vi % 2 === 0 ? VFC.PYRO : VFC.HYDRO,
          230 * fade
        )
      }
    } else if (f.kind === 'swirl_burst') {
      const r = f.radius * (0.35 + 0.65 * eased)
      const subC = f.infusedElem === 'pyro' ? VFC.PYRO : VFC.HYDRO
      fxGlow(emitShape, f.x, f.y, r * 1.35, VFC.GALE_CYAN, 115 * fade)
      fxRing(emitShape, f.x, f.y, r * 2, 0.32, VFC.GALE_LIGHT, 185 * fade)
      for (let wi = 0; wi < 4; wi++) {
        const ang = (wi / 4) * Math.PI * 2 + p * 3.8
        fxWindBlade(
          emitShape,
          f.x + Math.cos(ang) * r,
          f.y + Math.sin(ang) * r * 0.55,
          44 * (0.6 + 0.4 * fade),
          7,
          (ang * 180) / Math.PI + 90,
          wi % 2 === 0 ? VFC.GALE : subC,
          230 * fade
        )
      }
    } else if (f.kind === 'riptide_burst') {
      const sz = f.radius * 2 * (0.65 + 0.5 * eased)
      fxGlow(emitShape, f.x, f.y, sz * 0.9, VFC.HYDRO, 145 * fade)
      fxRing(emitShape, f.x, f.y, sz * 1.1, 0.34, VFC.HYDRO_LIGHT, 215 * fade)
      fxCrossSlash(emitShape, f.x, f.y, sz, 7, p * 18, VFC.HYDRO, VFC.HYDRO_CORE, 245 * fade)
      for (let ri = 0; ri < 4; ri++) {
        const ang = (ri / 4) * Math.PI * 2 + 0.3
        const d = f.radius * (0.32 + 0.65 * eased)
        fxPetal(
          emitShape,
          f.x + Math.cos(ang) * d,
          f.y + Math.sin(ang) * d,
          14,
          (ang * 180) / Math.PI,
          VFC.HYDRO_LIGHT,
          230 * fade
        )
      }
    } else if (f.kind === 'item_bomb_blast') {
      const sz = f.radius * 2 * (0.3 + 0.72 * eased)
      fxGlow(emitShape, f.x, f.y, sz * 0.85, VFC.PYRO, 195 * fade, 0.45)
      const flameR = f.radius * (0.22 + 0.62 * eased)
      const flameSz = 30 * (0.5 + 0.5 * fade)
      for (let bi = 0; bi < 5; bi++) {
        const ang = (bi / 5) * Math.PI * 2 - 0.3
        fxFlame(
          emitShape,
          f.x + Math.cos(ang) * flameR,
          f.y + Math.sin(ang) * flameR * 0.72,
          flameSz,
          Math.cos(ang) * 28,
          bi % 2 === 0 ? VFC.PYRO : VFC.PYRO_DEEP,
          235 * fade
        )
      }
      fxSparkBurst(emitShape, f.x, f.y, p, 6, f.radius * 0.92, 3.1, VFC.PYRO_LIGHT, 245, 18, 55)
    } else if (f.kind === 'item_gale_burst') {
      const sz = f.radius * 2 * (0.28 + 0.74 * eased)
      fxGlow(emitShape, f.x, f.y, sz * 0.56, VFC.GALE_CYAN, 130 * fade)
      fxRing(emitShape, f.x, f.y, sz, 0.34, VFC.GALE_LIGHT, 200 * fade)
      const swirlR = f.radius * (0.25 + 0.68 * eased)
      for (let wi = 0; wi < 6; wi++) {
        const ang = (wi / 6) * Math.PI * 2 + p * 3.4
        fxWindBlade(
          emitShape,
          f.x + Math.cos(ang) * swirlR,
          f.y + Math.sin(ang) * swirlR * 0.55,
          36,
          6 * (0.4 + 0.6 * fade),
          (ang * 180) / Math.PI + 90,
          wi % 2 === 0 ? VFC.GALE_LIGHT : VFC.GOLD,
          225 * fade
        )
      }
    } else if (f.kind === 'item_nectar_aura') {
      const sz = f.radius * 2 * (0.25 + 0.76 * eased)
      fxGlow(emitShape, f.x, f.y, sz * 0.65, VFC.GALE, 145 * fade, 0.4)
      fxRing(emitShape, f.x, f.y, sz * 0.9, 0.3, VFC.GALE_LIGHT, 185 * fade)
      const petalR = f.radius * (0.3 + 0.58 * eased)
      for (let pi = 0; pi < 6; pi++) {
        const ang = (pi / 6) * Math.PI * 2 + p * 1.4
        fxPetal(
          emitShape,
          f.x + Math.cos(ang) * petalR,
          f.y + Math.sin(ang) * petalR * 0.62 - p * 36,
          16 * (0.5 + 0.5 * fade),
          (ang * 180) / Math.PI + 90,
          pi % 2 === 0 ? VFC.GALE_LIGHT : VFC.GOLD,
          230 * fade
        )
      }
    }
  }
}
