/**
 * 远程玩家法术/剑气/奥术球视觉投射物同步（纯 PVP 精简版）
 */

import { CONFIG } from '../config'
import {
  emitMp,
  hasSameMapPeers,
  isMapHost,
  isMultiplayerActive,
  mpBroadcastPlayerState,
  splitParts,
  syncRosterFromLocal,
  toNum
} from './mp_core'
import { SMASH_ARENA_MAP_ID } from './smash/smash_rules'
import type { RemotePlayerState, WorldContext } from './types'
import { clamp } from './utils'

export function mpOnLocalMapChange(ctx: WorldContext): void {
  const { world } = ctx
  const mp = world.mp
  mp.lastMonsterSeq = 0
  mp.pendingChunkSeq = 0
  mp.pendingChunkTotal = 0
  mp.pendingChunkParts = {}
  mp.wasMapHost = isMapHost(world)
  syncRosterFromLocal(world)

  if (!isMultiplayerActive(world)) return
  const p = world.player
  emitMp(
    ctx,
    0,
    'map',
    `${world.currentMap.id},${Math.round(p.x)},${Math.round(p.y)},${mp.instanceId},${world.endlessFloor}`,
    true
  )
  mpBroadcastPlayerState(ctx, 'p', true)
}

export function mpSendWave(
  ctx: WorldContext,
  wx: number,
  wy: number,
  facing: 1 | -1,
  mult: number,
  lifeSec: number
): void {
  const { world } = ctx
  if (!hasSameMapPeers(world)) return
  const data = `${Math.round(wx)},${Math.round(wy)},${facing},${Math.round(mult * 100)},${Math.round(lifeSec * 100)}`
  const urgent = world.currentMap.id === SMASH_ARENA_MAP_ID && world.smash.phase === 'fighting'
  emitMp(ctx, 0, 'wv', data, urgent)
}

export function handleMpProjectileItem(
  _ctx: WorldContext,
  fromPid: number,
  remote: RemotePlayerState,
  kind: string,
  data: string
): boolean {
  const { world } = _ctx

  if (kind === 'wv') {
    const f = splitParts(data, ',')
    const wx = toNum(f[0], 0)
    const wy = toNum(f[1], 0)
    const facing: 1 | -1 = toNum(f[2], 1) >= 0 ? 1 : -1
    const mult = toNum(f[3], 75) / 100
    const lifeSec = clamp(toNum(f[4], 38) / 100, 0.05, 1.5)
    world.waves.push({
      x: wx,
      y: wy,
      w: CONFIG.COMBAT.SKILL_WAVE_W,
      h: CONFIG.COMBAT.SKILL_WAVE_H,
      vx: facing * CONFIG.COMBAT.SKILL_WAVE_SPEED,
      facing,
      mult,
      life: lifeSec,
      hitsLeft: 1,
      hitUids: {},
      remoteVisualOnly: true,
      ownerPid: fromPid
    })
    return true
  }

  return false
}
