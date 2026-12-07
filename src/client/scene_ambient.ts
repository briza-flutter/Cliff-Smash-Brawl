/**
 * 场景环境循环动画渲染器
 * 职责：驱动风车旋转、烟囱炊烟、铁匠炉火、魔法塔悬浮水晶、路灯/灯塔光晕、战旗风摆、飞鸟与飘浮微尘。
 * 严格遵循零每帧分配与高水位回收原则，仅更新视口内的装饰锚点。
 */

import type { MapData, PropDef } from './maps/types'
import type { RotatedRectHandle } from './scene_rects'

export type AnimAnchorKind =
  'windmill' | 'house' | 'forge' | 'magic_lab' | 'lamp' | 'banner' | 'mast' | 'lighthouse'

export interface AnimAnchor {
  readonly kind: AnimAnchorKind
  readonly x: number
  readonly y: number
}

function resolveAnchorKind(type: PropDef['type']): AnimAnchorKind | undefined {
  if (type === 'colhen_windmill') return 'windmill'
  if (type === 'house') return 'house'
  if (type === 'colhen_forge') return 'forge'
  if (type === 'magic_lab') return 'magic_lab'
  if (type === 'lamp') return 'lamp'
  if (type === 'mercenary_banner') return 'banner'
  return undefined
}

/** 切换地图时预提取参与循环动画的装饰物锚点，避免每帧字符串判断 */
export function collectSceneAnimAnchors(props: readonly PropDef[]): AnimAnchor[] {
  const out: AnimAnchor[] = []
  for (let i = 0; i < props.length; i++) {
    const p = props[i]
    const kind = resolveAnchorKind(p.type)
    if (kind !== undefined) {
      out.push({ kind, x: p.x, y: p.y })
    }
  }
  return out
}

/** 量化到 0.5 单位，配合句柄缓存减少微小浮点抖动导致的跨界引擎调用 */
function qHalf(v: number): number {
  return Math.round(v * 2) * 0.5
}

function clampAlpha(a: number): number {
  const n = Math.round(a)
  if (n < 0) return 0
  if (n > 255) return 255
  return n
}

const DEG_TO_RAD = Math.PI / 180

