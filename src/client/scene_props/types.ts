import type { RectCursor } from '../scene_rects'

/** 装饰物绘制函数：以 (x, y) 为底边中心，向 cursor 推入若干矩形 */
export type PropDrawer = (this: void, cursor: RectCursor, x: number, y: number) => void
