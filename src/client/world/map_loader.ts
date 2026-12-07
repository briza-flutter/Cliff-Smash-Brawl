/**
 * 纯 PVP 地图切换与初始化
 */

import { getHeroKit, STAMINA_CONFIG } from '../characters/index'
import { CONFIG } from '../config'
import { MAPS, type MapData } from '../maps'
import { allocInstanceId, mpOnLocalMapChange } from './multiplayer'
import { recalcPlayerStats } from './progression'
import { smashOnMapLoaded } from './smash/smash_runtime'
import type { WorldContext } from './types'
import { clamp, updateCamera } from './utils'

export function spawnInitialMapMonsters(
  _ctx: WorldContext,
  _entryX: number,
  _entryGroundY: number
): void {}

export function loadMap(
  ctx: WorldContext,
  mapId: string,
  spawnX?: number,
  spawnGroundY?: number,
  _preserveSpectateTargetPid?: number,
  forcedInstanceId?: number
): void {
  const { world, spawnTimers } = ctx
  const mapData: MapData | undefined = MAPS[mapId]
  if (mapData === undefined) {
    console.warn(`[CliffBrawl] 尝试切换到不存在的地图 ID: ${mapId}`)
    return
  }

  if (forcedInstanceId !== undefined && forcedInstanceId > 0) {
    world.mp.instanceId = forcedInstanceId
  } else if (world.mp.instanceId <= 0) {
    world.mp.instanceId = allocInstanceId(world.mp)
  }

  world.currentMap = mapData
  world.arena = { phase: 'none' }
  world.victoryPortalActive = false
  world.monsters = []
  world.loots = []
  world.lootRevealBursts = []
  world.waves = []
  world.heroProjectiles = []
  world.heroFields = []
  world.arcaneOrbs = []
  world.evieSpells = []
  world.slashEffects = []
  world.bossTelegraphs = []
  world.bossSlashes = []
  world.bossProjectiles = []
  world.poisonDeathAnims = []
  world.floatingTexts = []
  world.hitstopTimer = 0
  world.shakeTimer = 0
  world.shakeAmp = 0
  world.settingsPanelOpen = false
  world.mobileLayoutEditOpen = false
  world.playerDead = false
  world.spectating = false
  world.spectateTargetPid = 0
  world.spectateLostTimer = 0
  if (world.dialog.open && world.dialog.config.id === 'mp_party_invite') {
    world.closeDialog(false)
  }
  spawnTimers.length = 0

  const player = world.player
  const sx = spawnX ?? mapData.defaultSpawn.x
  const sy = spawnGroundY ?? mapData.defaultSpawn.groundY

  player.sp = 0
  recalcPlayerStats(player, true, world)

  player.x = clamp(sx - player.w * 0.5, 0, mapData.width - player.w)
  player.y = sy - player.h
  player.vx = 0
  player.vy = 0
  player.grounded = true
  player.standingOneWay = false
  player.jumpsLeft = 2
  player.dropThroughTimer = 0
  player.knockbackTimer = 0
  player.hurtBlinkTimer = 0
  player.actionState = 'idle'
  player.actionTime = 0
  player.comboChainContext = 0
  player.postLightWindow = 0
  player.stamina = STAMINA_CONFIG.MAX_STAMINA
  player.maxStamina = STAMINA_CONFIG.MAX_STAMINA
  player.staminaRegenDelay = 0
  player.dodgeCd = 0
  player.riptideTimer = 0
  getHeroKit(player.heroId).hooks.resetForMap?.(player.heroRuntime, false)
  player.suppressCdTimer = 0
  player.bufferedInput = ''
  player.bufferTimer = 0
  player.firedHitMask = {}
  player.trailSamples.length = 0
  player.invulnTimer = Math.max(player.invulnTimer, CONFIG.SPAWN.ENTRY_INVULN_SEC)

  world.mp.awaitingInitialMonsters = false
  world.mp.awaitingMonstersTimer = 0

  smashOnMapLoaded(ctx)
  updateCamera(world)
  mpOnLocalMapChange(ctx)
  world.syncMapBgm()
}
