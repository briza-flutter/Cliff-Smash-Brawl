/**
 * 冒险岛风 2D RPG - 玩家控制、洛英风多分支连招状态机、滑步/大招位移与平台碰撞
 */

import {
  getHeroKit,
  getHeroProto,
  getMoveDef,
  PLAYABLE_HERO_IDS,
  SP_CONFIG,
  STAMINA_CONFIG,
  type ActionInputKind,
  type ActionStateId,
  type HeroHookContext,
  type MoveBalanceDef
} from '../characters/index'
import { CONFIG } from '../config'
import {
  applyEnterComboWindows,
  defaultAttackTarget,
  defaultCanCancel,
  isCombatBusy
} from './action_rules'
import { getActionPlaybackScale, stepMoveHitWindows } from './combat'
import {
  FIGHTER_HURT_HOLD_RATIO,
  getFighterHurtDrag,
  getFighterHurtGravityScale,
  isFighterGroundHurtDone,
  shouldHoldFighterHurtPose
} from './fighter_shared'
import { createHeroHookContext } from './hero_hook_ctx'
import { setPvpReturnTarget } from './pvp'
import { PVP_ARENA_MAP_ID } from './pvp_rules'
import { isArenaBattleMapId, SMASH_ARENA_MAP_ID, SMASH_MATCH } from './smash/smash_rules'
import { applyNoelleAllyGuard, trySmashAirRecoveryDodge } from './smash/smash_interactions'
import { handleSmashPanelAction, tryUseHeldSmashOrb } from './smash/smash_runtime'
import type { InputSnapshot, MapleWorld, PlayerState, WorldContext } from './types'
import { addFloatingText, clamp, findLandingPlatform, getActiveInteractTarget } from './utils'
import { getConfinedXRange } from './zones'

function tryInteract(ctx: WorldContext): void {
  const { world } = ctx
  if (world.settingsPanelOpen) {
    world.settingsPanelOpen = false
    world.playSfx('uiClick')
    return
  }
  if (world.mobileLayoutEditOpen) {
    world.mobileLayoutEditOpen = false
    world.playSfx('uiClick')
    return
  }
  if (world.smash.hubOpen) {
    world.smash.hubOpen = false
    world.playSfx('uiClick')
    return
  }
  if (
    isArenaBattleMapId(world.currentMap.id) &&
    (world.smash.phase === 'fighting' || world.smash.prepSparring) &&
    tryUseHeldSmashOrb(ctx)
  ) {
    return
  }
  const target = getActiveInteractTarget(world)
  if (target !== undefined && target.kind === 'npc_hero') {
    const heroButtons = []
    let defaultIdx = 0
    for (let i = 0; i < PLAYABLE_HERO_IDS.length; i++) {
      const hid = PLAYABLE_HERO_IDS[i]
      const hp = getHeroProto(hid)
      const isCur = world.player.heroId === hid
      if (isCur) defaultIdx = i
      heroButtons.push({
        label: isCur ? `✓ ${hp.name}` : hp.name,
        tone: (isCur ? 'gold' : 'secondary') as 'gold' | 'secondary',
        onConfirm: (): boolean => {
          handleSmashPanelAction(ctx, { type: 'select_hero', heroId: hid })
          return true
        }
      })
    }
    world.openDialog({
      id: 'smash_prep_hero_switch',
      title: '备战教官 · 切换出战角色',
      message:
        `当前出战：${getHeroProto(world.player.heroId).name}\n` +
        '选择任意角色立即切换，并在备战大厅热身试招：',
      tone: 'info',
      closable: true,
      defaultIdx,
      buttons: heroButtons
    })
    return
  }
  if (target !== undefined && target.kind === 'portal' && target.portal !== undefined) {
    const portal = target.portal
    if (portal.toMap === 'pvp_arena') {
      setPvpReturnTarget(
        world.currentMap.id,
        world.player.x + world.player.w * 0.5,
        world.player.y + world.player.h
      )
    } else if (portal.toMap === SMASH_ARENA_MAP_ID) {
      world.smash.returnMapId = world.currentMap.id
      world.smash.returnX = world.player.x + world.player.w * 0.5
      world.smash.returnGroundY = world.player.y + world.player.h
      world.smash.onlineMode = false
      world.smash.inviterPid = 0
    }
    world.playSfx('portalEnter')
    ctx.requestMapLoad?.(portal.toMap, portal.spawnX, portal.spawnGroundY)
  }
}

