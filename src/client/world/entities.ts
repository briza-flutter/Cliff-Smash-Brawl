/**
 * 纯 PVP 实体更新（仅维护大乱斗 AI 受击代理的受击闪烁计时器）
 */

import type { WorldContext } from './types'

export function updateMonsters(ctx: WorldContext, dt: number): void {
  const { world } = ctx
  for (let i = 0; i < world.monsters.length; i++) {
    const m = world.monsters[i]
    if (m.hurtFlashTimer > 0) {
      m.hurtFlashTimer = Math.max(0, m.hurtFlashTimer - dt)
    }
  }
}

export function updateLoots(_world: WorldContext['world'], _dt: number): void {}

export function pickupLoot(_ctx: WorldContext, _lootIndex: number): boolean {
  return false
}
