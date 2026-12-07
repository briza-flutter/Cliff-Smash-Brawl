/**
 * 冒险岛风 2D RPG - 数学、碰撞、镜头与特效通用辅助函数
 */

import { CONFIG } from '../config'
import type { NpcDef, PlatformDef, PortalDef } from '../maps'
import type { FloatingTextKind, MapleWorld, MonsterEntity } from './types'
import { getCameraXRange } from './zones'

/** 当前脚下/身旁可触发交互的目标类型 */
export type InteractTargetKind =
  | 'npc_hero'
  | 'npc_guide'
  | 'npc_expedition'
  | 'npc_upgrade'
  | 'npc_enchant'
  | 'npc_pvp'
  | 'npc_minigame'
  | 'loot'
  | 'portal'
  | 'gimmick'

/** 当前身旁处于交互触发范围内的目标快照（供 tryInteract 与场景交互胶囊共用） */
export interface ActiveInteractTarget {
  readonly kind: InteractTargetKind
  readonly label: string
  readonly worldX: number
  readonly worldY: number
  readonly isBossPortal: boolean
  readonly portal?: PortalDef
  readonly isLocked?: boolean
  readonly lockReason?: string
  readonly lootIndex?: number
  readonly isHighValueLoot?: boolean
  /** 场地机关 ID（kind 为 gimmick 时） */
  readonly gimmickId?: string
}

/** 传送门是否通往 Boss 战场（显式 `style: 'boss'` 或目标地图类别为 boss / challenge） */
export function isBossPortal(pt: PortalDef): boolean {
  return pt.style === 'boss'
}

export function clamp(v: number, minV: number, maxV: number): number {
  if (v < minV) return minV
  if (v > maxV) return maxV
  return v
}

export function aabbOverlap(
  ax: number,
  ay: number,
  aw: number,
  ah: number,
  bx: number,
  by: number,
  bw: number,
  bh: number
): boolean {
  return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by
}

export function randRange(minV: number, maxV: number): number {
  return minV + Math.random() * (maxV - minV)
}

export function randInt(minV: number, maxV: number): number {
  return Math.floor(minV + Math.random() * (maxV - minV + 1))
}

/**
 * 落英风统一有效攻击计算：
 * - 净攻击 = ATK - DEF
 * - 低于保底（ATK × 25%）时按保底结算，避免未破防打出 1 点刮痧
 * - 超出上限（ATK_SURPLUS_CAP + atkCapBonus）部分当前 0 收益，预留后期解禁攻击上限养成
 */
export function computeEffectiveAtk(atk: number, targetDef = 0, atkCapBonus = 0): number {
  const safeAtk = Math.max(1, atk)
  const cap = CONFIG.COMBAT.ATK_SURPLUS_CAP + Math.max(0, atkCapBonus)
  const floor = Math.max(1, safeAtk * CONFIG.COMBAT.ATK_FLOOR_RATIO)
  const diff = safeAtk - Math.max(0, targetDef)
  return clamp(diff, floor, cap)
}

/** 计算实际有效暴击率 = clamp(攻击者暴击率 - 目标暴击抗性, minCrit, maxCrit) */
export function computeEffectiveCritRate(
  attackerCrit: number,
  critResist = 0,
  maxCrit: number = CONFIG.COMBAT.PVE_MAX_EFFECTIVE_CRIT,
  minCrit = 0
): number {
  return clamp(attackerCrit - Math.max(0, critResist), minCrit, maxCrit)
}

/**
 * 检测下落中的包围盒本帧是否落在某个平台上。
 */
export function findLandingPlatform(
  platforms: readonly PlatformDef[],
  x: number,
  w: number,
  vy: number,
  prevBottom: number,
  currBottom: number,
  allowOneWay: boolean
): PlatformDef | undefined {
  if (vy < 0) return undefined
  for (const plat of platforms) {
    if (x + w > plat.x && x < plat.x + plat.w) {
      const canLand = !plat.oneWay || allowOneWay
      if (canLand && prevBottom <= plat.y + 6 && currBottom >= plat.y) {
        return plat
      }
    }
  }
  return undefined
}