const BUFFER_TTL_SEC = 0.22

function buildPlayerHookCtx(
  world: MapleWorld,
  ctx?: WorldContext,
  uiBlocking = false
): HeroHookContext {
  return createHeroHookContext(
    world,
    {
      uiBlocking,
      enterAction: (state, input) => enterActionState(world, world.player, state, input, ctx),
      canCancel: (kind) => canCancelInto(world, world.player, kind),
      getPlaybackScale: (state) =>
        getActionPlaybackScale(state, world.player.atkSpeed, world.player.heroId)
    },
    ctx
  )
}

function canCancelInto(world: MapleWorld, player: PlayerState, kind: ActionInputKind): boolean {
  const kit = getHeroKit(player.heroId)
  const hookRes = kit.hooks.canCancel?.(buildPlayerHookCtx(world), kind)
  if (hookRes !== undefined) return hookRes

  return defaultCanCancel(player, kit, kind)
}

function enterActionState(
  world: MapleWorld,
  player: PlayerState,
  state: ActionStateId,
  input: InputSnapshot,
  ctx?: WorldContext
): void {
  const kit = getHeroKit(player.heroId)
  const def = getMoveDef(state, player.heroId)
  player.actionState = state
  player.actionTime = 0
  player.firedHitMask = {}
  player.bufferedInput = ''
  player.bufferTimer = 0
  player.hardStun = false
  if (state !== 'a3' && state !== 'm3') {
    player.isAirSpike = false
  }
  if (def.category === 'attack') {
    if ((player.dodgeHeavyTimer ?? 0) > 0) {
      player.dodgeHeavyTimer = 0
      player.dodgeHeavySwing = true
    } else {
      player.dodgeHeavySwing = false
    }
  } else {
    player.dodgeHeavySwing = false
  }

  if (def.lockFacingOnEnter !== true) {
    if (input.left && !input.right) player.facing = -1
    else if (input.right && !input.left) player.facing = 1
  }

  applyEnterComboWindows(player, state, def)

  if (state === 'dodge') {
    player.invulnTimer = Math.max(player.invulnTimer, kit.behavior.dodge.initInvulnSec)
    player.dodgeCd = STAMINA_CONFIG.DODGE_CD_SEC
    player.stamina = Math.max(0, player.stamina - STAMINA_CONFIG.DODGE_COST)
    player.staminaRegenDelay = STAMINA_CONFIG.REGEN_DELAY_SEC
    if (!player.grounded) {
      player.vy = Math.min(player.vy, 0) * 0.2
    }
  } else if (state === 'ult' || state === 'burst_bow' || state === 'burst_melee') {
    player.invulnTimer = Math.max(player.invulnTimer, 0.25)
  }

  if (def.sfx !== undefined) {
    world.playSfx(def.sfx)
  }
  if (def.enterHopVy !== undefined && (def.enterHopGroundedOnly === false || player.grounded)) {
    player.vy = def.enterHopVy
    player.grounded = false
  }

  kit.hooks.onEnterAction?.(buildPlayerHookCtx(world, ctx), state, input)
  if (
    player.heroId === 'noelle' &&
    state === 'skill' &&
    ((isArenaBattleMapId(world.currentMap.id) &&
      (world.smash.phase === 'fighting' || world.smash.prepSparring)) ||
      (world.currentMap.id === PVP_ARENA_MAP_ID && world.pvp.phase === 'training'))
  ) {
    let localSlot = 0
    for (let i = 0; i < world.smash.fighters.length; i++) {
      if (world.smash.fighters[i].isPlayer) {
        localSlot = world.smash.fighters[i].slot
        break
      }
    }
    applyNoelleAllyGuard(world, localSlot, player)
  }
}

