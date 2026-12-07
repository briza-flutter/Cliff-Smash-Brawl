/**
 * 场景装饰物绘制注册表（精简版）
 */

import type { PropDef, PropType } from '../maps/types'
import type { RectCursor } from '../scene_rects'
import { SEASON1_PROP_DRAWERS } from './season1'
import type { PropDrawer } from './types'

export type { PropDrawer } from './types'

export const PROP_DRAWERS: Record<PropType, PropDrawer> = {
  ...SEASON1_PROP_DRAWERS
}

export function drawPropRects(cursor: RectCursor, p: PropDef): void {
  PROP_DRAWERS[p.type](cursor, p.x, p.y)
}