/** 查找玩家当前处于指定交互类型城镇 NPC 范围内的最近 NPC */
export function findNearNpcAction(
  world: MapleWorld,
  action: NpcDef['action'],
  radius: number = CONFIG.PLAYER.NPC_RADIUS
): NpcDef | undefined {
  const player = world.player
  const pcx = player.x + player.w * 0.5
  const pBottom = player.y + player.h
  let bestNpc: NpcDef | undefined = undefined
  let bestDist = radius + 1
  for (const npc of world.currentMap.npcs) {
    if (npc.action === action) {
      const ncx = npc.x + npc.w * 0.5
      const dx = Math.abs(pcx - ncx)
      if (dx <= radius && Math.abs(pBottom - npc.groundY) <= 60 && dx < bestDist) {
        bestNpc = npc
        bestDist = dx
      }
    }
  }
  return bestNpc
}

/** 检测玩家当前是否位于指定交互类型的城镇 NPC 附近 */
export function isNearNpcAction(
  world: MapleWorld,
  action: NpcDef['action'],
  radius: number = CONFIG.PLAYER.NPC_RADIUS
): boolean {
  return findNearNpcAction(world, action, radius) !== undefined
}

/**
 * 获取当前触发优先级最高的交互目标（NPC 优先于传送门，多传送门取最近者）。
 * 供玩家交互动作 `tryInteract` 与随身悬浮可点击交互提示共用，确保判定一致。
 */
export function getActiveInteractTarget(world: MapleWorld): ActiveInteractTarget | undefined {
  const heroNpc = findNearNpcAction(world, 'open_hero_select', CONFIG.PLAYER.NPC_RADIUS + 20)
  if (heroNpc !== undefined) {
    return {
      kind: 'npc_hero',
      label: '切换角色',
      worldX: heroNpc.x + heroNpc.w * 0.5,
      worldY: heroNpc.groundY - heroNpc.h * 0.55,
      isBossPortal: false
    }
  }

  const expNpc = findNearNpcAction(world, 'open_expedition', CONFIG.PLAYER.NPC_RADIUS)
  if (expNpc !== undefined) {
    return {
      kind: 'npc_expedition',
      label: '出征挑战',
      worldX: expNpc.x + expNpc.w * 0.5,
      worldY: expNpc.groundY - expNpc.h * 0.55,
      isBossPortal: false
    }
  }

  const guideNpc = findNearNpcAction(world, 'open_guide', CONFIG.PLAYER.NPC_RADIUS)
  if (guideNpc !== undefined) {
    return {
      kind: 'npc_guide',
      label: '新手指导',
      worldX: guideNpc.x + guideNpc.w * 0.5,
      worldY: guideNpc.groundY - guideNpc.h * 0.55,
      isBossPortal: false
    }
  }

  const upgNpc = findNearNpcAction(world, 'open_upgrade', CONFIG.PLAYER.NPC_RADIUS)
  if (upgNpc !== undefined) {
    return {
      kind: 'npc_upgrade',
      label: '锻造强化',
      worldX: upgNpc.x + upgNpc.w * 0.5,
      worldY: upgNpc.groundY - upgNpc.h * 0.55,
      isBossPortal: false
    }
  }

  const enchNpc = findNearNpcAction(world, 'open_enchant', CONFIG.PLAYER.NPC_RADIUS)
  if (enchNpc !== undefined) {
    return {
      kind: 'npc_enchant',
      label: '魔法附魔',
      worldX: enchNpc.x + enchNpc.w * 0.5,
      worldY: enchNpc.groundY - enchNpc.h * 0.55,
      isBossPortal: false
    }
  }

  const pvpNpc = findNearNpcAction(world, 'open_pvp', CONFIG.PLAYER.NPC_RADIUS)
  if (pvpNpc !== undefined) {
    return {
      kind: 'npc_pvp',
      label: '决斗竞技场',
      worldX: pvpNpc.x + pvpNpc.w * 0.5,
      worldY: pvpNpc.groundY - pvpNpc.h * 0.55,
      isBossPortal: false
    }
  }

  const miniNpc = findNearNpcAction(world, 'open_minigame', CONFIG.PLAYER.NPC_RADIUS)
  if (miniNpc !== undefined) {
    return {
      kind: 'npc_minigame',
      label: '奇趣游艺大厅',
      worldX: miniNpc.x + miniNpc.w * 0.5,
      worldY: miniNpc.groundY - miniNpc.h * 0.55,
      isBossPortal: false
    }
  }

  const player = world.player
  const pcx = player.x + player.w * 0.5
  const pBottom = player.y + player.h

  // 优先检测身旁的迷雾战利品，避免与胜利传送门重叠时按 F 误切图漏捡 Boss 掉落
  let bestLootIdx = -1
  let bestLootScore = 9999
  for (let i = 0; i < world.loots.length; i++) {
    const l = world.loots[i]
    if (l.veiled !== true) continue
    const lcx = l.x + l.w * 0.5
    const dx = Math.abs(pcx - lcx)
    const dy = Math.abs(pBottom - (l.y + l.h))
    if (dx <= 92 && dy <= 90) {
      const score = dx - (l.highValue === true ? 22 : 0)
      if (score < bestLootScore) {
        bestLootScore = score
        bestLootIdx = i
      }
    }
  }
  if (bestLootIdx >= 0) {
    const bestLoot = world.loots[bestLootIdx]
    const isHigh = bestLoot.highValue === true
    return {
      kind: 'loot',
      label: isHigh ? '揭开✦高价值迷雾' : '揭开神秘战利品',
      worldX: bestLoot.x + bestLoot.w * 0.5,
      worldY: bestLoot.y - 16,
      isBossPortal: false,
      lootIndex: bestLootIdx,
      isHighValueLoot: isHigh
    }
  }

  let bestPortal: PortalDef | undefined = undefined
  let bestDist = CONFIG.PLAYER.PORTAL_RADIUS + 1
  for (const portal of world.currentMap.portals) {
    const dx = Math.abs(pcx - portal.x)
    if (
      dx <= CONFIG.PLAYER.PORTAL_RADIUS &&
      Math.abs(pBottom - portal.groundY) <= 64 &&
      dx < bestDist
    ) {
      bestPortal = portal
      bestDist = dx
    }
  }
  const bestLocked = false
  const bestLockReason = ''
  if (bestPortal !== undefined) {
    const isBoss = isBossPortal(bestPortal)
    const baseLabel = bestPortal.label
    return {
      kind: 'portal',
      label: bestLocked ? `[未解锁] ${baseLabel}` : baseLabel,
      worldX: bestPortal.x,
      worldY: bestPortal.groundY - 68,
      isBossPortal: isBoss,
      portal: bestPortal,
      ...(bestLocked ? { isLocked: true, lockReason: bestLockReason } : {})
    }
  }

  return undefined
}