function dispatchActionInput(ctx: WorldContext, kind: ActionInputKind, input: InputSnapshot): void {
  const { world } = ctx
  const player = world.player
  const kit = getHeroKit(player.heroId)
  const hookCtx = buildPlayerHookCtx(world, ctx)

  if (player.actionState === 'hurt') {
    if (
      kind === 'D' &&
      ((isArenaBattleMapId(world.currentMap.id) &&
        (world.smash.phase === 'fighting' || world.smash.prepSparring)) ||
        (world.currentMap.id === PVP_ARENA_MAP_ID && world.pvp.phase === 'training'))
    ) {
      for (let i = 0; i < world.smash.fighters.length; i++) {
        const f = world.smash.fighters[i]
        if (f.isPlayer) {
          if (
            trySmashAirRecoveryDodge(world, f, player, input, () =>
              enterActionState(world, player, 'dodge', input, ctx)
            )
          ) {
            return
          }
          break
        }
      }
    }
    if (
      (kind === 'D' || kind === 'E') &&
      player.actionTime >= getMoveDef('hurt', player.heroId).duration * 0.72
    ) {
      player.bufferedInput = kind
      player.bufferTimer = BUFFER_TTL_SEC
    }
    return
  }

  if (player.knockbackTimer > 0) {
    if (
      (kind === 'D' || kind === 'E') &&
      player.knockbackTimer <= SMASH_MATCH.CLASH_CANCEL_WINDOW_SEC
    ) {
      if (kind !== 'D' || (player.dodgeCd <= 0 && player.stamina >= STAMINA_CONFIG.DODGE_COST)) {
        player.knockbackTimer = 0
        player.guardHitTimer = 0
      }
    } else {
      if ((kind === 'D' || kind === 'E') && player.bufferedInput === '') {
        player.bufferedInput = kind
        player.bufferTimer = BUFFER_TTL_SEC
      }
      return
    }
  }

  if (
    player.actionState === 'ult' ||
    player.actionState === 'burst_bow' ||
    player.actionState === 'burst_melee'
  ) {
    return
  }

  if (kind === 'Q') {
    if (kit.hooks.onTryInput?.(hookCtx, 'Q', input) === true) return
    if (player.sp < SP_CONFIG.ULT_COST) {
      world.playSfx('uiError')
      addFloatingText(
        world,
        player.x + player.w * 0.5,
        player.y - 36,
        `能量不足 (${Math.floor(player.sp)}/100)`,
        'info'
      )
      return
    }
    player.sp = Math.max(0, player.sp - SP_CONFIG.ULT_COST)
    player.vy = 0
    player.trailSamples.length = 0
    enterActionState(world, player, 'ult', input, ctx)
    return
  }

  if (kind === 'D') {
    if (player.dodgeCd > 0) return
    if (player.stamina < STAMINA_CONFIG.DODGE_COST) {
      world.playSfx('uiError')
      addFloatingText(world, player.x + player.w * 0.5, player.y - 36, '体力不足', 'info')
      return
    }
    if (canCancelInto(world, player, 'D')) {
      enterActionState(world, player, 'dodge', input, ctx)
    } else {
      player.bufferedInput = 'D'
      player.bufferTimer = BUFFER_TTL_SEC
    }
    return
  }

  if (kind === 'E') {
    if (canCancelInto(world, player, 'E')) {
      kit.hooks.onTryInput?.(hookCtx, 'E', input)
    } else {
      player.bufferedInput = 'E'
      player.bufferTimer = BUFFER_TTL_SEC
    }
    return
  }

  if (!canCancelInto(world, player, kind)) {
    if (kit.hooks.shouldSuppressBuffer?.(hookCtx, kind) === true) return
    if (player.bufferedInput === '') {
      player.bufferedInput = kind
      player.bufferTimer = BUFFER_TTL_SEC
    }
    return
  }

  if (
    kind === 'A' &&
    ((isArenaBattleMapId(world.currentMap.id) &&
      (world.smash.phase === 'fighting' || world.smash.prepSparring)) ||
      (world.currentMap.id === PVP_ARENA_MAP_ID && world.pvp.phase === 'training')) &&
    !player.grounded &&
    input.down
  ) {
    player.isAirSpike = true
    player.vy = Math.max(player.vy, 220)
    if (player.heroId === 'tartaglia') {
      const rt = player.heroRuntime as { stance?: 'bow' | 'melee' }
      if (rt.stance === 'bow') rt.stance = 'melee'
      enterActionState(world, player, 'm3', input, ctx)
    } else {
      enterActionState(world, player, 'a3', input, ctx)
    }
    return
  }

  if (kit.hooks.onDispatchAction?.(hookCtx, kind, input) === true) {
    return
  }

  enterActionState(world, player, defaultAttackTarget(player), input, ctx)
}

