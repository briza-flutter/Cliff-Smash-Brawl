/**
 * 远程玩家法术/剑气/奥术球视觉投射物同步（纯 PVP 精简版）
 */

import type { SpawnHeroFieldSpec, SpawnHeroProjectileSpec } from '../characters/index'
import { CONFIG } from '../config'
import {
  emitMp,
  hasSameMapPeers,
  isMapHost,
  isMultiplayerActive,
  isSameInstancePeer,
  mpBroadcastPlayerState,
  splitParts,
  syncRosterFromLocal,
  toNum
} from './mp_core'
import { isArenaBattleMapId, SMASH_PREP_MAP_ID } from './smash/smash_rules'
import type { HeroProjectileEntity, RemotePlayerState, WorldContext } from './types'
import { clamp } from './utils'

function resolveRemoteOwnerSlot(world: WorldContext['world'], pid: number): number {
  const fighters = world.smash.fighters
  for (let i = 0; i < fighters.length; i++) {
    if (fighters[i].pid === pid) return fighters[i].slot
  }
  return -1
}

function toSyncedHeroProjKind(raw: string | undefined): HeroProjectileEntity['kind'] | undefined {
  if (
    raw === 'hydro_arrow' ||
    raw === 'riptide_arrow' ||
    raw === 'burst_arrow' ||
    raw === 'dawn_phoenix'
  ) {
    return raw
  }
  return undefined
}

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
    `${world.currentMap.id},${Math.round(p.x)},${Math.round(p.y)},${mp.instanceId},1`,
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
  const urgent =
    (isArenaBattleMapId(world.currentMap.id) && world.smash.phase === 'fighting') ||
    (world.currentMap.id === SMASH_PREP_MAP_ID && world.smash.prepSparring)
  emitMp(ctx, 0, 'wv', data, urgent)
}

export function mpSendHeroProjectile(ctx: WorldContext, spec: SpawnHeroProjectileSpec): void {
  const { world } = ctx
  if (!hasSameMapPeers(world)) return
  const data =
    `${spec.kind},${Math.round(spec.x)},${Math.round(spec.y)},` +
    `${Math.round(spec.vx)},${Math.round(spec.vy)},${Math.round(spec.gravity)},` +
    `${Math.round(spec.w)},${Math.round(spec.h)},${spec.facing},${Math.round(spec.maxAge * 100)}`
  const urgent =
    (isArenaBattleMapId(world.currentMap.id) && world.smash.phase === 'fighting') ||
    (world.currentMap.id === SMASH_PREP_MAP_ID && world.smash.prepSparring)
  emitMp(ctx, 0, 'hp', data, urgent)
}

export function mpSendHeroField(
  ctx: WorldContext,
  spec: SpawnHeroFieldSpec,
  ownerSlot: number
): void {
  const { world } = ctx
  if (!hasSameMapPeers(world)) return
  const data =
    `${spec.kind},${Math.round(spec.x)},${Math.round(spec.y)},` +
    `${Math.round(spec.radius)},${Math.round(spec.maxAge * 100)},${ownerSlot}`
  emitMp(ctx, 0, 'hf', data, true)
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
    if (!isSameInstancePeer(world, remote)) return true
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

  if (kind === 'hp') {
    if (!isSameInstancePeer(world, remote)) return true
    const f = splitParts(data, ',')
    const pKind = toSyncedHeroProjKind(f[0])
    if (pKind === undefined) return true
    const px = toNum(f[1], 0)
    const py = toNum(f[2], 0)
    const pvx = toNum(f[3], 0)
    const pvy = toNum(f[4], 0)
    const pgrav = toNum(f[5], 0)
    const pw = Math.max(4, toNum(f[6], 24))
    const ph = Math.max(4, toNum(f[7], 10))
    const pfacing: 1 | -1 = toNum(f[8], 1) >= 0 ? 1 : -1
    const pmaxAge = clamp(toNum(f[9], 90) / 100, 0.1, 4.0)
    const ownerSlot = resolveRemoteOwnerSlot(world, fromPid)
    world.heroProjectiles.push({
      kind: pKind,
      x: px,
      y: py,
      vx: pvx,
      vy: pvy,
      gravity: pgrav,
      w: pw,
      h: ph,
      facing: pfacing,
      age: 0,
      maxAge: pmaxAge,
      mult: 0,
      spGain: 0,
      knockX: 0,
      launchY: 0,
      hitstun: 0,
      hitTick: 0,
      hitUids: {},
      remoteVisualOnly: true,
      ownerPid: fromPid,
      smashOwnerSlot: ownerSlot
    })
    return true
  }

  if (kind === 'hf') {
    if (!isSameInstancePeer(world, remote)) return true
    const f = splitParts(data, ',')
    if (f[0] !== 'dandelion_field') return true
    const fx = toNum(f[1], 0)
    const fy = toNum(f[2], 0)
    const fradius = clamp(toNum(f[3], 180), 40, 420)
    const fmaxAge = clamp(toNum(f[4], 600) / 100, 0.2, 12.0)
    const parsedSlot = Math.round(toNum(f[5], -1))
    const resolvedSlot = resolveRemoteOwnerSlot(world, fromPid)
    const ownerSlot = resolvedSlot >= 0 ? resolvedSlot : parsedSlot
    world.heroFields.push({
      kind: 'dandelion_field',
      x: fx,
      y: fy,
      radius: fradius,
      age: 0,
      maxAge: fmaxAge,
      ownerSlot,
      healAccum: 0
    })
    return true
  }

  return false
}