export function addFloatingText(
  world: MapleWorld,
  x: number,
  y: number,
  text: string,
  kind: FloatingTextKind
): void {
  if (world.floatingTexts.length >= CONFIG.COMBAT.MAX_FLOATING_TEXTS) {
    let dropIdx = -1
    for (let i = 0; i < world.floatingTexts.length; i++) {
      const k = world.floatingTexts[i].kind
      if (k !== 'crit' && k !== 'weakCrit' && k !== 'highLoot') {
        dropIdx = i
        break
      }
    }
    if (dropIdx >= 0) {
      world.floatingTexts.splice(dropIdx, 1)
    } else {
      world.floatingTexts.shift()
    }
  }
  const isHighLoot = kind === 'highLoot'
  const isBurstText = kind === 'crit' || kind === 'weakCrit' || kind === 'weak'
  const life = isHighLoot ? 1.05 : isBurstText ? 0.98 : 0.85
  world.floatingTexts.push({
    x,
    y,
    vy: isHighLoot ? -42 : isBurstText ? -70 : -58,
    text,
    kind,
    life,
    maxLife: life
  })
}

const SMASH_ARENA_ID = 'smash_arena'
/** 常规/战斗地图横向镜头死区半宽（总死区宽 136px，消除小步微调/转身时的背景晃动） */
const CAM_DEADZONE_HALF_X = 68
/** 安全区城镇横向镜头死区半宽（总死区宽 144px，避免大跨度来回追角色或频繁拽动背景） */
const CAM_SAFE_DEADZONE_HALF_X = 72
/** 纵向镜头死区半宽（总死区高 184px，普通地面跳跃不晃动垂直背景） */
const CAM_DEADZONE_HALF_Y = 92
/** 村庄区域切屏模式触发切屏的视口边缘留白（px） */
const CAM_ROOM_EDGE_MARGIN = 140

/**
 * 临界阻尼弹簧平滑趋近（Game Programming Gems 4 Ch.1.10）：
 * 具有自然的起步加速与停步减速曲线，消除死区边界「0 <-> 260 px/s」急启急停导致的背景突兀抽动。
 */
