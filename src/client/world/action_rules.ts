/**
 * 公共出招规则默认实现（取消判定 / 普攻三段连招路由 / 连段窗口）
 */

import {
  getMoveDef,
  type ActionInputKind,
  type ActionStateId,
  type HeroKit,
  type MoveBalanceDef
} from '../characters/index'
import type { PlayerState } from './types'

export function isCombatBusy(st: ActionStateId): boolean {
  return st !== 'idle' && st !== 'run' && st !== 'jump'
}

export function defaultCanCancel(
  player: PlayerState,
  kit: HeroKit,
  kind: ActionInputKind
): boolean {
  if (!isCombatBusy(player.actionState)) return true
  const def = getMoveDef(player.actionState, player.heroId)
  if (def.duration <= 0) return true
  const u = player.actionTime / def.duration

  if (kind === 'D') {
    if (player.actionState === 'dodge' && kit.behavior.dodge.chainCancelAt !== undefined) {
      return u >= kit.behavior.dodge.chainCancelAt
    }
    return player.actionState !== 'dodge' || u >= def.cancelAt
  }
  if (kind === 'E') {
    return player.actionState !== 'dodge' || u >= 0.22
  }
  if (kind === 'A') {
    return u >= (def.lightCancelAt ?? def.cancelAt)
  }
  return u >= def.cancelAt
}

export function defaultAttackTarget(player: PlayerState): ActionStateId {
  const ctxA: 0 | 1 | 2 | 3 =
    player.actionState === 'a1'
      ? 1
      : player.actionState === 'a2'
        ? 2
        : player.postLightWindow > 0
          ? player.comboChainContext
          : 0
  if (ctxA === 1) return 'a2'
  if (ctxA === 2) return 'a3'
  return 'a1'
}

export function applyEnterComboWindows(
  player: PlayerState,
  state: ActionStateId,
  _def: MoveBalanceDef
): void {
  const stage: 0 | 1 | 2 | 3 =
    state === 'a1' || state === 'b1' || state === 'm1'
      ? 1
      : state === 'a2' || state === 'b2' || state === 'm2'
        ? 2
        : state === 'a3' || state === 'b3' || state === 'm3'
          ? 3
          : 0
  if (stage !== 0) {
    player.comboChainContext = stage
    player.postLightWindow = 0.65
    return
  }
  player.comboChainContext = 0
  player.postLightWindow = 0
}
