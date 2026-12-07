/**
 * 冒险岛风 2D RPG - 地图横向子区域查询（镜头锁定 / 活动范围限制）
 */

import type { MapData, MapZoneDef } from '../maps/types'

/** 返回包含 `x` 的子区域（未配置或不在任何区域内时返回 undefined） */
export function findZoneAtX(map: MapData, x: number): MapZoneDef | undefined {
  const zones = map.zones
  if (zones === undefined) return undefined
  for (let i = 0; i < zones.length; i++) {
    const z = zones[i]
    if (x >= z.x && x <= z.x + z.w) return z
  }
  return undefined
}

export function findZoneById(map: MapData, zoneId: string): MapZoneDef | undefined {
  const zones = map.zones
  if (zones === undefined) return undefined
  for (let i = 0; i < zones.length; i++) {
    if (zones[i].id === zoneId) return zones[i]
  }
  return undefined
}

/** 玩家可活动的水平范围（受 `confine` 子区域限制） */
export function getConfinedXRange(
  map: MapData,
  centerX: number,
  entityW: number
): { readonly minX: number; readonly maxX: number } {
  const zone = findZoneAtX(map, centerX)
  if (zone !== undefined && zone.confine === true) {
    return { minX: zone.x, maxX: Math.max(zone.x, zone.x + zone.w - entityW) }
  }
  return { minX: 0, maxX: map.width - entityW }
}

/** 镜头可移动的水平范围（受 `cameraLock` 子区域限制） */
export function getCameraXRange(
  map: MapData,
  focusX: number,
  viewW: number
): { readonly minX: number; readonly maxX: number } {
  const zone = findZoneAtX(map, focusX)
  if (zone !== undefined && zone.cameraLock === true) {
    if (zone.w <= viewW) {
      const c = Math.max(0, Math.min(map.width - viewW, zone.x + zone.w * 0.5 - viewW * 0.5))
      return { minX: c, maxX: c }
    }
    return { minX: zone.x, maxX: zone.x + zone.w - viewW }
  }
  return { minX: 0, maxX: Math.max(0, map.width - viewW) }
}