function smoothDampAxis(
  cur: number,
  target: number,
  vel: number,
  smoothTime: number,
  maxSpeed: number,
  dt: number
): { readonly pos: number; readonly vel: number } {
  const safeSmooth = Math.max(0.01, smoothTime)
  const omega = 2 / safeSmooth
  const x = omega * dt
  const exp = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x)

  let change = cur - target
  const maxChange = maxSpeed * safeSmooth
  if (change > maxChange) change = maxChange
  else if (change < -maxChange) change = -maxChange

  const clampedTarget = cur - change
  const temp = (vel + omega * change) * dt
  let nextVel = (vel - omega * temp) * exp
  let nextPos = clampedTarget + (change + temp) * exp

  if (target - cur > 0 === nextPos > target) {
    nextPos = target
    nextVel = 0
  } else if (Math.abs(target - nextPos) <= 0.15 && Math.abs(nextVel) <= 2) {
    nextPos = target
    nextVel = 0
  }
  return { pos: nextPos, vel: nextVel }
}

function computeTownRoomAnchors(minCamX: number, maxCamX: number, viewW: number): number[] {
  if (maxCamX - minCamX <= 2) return [minCamX]
  const stepBudget = Math.max(240, viewW * 0.56)
  const n = Math.max(1, Math.ceil((maxCamX - minCamX) / stepBudget))
  const out: number[] = []
  for (let i = 0; i <= n; i++) {
    out.push(minCamX + ((maxCamX - minCamX) * i) / n)
  }
  return out
}

function pickClosestRoomAnchor(
  targetCamX: number,
  minCamX: number,
  maxCamX: number,
  viewW: number
): number {
  const anchors = computeTownRoomAnchors(minCamX, maxCamX, viewW)
  let best = anchors[0]
  let bestDist = Math.abs(targetCamX - best)
  for (let i = 1; i < anchors.length; i++) {
    const d = Math.abs(targetCamX - anchors[i])
    if (d < bestDist) {
      best = anchors[i]
      bestDist = d
    }
  }
  return best
}

function resolveTownRoomAnchor(
  curAnchor: number,
  focusX: number,
  minCamX: number,
  maxCamX: number,
  viewW: number
): number {
  if (curAnchor < minCamX - 1 || curAnchor > maxCamX + 1) {
    return pickClosestRoomAnchor(
      clamp(focusX - viewW * 0.5, minCamX, maxCamX),
      minCamX,
      maxCamX,
      viewW
    )
  }
  const anchors = computeTownRoomAnchors(minCamX, maxCamX, viewW)
  let curIdx = 0
  let bestDist = Math.abs(curAnchor - anchors[0])
  for (let i = 1; i < anchors.length; i++) {
    const d = Math.abs(curAnchor - anchors[i])
    if (d < bestDist) {
      curIdx = i
      bestDist = d
    }
  }
  const activeAnchor = anchors[curIdx]
  if (focusX < activeAnchor + CAM_ROOM_EDGE_MARGIN && curIdx > 0) {
    return anchors[curIdx - 1]
  }
  if (focusX > activeAnchor + viewW - CAM_ROOM_EDGE_MARGIN && curIdx < anchors.length - 1) {
    return anchors[curIdx + 1]
  }
  return activeAnchor
}