export function renderSceneAmbient(
  pool: readonly RotatedRectHandle[],
  prevUsed: number,
  anchors: readonly AnimAnchor[],
  map: MapData,
  worldTime: number,
  viewLeft: number,
  viewRight: number
): number {
  let idx = 0
  const maxPool = pool.length

  const emit = (
    cx: number,
    cy: number,
    w: number,
    h: number,
    rot: number,
    r: number,
    g: number,
    b: number,
    a: number
  ): void => {
    if (idx >= maxPool) return
    const handle = pool[idx]
    idx += 1
    handle.SetActive(true)
    handle.SetTransform(qHalf(cx), qHalf(cy), qHalf(w), qHalf(h), qHalf(rot))
    handle.SetRgba(r, g, b, clampAlpha(a))
  }

  const emitSmoke = (baseX: number, baseY: number, seed: number): void => {
    for (let k = 0; k < 3; k++) {
      const p = (worldTime * 0.26 + k * 0.3333 + seed) % 1
      const fadeIn = p < 0.16 ? p / 0.16 : 1
      const fadeOut = p > 0.2 ? 1 - (p - 0.2) / 0.8 : 1
      const alpha = 122 * fadeIn * fadeOut
      const cx = baseX + p * 34 + Math.sin(p * 6.283 + k * 1.9) * 4.5
      const cy = baseY - p * 54
      const w = 10 + p * 14
      const h = 8 + p * 8
      const rot = Math.sin(p * 4.2 + k) * 10
      emit(cx, cy, w, h, rot, 255, 255, 255, alpha)
    }
  }

  const cullLeft = viewLeft - 240
  const cullRight = viewRight + 240

  for (let i = 0; i < anchors.length; i++) {
    const a = anchors[i]
    if (a.x < cullLeft || a.x > cullRight) continue

    if (a.kind === 'windmill') {
      const hubX = a.x
      const hubY = a.y - 200
      const deg = (worldTime * 22) % 360
      emit(hubX, hubY, 188, 12, deg, 99, 61, 34, 255)
      emit(hubX, hubY, 188, 12, deg + 90, 99, 61, 34, 255)
      for (let k = 0; k < 4; k++) {
        const aDeg = deg + k * 90
        const aRad = aDeg * DEG_TO_RAD
        const rx = Math.sin(aRad)
        const ry = -Math.cos(aRad)
        const tx = Math.cos(aRad)
        const ty = Math.sin(aRad)
        const sx = hubX + rx * 52 + tx * 17
        const sy = hubY + ry * 52 + ty * 17
        if (k % 2 === 0) {
          emit(sx, sy, 22, 72, aDeg, 242, 232, 206, 238)
        } else {
          emit(sx, sy, 22, 72, aDeg, 208, 194, 166, 235)
        }
      }
      emit(hubX, hubY, 20, 20, deg, 255, 210, 87, 255)
    } else if (a.kind === 'house') {
      emitSmoke(a.x + 37, a.y - 190, a.x * 0.0031)
    } else if (a.kind === 'forge') {
      emitSmoke(a.x + 32, a.y - 210, a.x * 0.0043 + 0.25)
      const flicker = 0.5 + 0.5 * Math.sin(worldTime * 9.2 + a.x * 0.01)
      const sway = Math.sin(worldTime * 6.8 + a.x * 0.02) * 2.5
      // 炉火呼吸柔光与跳动焰心
      emit(a.x, a.y - 56, 94 + flicker * 12, 70 + flicker * 8, 0, 255, 132, 48, 46 + flicker * 20)
      emit(
        a.x - 12 + sway * 0.5,
        a.y - 31 - flicker * 2.5,
        15 + flicker * 4,
        15 + flicker * 5,
        sway * 2,
        255,
        224,
        122,
        244
      )
      // 炉口飘升火星
      for (let k = 0; k < 2; k++) {
        const ep = (worldTime * 0.72 + k * 0.5 + a.x * 0.002) % 1
        const ex = a.x - 16 + k * 10 + Math.sin(ep * 7.5 + k * 2.1) * 6
        const ey = a.y - 36 - ep * 48
        const sz = 5 - ep * 2.5
        emit(ex, ey, sz, sz, 45, 255, 182, 72, 230 * (1 - ep))
      }
    } else if (a.kind === 'magic_lab') {
      const bob = Math.sin(worldTime * 2.2 + a.x * 0.01) * 5
      const pulse = 0.5 + 0.5 * Math.sin(worldTime * 3.1 + a.x * 0.015)
      const cy = a.y - 229 + bob
      emit(
        a.x,
        cy,
        52 + pulse * 10,
        52 + pulse * 10,
        (worldTime * 24) % 360,
        156,
        112,
        255,
        54 + pulse * 22
      )
      emit(a.x, cy, 16, 26, 0, 164, 122, 255, 255)
      emit(a.x, cy, 8, 14, 0, 255, 255, 255, 255)
      const orbAng = worldTime * 2.5 + a.x * 0.01
      emit(a.x + Math.cos(orbAng) * 20, cy + Math.sin(orbAng) * 8, 5, 5, 45, 216, 180, 254, 215)
    } else if (a.kind === 'lamp') {
      const pulse = 0.5 + 0.5 * Math.sin(worldTime * 2.0 + a.x * 0.013)
      emit(a.x, a.y - 114, 64 + pulse * 10, 64 + pulse * 10, 0, 255, 220, 110, 30 + pulse * 18)
    } else if (a.kind === 'banner') {
      const sway = Math.sin(worldTime * 2.3 + a.x * 0.017)
      emit(a.x - 12 + sway * 1.5, a.y - 65, 12, 14, sway * 7, 168, 34, 46, 255)
      emit(a.x + 12 + sway * 1.8, a.y - 65, 12, 14, sway * 8, 118, 22, 32, 255)
    } else if (a.kind === 'mast') {
      const wave = Math.sin(worldTime * 1.7 + a.x * 0.01)
      emit(a.x + wave * 16, a.y - 222, 46, 112, wave * 1.5, 250, 244, 228, 66)
      const flutter = Math.sin(worldTime * 4.2 + a.x * 0.02)
      emit(a.x + 18, a.y - 332 + flutter * 1.5, 34, 10, flutter * 8, 186, 44, 56, 240)
    } else if (a.kind === 'lighthouse') {
      const pulse = 0.5 + 0.5 * Math.sin(worldTime * 1.8 + a.x * 0.01)
      const beamSweep = Math.sin(worldTime * 0.85)
      const beamA = Math.max(0.15, 0.5 + 0.5 * beamSweep)
      const beamB = Math.max(0.15, 0.5 - 0.5 * beamSweep)
      emit(a.x, a.y - 270, 116 + pulse * 16, 116 + pulse * 16, 0, 255, 236, 170, 56 + pulse * 24)
      emit(a.x + 95, a.y - 270 + beamSweep * 10, 168, 22, beamSweep * 8, 255, 244, 196, 62 * beamA)
      emit(a.x - 95, a.y - 270 - beamSweep * 10, 168, 22, -beamSweep * 8, 255, 244, 196, 62 * beamB)
    }
  }

  // 城镇高空滑翔飞鸟
  if (map.kind === 'town') {
    const span = map.width + 240
    for (let i = 0; i < 3; i++) {
      const bx = ((worldTime * (26 + i * 7) + i * 540) % span) - 120
      if (bx < cullLeft || bx > cullRight) continue
      const by = 104 + i * 38 + Math.sin(worldTime * 1.6 + i * 2.1) * 8
      const flap = Math.sin(worldTime * (7.2 + i * 0.8) + i * 1.7) * 26
      emit(bx - 5, by, 10, 3, -flap, 42, 56, 82, 210)
      emit(bx + 5, by, 10, 3, flap, 42, 56, 82, 210)
    }
  }

  // 飘浮微尘 / 花粉光点（限制在 y ∈ [160, 510] 避开左下角通讯槽）
  const pCol = map.theme.particle
  for (let i = 0; i < 14; i++) {
    const baseX = (i * 197 + 45) % map.width
    if (baseX < cullLeft || baseX > cullRight) continue
    const baseY = 172 + ((i * 89) % 320)
    const cx = baseX + Math.sin(worldTime * 0.55 + i * 1.7) * 22
    const cy = baseY + Math.cos(worldTime * 0.72 + i * 2.3) * 14
    const twinkle = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(worldTime * 2.1 + i * 1.3))
    emit(cx, cy, 6, 6, 45, pCol[0], pCol[1], pCol[2], pCol[3] * twinkle)
  }

  const end = Math.min(prevUsed, maxPool)
  for (let i = idx; i < end; i++) {
    pool[i].SetActive(false)
  }
  return idx
}