function samplePlayerTrail(player: PlayerState, duration: number, dt: number): void {
  player.trailAccum += dt
  if (player.trailAccum < 0.032) return
  player.trailAccum = 0
  player.trailSamples.push({
    footX: player.x + player.w * 0.5,
    footY: player.y + player.h,
    facing: player.facing,
    state: player.actionState,
    actionTime: player.actionTime,
    duration
  })
  if (player.trailSamples.length > 6) {
    player.trailSamples.shift()
  }
}

function applyMotionDefVelocity(
  player: PlayerState,
  moveDef: MoveBalanceDef,
  moveDir: number,
  u: number
): boolean {
  const motion = moveDef.motion
  if (motion === undefined) return false
  const fallbackVx =
    motion.fallbackToMoveControl === true && moveDef.moveControl !== undefined
      ? moveDir *
        player.moveSpeed *
        (player.grounded ? moveDef.moveControl.groundedFactor : moveDef.moveControl.airFactor)
      : 0
  if ((motion.groundedOnly !== true || player.grounded) && u >= motion.startU && u <= motion.endU) {
    if (motion.counterInputFactor !== undefined && moveDir === -player.facing) {
      player.vx = moveDir * player.moveSpeed * motion.counterInputFactor
      return true
    }
    const scale =
      motion.scaleWithAtkSpeed === true
        ? getActionPlaybackScale(player.actionState, player.atkSpeed, player.heroId)
        : 1
    const baseVx = player.facing * motion.speed * scale
    if (
      motion.easeOutFromU !== undefined &&
      u > motion.easeOutFromU &&
      motion.endU > motion.easeOutFromU
    ) {
      const t = clamp((u - motion.easeOutFromU) / (motion.endU - motion.easeOutFromU), 0, 1)
      const s = t * t * (3 - 2 * t)
      player.vx = baseVx + (fallbackVx - baseVx) * s
    } else {
      player.vx = baseVx
    }
    return true
  }
  if (motion.fallbackToMoveControl === true && moveDef.moveControl !== undefined) {
    player.vx = fallbackVx
    return true
  }
  player.vx = 0
  return true
}