export function updateCamera(world: MapleWorld, dt?: number): void {
  const m = world.currentMap
  const p = world.player
  let focusX = p.x + p.w * 0.5
  let focusY = p.y + p.h * 0.5
  let followSpectate = false

  if (world.spectating) {
    const mapId = m.id
    const remotes = world.mp.remotes
    for (let i = 0; i < remotes.length; i++) {
      const r = remotes[i]
      if (r.pid === world.spectateTargetPid && r.mapId === mapId && !r.dead && r.hp > 0) {
        focusX = r.x + r.w * 0.5
        focusY = r.y + r.h * 0.5
        followSpectate = true
        break
      }
    }
  }

  const camRange = getCameraXRange(m, focusX, world.viewW)
  const minCamX = camRange.minX
  const maxCamX = Math.max(minCamX, camRange.maxX)
  const maxCamY = Math.max(0, m.height - world.viewH)
  const halfViewW = world.viewW * 0.5
  const centeredCamX = clamp(focusX - halfViewW, minCamX, maxCamX)
  const desiredCamY = clamp(focusY - world.viewH * 0.55, 0, maxCamY)
  const hardSnap = dt === undefined || dt <= 0
  const isSmash = m.id === SMASH_ARENA_ID
  const useTownRoom =
    m.isSafeZone && world.townCameraMode === 'room' && maxCamX > 40 && !followSpectate

  if (isSmash) {
    const stageCenterX = m.width * 0.5
    const centerCamX = clamp(stageCenterX - halfViewW, minCamX, maxCamX)
    const innerHalf = 220
    const excessX =
      focusX > stageCenterX + innerHalf
        ? focusX - (stageCenterX + innerHalf)
        : focusX < stageCenterX - innerHalf
          ? focusX - (stageCenterX - innerHalf)
          : 0
    const maxDriftX = Math.min(200, Math.max(0, (m.width - world.viewW) * 0.5))
    const smashDesiredX = clamp(
      centerCamX + clamp(excessX * 0.42, -maxDriftX, maxDriftX),
      minCamX,
      maxCamX
    )
    const smashDesiredY = focusY > 590 ? clamp((focusY - 590) * 0.3, 0, Math.min(36, maxCamY)) : 0
    if (hardSnap) {
      world.camBaseX = smashDesiredX
      world.camBaseY = smashDesiredY
      world.camVelX = 0
      world.camVelY = 0
      world.camRoomAnchorX = smashDesiredX
    } else {
      const sx = smoothDampAxis(world.camBaseX, smashDesiredX, world.camVelX, 0.22, 680, dt)
      world.camBaseX = clamp(sx.pos, minCamX, maxCamX)
      world.camVelX = sx.vel
      const sy = smoothDampAxis(world.camBaseY, smashDesiredY, world.camVelY, 0.24, 320, dt)
      world.camBaseY = clamp(sy.pos, 0, maxCamY)
      world.camVelY = sy.vel
    }
  } else if (hardSnap) {
    if (useTownRoom) {
      world.camRoomAnchorX = pickClosestRoomAnchor(centeredCamX, minCamX, maxCamX, world.viewW)
      world.camBaseX = world.camRoomAnchorX
    } else {
      world.camRoomAnchorX = centeredCamX
      world.camBaseX = centeredCamX
    }
    world.camBaseY = desiredCamY
    world.camVelX = 0
    world.camVelY = 0
  } else {
    if (useTownRoom) {
      const nextAnchor = resolveTownRoomAnchor(
        world.camRoomAnchorX,
        focusX,
        minCamX,
        maxCamX,
        world.viewW
      )
      world.camRoomAnchorX = nextAnchor
      const sx = smoothDampAxis(world.camBaseX, nextAnchor, world.camVelX, 0.24, 1150, dt)
      world.camBaseX = clamp(sx.pos, minCamX, maxCamX)
      world.camVelX = sx.vel
    } else if (Math.abs(centeredCamX - world.camBaseX) > world.viewW * 0.65) {
      world.camBaseX = centeredCamX
      world.camVelX = 0
    } else {
      const baseDeadHalfX = m.isSafeZone ? CAM_SAFE_DEADZONE_HALF_X : CAM_DEADZONE_HALF_X
      const maxDeadHalfX = Math.max(0, world.viewW * 0.16)
      const deadHalfX = Math.min(baseDeadHalfX, maxDeadHalfX)
      const windowMinCamX = focusX - (halfViewW + deadHalfX)
      const windowMaxCamX = focusX - (halfViewW - deadHalfX)
      const desiredCamX = clamp(
        clamp(world.camBaseX, windowMinCamX, windowMaxCamX),
        minCamX,
        maxCamX
      )
      const smoothX = followSpectate ? 0.2 : m.isSafeZone ? 0.16 : 0.14
      const maxSpeedX = followSpectate ? 780 : m.isSafeZone ? 720 : 960
      const sx = smoothDampAxis(world.camBaseX, desiredCamX, world.camVelX, smoothX, maxSpeedX, dt)
      world.camBaseX = clamp(sx.pos, minCamX, maxCamX)
      world.camVelX = sx.vel
    }

    if (Math.abs(desiredCamY - world.camBaseY) > world.viewH * 0.65) {
      world.camBaseY = desiredCamY
      world.camVelY = 0
    } else {
      const deadHalfY = Math.min(CAM_DEADZONE_HALF_Y, Math.max(0, world.viewH * 0.18))
      const clampedDesiredY = clamp(
        clamp(world.camBaseY, desiredCamY - deadHalfY, desiredCamY + deadHalfY),
        0,
        maxCamY
      )
      const sy = smoothDampAxis(world.camBaseY, clampedDesiredY, world.camVelY, 0.2, 640, dt)
      world.camBaseY = clamp(sy.pos, 0, maxCamY)
      world.camVelY = sy.vel
    }
  }

  let camX = clamp(world.camBaseX, minCamX, maxCamX)
  let camY = clamp(world.camBaseY, 0, maxCamY)
  if (!world.reduceMotion && world.shakeTimer > 0 && world.shakeAmp > 0) {
    const decay = clamp(world.shakeTimer / 0.12, 0, 1)
    const shakeScale = isSmash ? 0.45 : 1
    const maxShake = isSmash ? 3.0 : 7.0
    const amp = Math.min(maxShake, world.shakeAmp * shakeScale) * decay
    camX = clamp(camX + Math.sin(world.worldTime * 68) * amp, minCamX, maxCamX)
    camY = clamp(camY + Math.cos(world.worldTime * 89) * amp * 0.7, 0, maxCamY)
  }
  world.camX = camX
  world.camY = camY
  if (hardSnap) {
    world.prevCamX = camX
    world.prevCamY = camY
    world.prevPlayerX = p.x
    world.prevPlayerY = p.y
  }
}

