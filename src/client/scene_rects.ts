/**
 * 场景矩形池游标与推入工具（场景渲染器与装饰物绘制表共用）
 */

import type { Rgba } from './maps/types'

export interface RectHandle {
  SetActive(this: RectHandle, active: boolean): void
  SetAnchoredPosition(this: RectHandle, x: number, y: number): void
  SetSizeDelta(this: RectHandle, w: number, h: number): void
  setFillColor(this: RectHandle, rgba: Rgba): void
}

/** 支持任意中心旋转的 2D 世界矩形控件句柄（用于骨骼动画、旋转刀光与场景动态装饰） */
export interface RotatedRectHandle {
  SetActive(this: RotatedRectHandle, active: boolean): void
  SetTransform(
    this: RotatedRectHandle,
    cx: number,
    cy: number,
    w: number,
    h: number,
    rotDeg: number,
    rotX?: number,
    rotY?: number
  ): void
  SetRgba(this: RotatedRectHandle, r: number, g: number, b: number, a: number): void
}

export interface RectSpec {
  readonly x: number
  readonly y: number
  readonly w: number
  readonly h: number
  readonly rgba: Rgba
}

export interface RectCursor {
  pool: RectHandle[]
  index: number
  specList?: RectSpec[]
  dynamicCutY?: number
  hasDynamic?: boolean
}

export function pushRect(
  cursor: RectCursor,
  x: number,
  y: number,
  w: number,
  h: number,
  rgba: Rgba
): void {
  if (w <= 0 || h <= 0) return
  // 一旦出现跨入底部留空阈值之后的矩形，后续同层矩形全部进入 specList，避免动态回填阶段遮盖先前的顶层描边/草坪
  if (
    cursor.specList !== undefined &&
    (cursor.hasDynamic === true || cursor.dynamicCutY === undefined || y + h > cursor.dynamicCutY)
  ) {
    cursor.hasDynamic = true
    cursor.specList.push({ x, y, w, h, rgba })
    return
  }
  if (cursor.index >= cursor.pool.length) return
  const rect = cursor.pool[cursor.index]
  cursor.index += 1
  rect.SetActive(true)
  rect.SetAnchoredPosition(x, -y)
  rect.SetSizeDelta(w, h)
  rect.setFillColor(rgba)
}