export function updatePlayer(ctx: WorldContext, dt: number, input: InputSnapshot): void {
  const { world } = ctx
  const player = world.player
  const kit = getHeroKit(player.heroId)

  player.attackCd = Math.max(0, player.attackCd - dt)
  player.invulnTimer = Math.max(0, player.invulnTimer - dt)
  player.hurtBlinkTimer = Math.max(0, player.hurtBlinkTimer - dt)
  player.knockbackTimer = Math.max(0, player.knockbackTimer - dt)
  player.guardBlockCd = Math.max(0, player.guardBlockCd - dt)
  player.guardHitTimer = Math.max(0, player.guardHitTimer - dt)
  player.dropThroughTimer = Math.max(0, player.dropThroughTimer - dt)
  player.dodgeCd = Math.max(0, player.dodgeCd - dt)
  player.riptideTimer = Math.max(0, player.riptideTimer - dt)
  if ((player.dodgeHeavyTimer ?? 0) > 0) {
    player.dodgeHeavyTimer = Math.max(0, (player.dodgeHeavyTimer ?? 0) - dt)
  }

  if (player.staminaRegenDelay > 0) {
    player.staminaRegenDelay = Math.max(0, player.staminaRegenDelay - dt)
  } else if (player.stamina < player.maxStamina) {
    player.stamina = Math.min(player.maxStamina, player.stamina + STAMINA_CONFIG.REGEN_PER_SEC * dt)
  }

  if (player.bufferTimer > 0) {
    player.bufferTimer = Math.max(0, player.bufferTimer - dt)
    if (player.bufferTimer <= 0) {
      player.bufferedInput = ''
    }
  }

  if (!isCombatBusy(player.actionState)) {
    if (player.postLightWindow > 0) {
      player.postLightWindow = Math.max(0, player.postLightWindow - dt)
    } else if (player.comboChainContext !== 0) {
      player.comboChainContext = 0
    }
  }

  let moveDir = 0
  if (input.left) moveDir -= 1
  if (input.right) moveDir += 1

  const pvpKoFreeze = world.pvp.phase === 'training' && world.pvp.ai.playerKoTimer > 0
  const pvpKoDefeat = pvpKoFreeze && world.smash.fighters[0]?.alive === false
  const uiBlocking =
    world.playerDead ||
    pvpKoFreeze ||
    world.dialog.open ||
    world.settingsPanelOpen ||
    world.mobileLayoutEditOpen ||
    world.smash.hubOpen ||
    world.smash.rulesOpen ||
    world.smash.phase === 'lobby' ||
    world.smash.phase === 'map_roll' ||
    world.smash.phase === 'hero_pick' ||
    world.smash.phase === 'countdown' ||
    world.smash.phase === 'match_end'

  if (!world.playerDead && !pvpKoFreeze && !world.dialog.open && input.interactPressed) {
    tryInteract(ctx)
  }
  if (player.suppressCdTimer > 0) {
    player.suppressCdTimer = Math.max(0, player.suppressCdTimer - dt)
  }

  const hookCtx = buildPlayerHookCtx(world, ctx, uiBlocking)
  kit.hooks.onUpdate?.(hookCtx, dt, input)

  if (uiBlocking) {
    moveDir = 0
  } else {
    if (input.ultPressed) dispatchActionInput(ctx, 'Q', input)
    if (input.dodgePressed) dispatchActionInput(ctx, 'D', input)
    if (input.skillPressed) dispatchActionInput(ctx, 'E', input)
    if (input.attackPressed) dispatchActionInput(ctx, 'A', input)
  }

  const freezeHorizontal = kit.hooks.shouldFreezeHorizontal?.(player) === true
  if (freezeHorizontal) {
    moveDir = 0
  }
  const lockActionTime = kit.hooks.shouldLockActionTime?.(player) === true

  if (world.playerDead || pvpKoDefeat) {
    const defeatDur = getMoveDef('defeat', player.heroId).duration
    if (player.actionState !== 'defeat') {
      player.actionState = 'defeat'
      player.actionTime = 0
    } else {
      player.actionTime = Math.min(defeatDur, player.actionTime + dt)
    }
    player.vx = 0
    player.invulnTimer = 0
    player.hurtBlinkTimer = 0
    player.trailSamples.length = 0
  } else if (isCombatBusy(player.actionState)) {
    const actionDt = lockActionTime
      ? 0
      : dt * getActionPlaybackScale(player.actionState, player.atkSpeed, player.heroId)
    player.actionTime += actionDt
    const def = getMoveDef(player.actionState, player.heroId)
    const u = def.duration > 0 ? player.actionTime / def.duration : 1

    if (def.allowTurn === true && kit.hooks.shouldLockTurn?.(player) !== true && moveDir !== 0) {
      player.facing = moveDir > 0 ? 1 : -1
    }

    stepMoveHitWindows(ctx)

    const stepRes = kit.hooks.onStepActiveMove?.(hookCtx, dt, actionDt, input)

    const inDefTrail =
      def.trailRange !== undefined && u >= def.trailRange[0] && u <= def.trailRange[1]
    if (inDefTrail || kit.hooks.shouldSampleTrail?.(player, u) === true) {
      samplePlayerTrail(player, def.duration, dt)
    } else if (
      player.trailSamples.length > 0 &&
      def.category !== 'dodge' &&
      def.category !== 'ult'
    ) {
      player.trailSamples.length = 0
    }

    if (stepRes !== 'ended_early') {
      const mapId = world.currentMap.id
      const holdHurtPose = shouldHoldFighterHurtPose(
        mapId,
        false,
        player.actionState,
        player.grounded,
        player.knockbackTimer,
        false
      )
      const pvpGroundHurtDone = isFighterGroundHurtDone(
        mapId,
        false,
        player.actionState,
        player.grounded,
        player.knockbackTimer
      )

      if (holdHurtPose) {
        // 浮空受击/大乱斗击飞失控态：倒计时未归零前禁止切回待机（无法按 E 闪避或二段跳）
        player.actionTime = Math.min(player.actionTime, def.duration * FIGHTER_HURT_HOLD_RATIO)
      } else if (
        player.actionState !== 'hurt' &&
        player.bufferedInput !== '' &&
        canCancelInto(world, player, player.bufferedInput)
      ) {
        const buffered = player.bufferedInput
        player.bufferedInput = ''
        player.bufferTimer = 0
        dispatchActionInput(ctx, buffered, input)
      } else if (stepRes !== 'hold' && (pvpGroundHurtDone || player.actionTime >= def.duration)) {
        if (def.endWindow === 'postAttack') {
          player.postLightWindow = 0.65
        } else {
          player.comboChainContext = 0
        }
        player.actionState = 'idle'
        player.actionTime = 0
        player.isAirSpike = false
        player.hardStun = false
        player.dodgeHeavySwing = false
        if (player.guardHitTimer <= 0) {
          player.trailSamples.length = 0
        }
        if (player.bufferedInput !== '') {
          const buffered = player.bufferedInput
          player.bufferedInput = ''
          player.bufferTimer = 0
          dispatchActionInput(ctx, buffered, input)
        }
      }
    }
  } else {
    if (player.guardHitTimer > 0) {
      const idleDef = getMoveDef(player.actionState, player.heroId)
      samplePlayerTrail(player, idleDef.duration, dt)
    } else {
      player.trailSamples.length = 0
    }
    if (player.knockbackTimer > 0) {
      player.actionState = 'idle'
      player.actionTime += dt
      if (
        player.knockbackTimer <= SMASH_MATCH.CLASH_CANCEL_WINDOW_SEC &&
        (player.bufferedInput === 'D' || player.bufferedInput === 'E')
      ) {
        const buffered = player.bufferedInput
        player.bufferedInput = ''
        player.bufferTimer = 0
        dispatchActionInput(ctx, buffered, input)
      }
    } else if (moveDir !== 0) {
      player.actionState = 'run'
      player.actionTime += dt
    } else {
      player.actionState = 'idle'
      player.actionTime += dt
    }
  }

  const st = player.actionState
  const moveDef = getMoveDef(st, player.heroId)
  const u = moveDef.duration > 0 ? player.actionTime / moveDef.duration : 0

  if (moveDef.invulnEndU !== undefined && u <= moveDef.invulnEndU && !world.playerDead) {
    const minInv = st === 'ult' ? 0.12 : st === 'dodge' ? 0.14 : 0.1
    player.invulnTimer = Math.max(player.invulnTimer, minInv)
  }

  let smashMoveMult = 1
  if (isArenaBattleMapId(world.currentMap.id)) {
    for (let si = 0; si < world.smash.fighters.length; si++) {
      const sf = world.smash.fighters[si]
      if (sf.isPlayer && sf.alive) {
        if (sf.galeBuffTimer > 0) smashMoveMult = SMASH_MATCH.GALE_BUFF_SPEED_MULT
        else if (sf.heldOrb === 'gale') smashMoveMult = SMASH_MATCH.GALE_HOLD_SPEED_MULT
        break
      }
    }
  }
  if (player.knockbackTimer > 0 || st === 'hurt' || (lockActionTime && !player.grounded)) {
    if (lockActionTime) {
      player.invulnTimer = Math.max(player.invulnTimer, 0.14)
    }
    const drag = getFighterHurtDrag(world.currentMap.id, player.grounded)
    player.vx *= Math.max(0, 1 - dt * drag)
  } else if (kit.hooks.onStepVelocity?.(hookCtx, moveDir, u) === true) {
    // 由英雄专属速度钩子接管
  } else if (applyMotionDefVelocity(player, moveDef, moveDir, u)) {
    // 招式位移速度
  } else if (moveDef.moveControl !== undefined) {
    const factor = player.grounded
      ? moveDef.moveControl.groundedFactor
      : moveDef.moveControl.airFactor
    player.vx = moveDir * player.moveSpeed * smashMoveMult * factor
  } else if (isCombatBusy(st)) {
    player.vx = 0
  } else {
    player.vx = moveDir * player.moveSpeed * smashMoveMult
    if (moveDir !== 0) {
      player.facing = moveDir > 0 ? 1 : -1
    }
  }

  if (
    !uiBlocking &&
    input.jumpPressed &&
    st !== 'ult' &&
    st !== 'burst_bow' &&
    st !== 'burst_melee' &&
    st !== 'hurt' &&
    player.knockbackTimer <= 0 &&
    !lockActionTime &&
    !freezeHorizontal
  ) {
    if (player.grounded && input.down && player.standingOneWay) {
      player.dropThroughTimer = CONFIG.PLAYER.DROP_THROUGH_SEC
      player.grounded = false
      player.standingOneWay = false
      player.y += 4
    } else if (player.grounded) {
      const hero = getHeroProto(player.heroId)
      player.vy = hero.jumpVel
      player.grounded = false
      player.standingOneWay = false
      player.jumpsLeft = 1
      world.playSfx('jump')
    } else if (player.jumpsLeft > 0) {
      const hero = getHeroProto(player.heroId)
      const bonus = player.armorLv >= 5 ? -60 : 0
      player.vy = hero.doubleJumpVel + bonus
      player.jumpsLeft = 0
      world.playSfx('doubleJump')
    }
  }

  const prevBottom = player.y + player.h
  const hoverRange = moveDef.hoverRange
  const inHover = hoverRange !== undefined && u >= hoverRange[0] && u <= hoverRange[1]
  if (inHover) {
    player.vy = 0
  } else {
    const gravScale = getFighterHurtGravityScale(world.currentMap.id, st, false)
    player.vy = Math.min(
      player.vy + CONFIG.PLAYER.GRAVITY * gravScale * dt,
      CONFIG.PLAYER.MAX_FALL_SPEED
    )
  }
  const xRange = getConfinedXRange(world.currentMap, player.x + player.w * 0.5, player.w)
  player.x = clamp(player.x + player.vx * dt, xRange.minX, xRange.maxX)
  player.y += player.vy * dt
  const currBottom = player.y + player.h

  const wasGrounded = player.grounded
  const prevVy = player.vy
  player.grounded = false
  player.standingOneWay = false

  const landedPlat = findLandingPlatform(
    world.currentMap.platforms,
    player.x,
    player.w,
    player.vy,
    prevBottom,
    currBottom,
    player.dropThroughTimer <= 0
  )
  if (landedPlat !== undefined) {
    player.y = landedPlat.y - player.h
    player.vy = 0
    player.grounded = true
    player.standingOneWay = landedPlat.oneWay
    player.jumpsLeft = 2
    if (
      !wasGrounded &&
      world.currentMap.id === SMASH_ARENA_MAP_ID &&
      player.actionState === 'hurt' &&
      player.knockbackTimer <= 0
    ) {
      player.actionState = moveDir !== 0 ? 'run' : 'idle'
      player.actionTime = 0
      player.vx = moveDir * player.moveSpeed
      if (player.guardHitTimer <= 0) {
        player.trailSamples.length = 0
      }
    }
    if (!wasGrounded && prevVy >= 260) {
      world.playSfx('land')
    }
  }

  if (player.y > world.currentMap.height + 100 && world.currentMap.id !== SMASH_ARENA_MAP_ID) {
    const sp = world.currentMap.defaultSpawn
    player.x = clamp(sp.x - player.w * 0.5, 0, world.currentMap.width - player.w)
    player.y = sp.groundY - player.h
    player.vy = 0
    world.prevPlayerX = player.x
    world.prevPlayerY = player.y
  }
}