export function updateEffects(world: MapleWorld, dt: number): void {
  for (let i = world.slashEffects.length - 1; i >= 0; i--) {
    world.slashEffects[i].life -= dt
    if (world.slashEffects[i].life <= 0) {
      world.slashEffects.splice(i, 1)
    }
  }
  for (let i = world.floatingTexts.length - 1; i >= 0; i--) {
    const ft = world.floatingTexts[i]
    ft.life -= dt
    ft.y += ft.vy * dt
    if (ft.life <= 0) {
      world.floatingTexts.splice(i, 1)
    }
  }
}

/**
 * 清洗玩家昵称：去除换行/控制符及 `<`、`>`（防止 UGUI 富文本解析或意外折行导致整行不可见）。
 */
export function sanitizeDisplayName(raw: string): string {
  let out = ''
  let chunkStart = 0
  let prevSpace = true
  for (let i = 0; i < raw.length; i++) {
    const c = raw.charCodeAt(i)
    if (c === 60 || c === 62 || c <= 32) {
      if (i > chunkStart) {
        out += raw.slice(chunkStart, i)
      }
      if (c <= 32 && !prevSpace) {
        out += ' '
        prevSpace = true
      }
      chunkStart = i + 1
    } else {
      prevSpace = false
    }
  }
  if (raw.length > chunkStart) {
    out += chunkStart === 0 ? raw : raw.slice(chunkStart)
  }
  if (out.length > 0 && out.charCodeAt(out.length - 1) === 32) {
    return out.slice(0, out.length - 1)
  }
  return out
}

interface CharAdvance {
  readonly step: number
  readonly units: number
}

/**
 * 测量字符串在索引 `i` 处单个逻辑字符的步长与显示宽度单位。
 * 兼容 Lua UTF-8 字节字符串与 JS UTF-16 字符串；Emoji 按 3 单位估算以留足防裁切余量。
 */
function measureCharAdvance(s: string, i: number, emojiUnits: number): CharAdvance {
  const c = s.charCodeAt(i)
  if (c >= 0x100) {
    const isSurrogate = c >= 0xd800 && c <= 0xdbff
    return { step: isSurrogate ? 2 : 1, units: isSurrogate ? emojiUnits : 2 }
  }
  if (c >= 0xf0) return { step: 4, units: emojiUnits }
  if (c >= 0xe0) return { step: 3, units: 2 }
  if (c >= 0xc0) return { step: 2, units: 2 }
  if (c >= 0x80) return { step: 1, units: 0 }
  return { step: 1, units: 1 }
}

/**
 * 按显示宽度截断玩家昵称（中日韩等宽字符计 2，ASCII 计 1），超长时末尾补「…」。
 * 同时兼容 Lua（字符串按 UTF-8 字节存储）与 JS 预览（UTF-16），不会把多字节字符切成乱码。
 */
export function truncateDisplayName(name: string, maxUnits: number): string {
  let units = 0
  let i = 0
  let cutAt = -1
  while (i < name.length) {
    const adv = measureCharAdvance(name, i, 2)
    if (cutAt < 0 && units + adv.units > maxUnits - 1) {
      cutAt = i
    }
    units += adv.units
    if (units > maxUnits) {
      return name.slice(0, cutAt) + '…'
    }
    i += adv.step
  }
  return name
}

/** 测量文本最长单行显示宽度（中日韩等宽字符计 2，ASCII 计 1，Emoji 计 3） */
export function measureTextDisplayUnits(text: string): number {
  let maxUnits = 0
  let curUnits = 0
  let i = 0
  while (i < text.length) {
    if (text.charCodeAt(i) === 10) {
      if (curUnits > maxUnits) maxUnits = curUnits
      curUnits = 0
      i += 1
      continue
    }
    const adv = measureCharAdvance(text, i, 3)
    curUnits += adv.units
    i += adv.step
  }
  return curUnits > maxUnits ? curUnits : maxUnits
}

/** 根据文本框像素宽度与字号计算安全的单行显示宽度上限（半角字符为单位） */
export function calcTextBoxMaxUnits(
  boxWidth: number,
  fontSize: number,
  horizontalPadding: number = 32
): number {
  const usableW = Math.max(48, boxWidth - horizontalPadding)
  return Math.max(12, Math.floor(usableW / (fontSize * 0.54)))
}

function isOpeningPunctuation(s: string, i: number, step: number): boolean {
  const ch = s.slice(i, i + step)
  return ch === '（' || ch === '【' || ch === '「' || ch === '《' || ch === '(' || ch === '['
}

function isClosingPunctuation(s: string, i: number, step: number): boolean {
  const ch = s.slice(i, i + step)
  return (
    ch === '，' ||
    ch === '。' ||
    ch === '；' ||
    ch === '：' ||
    ch === '、' ||
    ch === '！' ||
    ch === '？' ||
    ch === '）' ||
    ch === '】' ||
    ch === '」' ||
    ch === '》' ||
    ch === ',' ||
    ch === '.' ||
    ch === ';' ||
    ch === ':' ||
    ch === ')' ||
    ch === ']'
  )
}

function wrapSingleParagraph(line: string, maxUnits: number): string[] {
  if (line.length === 0) return ['']
  const out: string[] = []
  let lineStart = 0
  let lineUnits = 0
  let lastBreakCut = -1
  let lastBreakResume = -1
  let i = 0

  while (i < line.length) {
    const c = line.charCodeAt(i)
    const adv = measureCharAdvance(line, i, 3)

    if (lineUnits > 0 && lineUnits + adv.units > maxUnits) {
      if (lastBreakCut > lineStart) {
        out.push(line.slice(lineStart, lastBreakCut))
        lineStart = lastBreakResume
        while (lineStart < line.length && line.charCodeAt(lineStart) === 32) {
          lineStart += 1
        }
        i = lineStart
        lineUnits = 0
        lastBreakCut = -1
        lastBreakResume = -1
        continue
      }
      out.push(line.slice(lineStart, i))
      lineStart = i
      lineUnits = 0
      lastBreakCut = -1
      lastBreakResume = -1
      continue
    }

    lineUnits += adv.units
    const nextI = i + adv.step

    if (c === 32) {
      if (i > lineStart) {
        lastBreakCut = i
        lastBreakResume = nextI
      }
    } else if (isOpeningPunctuation(line, i, adv.step)) {
      if (i > lineStart) {
        lastBreakCut = i
        lastBreakResume = i
      }
    } else if (adv.units >= 2 || isClosingPunctuation(line, i, adv.step)) {
      const isDecimalDot =
        c === 46 &&
        nextI < line.length &&
        line.charCodeAt(nextI) >= 48 &&
        line.charCodeAt(nextI) <= 57
      if (!isDecimalDot && (!isClosingPunctuation(line, i, adv.step) || nextI < line.length)) {
        lastBreakCut = nextI
        lastBreakResume = nextI
      }
    } else if (c === 124) {
      // '|' 分隔符后允许折行
      lastBreakCut = nextI
      lastBreakResume = nextI
    }

    i = nextI
  }

  if (lineStart <= line.length) {
    out.push(line.slice(lineStart))
  }
  return out
}

/**
 * 按显示宽度上限为长文本插入显式换行符，避免 ClientUITextBoxControl 在右侧可视区边界被裁切。
 */
export function wrapTextByWidth(text: string, maxUnits: number): string {
  const safeMax = Math.max(8, Math.floor(maxUnits))
  const rawLines = text.split('\n')
  const wrapped: string[] = []
  for (let i = 0; i < rawLines.length; i++) {
    const parts = wrapSingleParagraph(rawLines[i], safeMax)
    for (let j = 0; j < parts.length; j++) {
      wrapped.push(parts[j])
    }
  }
  return wrapped.join('\n')
}

export interface WrappedTextFit {
  readonly text: string
  readonly fontSize: number
}

/**
 * 结合文本框宽高自动换行并在行数溢出高度时逐级微调字号，确保横纵两个方向都不被裁切。
 */
export function fitWrappedText(
  text: string,
  boxWidth: number,
  boxHeight: number,
  baseFontSize: number,
  minFontSize?: number,
  horizontalPadding: number = 32
): WrappedTextFit {
  const minFs = Math.max(10, Math.min(baseFontSize, minFontSize ?? baseFontSize - 2))
  for (let fs = baseFontSize; fs >= minFs; fs -= 1) {
    const maxUnits = calcTextBoxMaxUnits(boxWidth, fs, horizontalPadding)
    const wrapped = wrapTextByWidth(text, maxUnits)
    const lineCount = wrapped.split('\n').length
    const estHeight = lineCount * Math.ceil(fs * 1.38) + 8
    if (estHeight <= boxHeight || fs === minFs) {
      return { text: wrapped, fontSize: fs }
    }
  }
  return {
    text: wrapTextByWidth(text, calcTextBoxMaxUnits(boxWidth, minFs, horizontalPadding)),
    fontSize: minFs
  }
}

/** 判断指定怪物释放的蓝毒池是否仍存在于场上 */
export function hasActiveBluePoisonFromOwner(world: MapleWorld, ownerUid: number): boolean {
  for (let i = 0; i < world.bossProjectiles.length; i++) {
    const pr = world.bossProjectiles[i]
    if (pr.kind === 'blue_poison' && pr.ownerUid === ownerUid && pr.life > 0) {
      return true
    }
  }
  return false
}

/** 在地面生成一滩蘑菇蓝毒池（带短暂前摇预警，随后持续造成蓝毒侵蚀伤害） */
export function spawnBluePoisonPool(
  world: MapleWorld,
  cx: number,
  groundY: number,
  w: number,
  lifeSec: number,
  atk: number,
  dmgMult = 0.55,
  delaySec = 0.38,
  ownerUid?: number
): void {
  const safeX = clamp(cx, 64, world.currentMap.width - 64)
  if (delaySec > 0) {
    world.bossTelegraphs.push({
      x: safeX - w * 0.5,
      y: groundY - 16,
      w,
      h: 16,
      ttl: delaySec,
      maxTtl: delaySec,
      kind: 'ring'
    })
  }
  world.bossProjectiles.push({
    kind: 'blue_poison',
    phase: 1,
    x: safeX,
    y: groundY,
    targetY: groundY,
    w,
    h: 34,
    vx: 0,
    dir: 1,
    delay: delaySec,
    fallen: true,
    life: lifeSec,
    maxLife: lifeSec,
    hit: false,
    dmgMult,
    atk,
    tickTimer: 0,
    ...(ownerUid !== undefined ? { ownerUid } : {})
  })
}

export interface RangedMonsterProjSpec {
  readonly isElite: boolean
  readonly speed: number
  readonly life: number
  readonly w: number
  readonly h: number
  readonly startX: number
  readonly y: number
}

/** 计算远程小怪/精英弹幕参数，供真实发射与前摇预警框严格共用 */
export function getRangedMonsterProjSpec(m: MonsterEntity): RangedMonsterProjSpec {
  const isElite = m.proto.isElite === true
  const speed = isElite ? 430 : 360
  const life = 1.05
  const w = isElite ? 52 : 40
  const h = isElite ? 32 : 24
  const startX = m.x + m.w * 0.5 + m.dir * (m.w * 0.45)
  const y = m.y + m.h * 0.22
  return { isElite, speed, life, w, h, startX, y }
}

/** 按远程弹幕真实飞行高度与最远射程生成青蓝弹道预警光束 */
export function pushRangedMonsterTelegraph(world: MapleWorld, m: MonsterEntity, ttl: number): void {
  const spec = getRangedMonsterProjSpec(m)
  const travelDist = spec.speed * spec.life
  const mapW = world.currentMap.width
  const leftEdge =
    m.dir > 0 ? spec.startX - spec.w * 0.5 : Math.max(16, spec.startX - travelDist) - spec.w * 0.5
  const rightEdge =
    m.dir > 0
      ? Math.min(mapW - 16, spec.startX + travelDist) + spec.w * 0.5
      : spec.startX + spec.w * 0.5
  const warnW = Math.max(spec.w, rightEdge - leftEdge)
  world.bossTelegraphs.push({
    x: leftEdge,
    y: spec.y,
    w: warnW,
    h: spec.h,
    ttl,
    maxTtl: ttl,
    kind: 'box',
    dir: m.dir,
    tone: 'cyan'
  })
}
