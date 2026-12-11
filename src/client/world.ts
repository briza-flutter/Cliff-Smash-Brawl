/**
 * 纯 PVP 悬崖大乱斗 - 核心逻辑层入口（TS -> Lua）
 */

import { resolveMapBgmPacked, type SfxKey } from './audio_config'
import {
  DEFAULT_HERO_ID,
  getDefaultWeaponForHero,
  getHeroKit,
  getHeroProto,
  getNextPlayableHeroId,
  getPlayableHeroIndex,
  PLAYABLE_HERO_IDS,
  SP_CONFIG,
  STAMINA_CONFIG,
  type HeroProto
} from './characters/index'
import { CONFIG } from './config'
import { MAPS, START_MAP_ID } from './maps'
import {
  createDefaultKeybindings,
  createDefaultKeybindingsForMode,
  findBoundAction,
  getActionLabel,
  getKeyLabel,
  type BindableActionId,
  type KeyCodeId
} from './ui/keybindings'
import {
  cloneMobileLayoutProfile,
  createDefaultMobileLayoutProfile,
  type MobileLayoutProfile
} from './ui/mobile_layout'
import { updateHeroFields, updateHeroProjectiles, updateWaves } from './world/combat'
import { updateMonsters } from './world/entities'
import {
  createInitialHeroProfiles,
  syncHeroProfileFromPlayer,
  syncPlayerFromHeroProfile
} from './world/hero_profiles'
import { loadMap } from './world/map_loader'
import {
  createInitialMultiplayerState,
  handleMpPacket,
  handleMpRoster,
  mpBroadcastPlayerState,
  stepMultiplayer,
  updateRemotePlayers,
  type MpPacketHandlers
} from './world/multiplayer'
import { updatePlayer } from './world/player'
import { recalcPlayerStats } from './world/progression'
import {
  createInitialPvpState,
  handlePvpPanelAction,
  pvpStepVictim,
  setPvpReturnTarget
} from './world/pvp'
import { createPvpAiHooks } from './world/pvp_ai'
import { PVP_ARENA_MAP_ID } from './world/pvp_rules'
import { isArenaBattleMapId, SMASH_ARENA_MAP_ID, SMASH_PREP_MAP_ID } from './world/smash/smash_rules'
import {
  createInitialSmashState,
  handleIncomingSmashPacket,
  handleSmashPanelAction,
  openMinigameHub,
  openSmashEntry,
  prepareSmashLobbyFromGather,
  stepSmash
} from './world/smash/smash_runtime'
import type {
  AudioTransport,
  DialogConfig,
  InputSnapshot,
  MapleWorld,
  MpTransport,
  PlayerState,
  ToastTone,
  WorldContext
} from './world/types'
import { addFloatingText, clamp, updateCamera } from './world/utils'

export { computeEffectiveCritRate } from './world/combat'
export { formatCombatBindingSummary, getActionLabel, getKeyLabel } from './ui/keybindings'
export {
  buildHeroHudView,
  createHeroHookContext,
  type HeroHookContextOverrides
} from './world/hero_hook_ctx'
export {
  castExitVote,
  cycleSpectatePeer as cycleSpectateTarget,
  getAliveSameMapPeers,
  getExitVoteRequiredYes,
  getExitVoteTallies,
  isMultiplayerActive,
  isSameInstancePeer,
  MP_EXIT_VOTE_COOLDOWN_SEC,
  MP_EXIT_VOTE_DURATION_SEC,
  mpBroadcastPlayerState,
  sendChatNoticeNudge as nudgeChatNotice,
  respondPartyGather,
  startExitVote,
  type ExitVoteTallies
} from './world/multiplayer'
export type { ControlMode, InputSnapshot, MapleWorld } from './world/types'
export type { SmashPanelAction } from './world/smash/smash_types'

const EMPTY_DIALOG_CONFIG: DialogConfig = {
  id: '',
  title: '',
  message: '',
  buttons: []
}

export function getHeroTitleByCode(_code: number): string {
  return ''
}

export function createMapleWorld(
  heroId: string = DEFAULT_HERO_ID,
  saveTransport?: { exitStage?: (this: void) => void },
  mpTransport?: MpTransport,
  audioTransport?: AudioTransport
): MapleWorld {
  let nextUid = 1
  const initialHero: HeroProto = getHeroProto(heroId)
  const initialStarterWeapon = getDefaultWeaponForHero(initialHero.id)

  const player: PlayerState = {
    heroId: initialHero.id,
    heroName: initialHero.name,
    x: 800,
    y: 500,
    w: initialHero.w,
    h: initialHero.h,
    vx: 0,
    vy: 0,
    facing: 1,
    grounded: false,
    standingOneWay: false,
    jumpsLeft: 2,
    dropThroughTimer: 0,
    invulnTimer: 0,
    hurtBlinkTimer: 0,
    knockbackTimer: 0,
    guardBlockCd: 0,
    guardHitTimer: 0,
    attackCd: 0,

    sp: SP_CONFIG.INITIAL_SP,
    maxSp: SP_CONFIG.MAX_SP,
    stamina: STAMINA_CONFIG.MAX_STAMINA,
    maxStamina: STAMINA_CONFIG.MAX_STAMINA,
    staminaRegenDelay: 0,
    dodgeCd: 0,
    riptideTimer: 0,
    suppressCdTimer: 0,

    actionState: 'idle',
    actionTime: 0,
    comboChainContext: 0,
    postLightWindow: 0,
    heroRuntime: getHeroKit(initialHero.id).hooks.createRuntimeState(),
    bufferedInput: '',
    bufferTimer: 0,
    firedHitMask: {},
    ultBaseFacing: 1,
    ultDirs: [1, 1, 1],
    trailSamples: [],
    trailAccum: 0,

    level: 1,
    combatLevel: 1,
    exp: 0,
    nextExp: 40,
    hp: initialHero.baseHp,
    maxHp: initialHero.baseHp,
    atk: initialHero.baseAtk,
    def: initialHero.baseDef,
    crit: initialHero.baseCrit,
    critResist: initialHero.baseCritResist ?? CONFIG.PLAYER.BASE_CRIT_RESIST,
    critMult: initialHero.baseCritMult ?? CONFIG.PLAYER.CRIT_MULT,
    atkCapBonus: 0,
    atkSpeed: 0.78,
    moveSpeed: initialHero.moveSpeed,
    attackW: initialHero.attackW,
    maxTargets: initialHero.maxTargets,

    equippedWeaponId: initialStarterWeapon.id,
    equippedWeaponUid: 0,
    weaponLv: 0,
    armorLv: 0
  }

  const world: MapleWorld = {
    pvp: createInitialPvpState(),
    smash: createInitialSmashState(),
    mp: createInitialMultiplayerState(),
    player,
    camX: 0,
    camY: 0,
    camBaseX: 0,
    camBaseY: 0,
    camVelX: 0,
    camVelY: 0,
    camRoomAnchorX: 0,
    prevCamX: 0,
    prevCamY: 0,
    prevPlayerX: player.x,
    prevPlayerY: player.y,
    viewW: CONFIG.SCREEN.WIDTH,
    viewH: CONFIG.SCREEN.HEIGHT,
    currentMap: MAPS[START_MAP_ID],
    monsters: [],
    pickupLogs: [],
    nextPickupLogId: 1,
    waves: [],
    heroProjectiles: [],
    heroFields: [],
    slashEffects: [],
    floatingTexts: [],
    combatCalloutText: '',
    combatCalloutSub: '',
    combatCalloutTone: 'gold',
    combatCalloutTimer: 0,
    worldTime: 0,
    hitstopTimer: 0,
    shakeTimer: 0,
    shakeAmp: 0,
    charPanelOpen: false,
    heroPanelOpen: false,
    guidePanelOpen: false,
    settingsPanelOpen: false,
    mobileLayoutEditOpen: false,
    heroProfiles: createInitialHeroProfiles(),
    selectedHeroIdx: getPlayableHeroIndex(initialHero.id),
    guideHeroIdx: 0,
    inputDevice: 'kbm',
    selectedBlessingInspectIdx: 0,
    controlMode: 'kbm',
    showChatNotice: false,
    audioMuted: false,
    showMonsterHp: false,
    townCameraMode: 'smooth',
    reduceMotion: false,
    keybindings: createDefaultKeybindings(),
    mobileLayout: createDefaultMobileLayoutProfile(),
    mobileLayoutVersion: 0,
    rebindingAction: '',
    rebindStartedAt: -10,
    modalGuardTimer: 0,
    saveFeatureEnabled: false,
    victoryPortalActive: false,
    storyProgress: { clearedChapters: {} },
    arena: { phase: 'none' },
    playerDead: false,
    spectating: false,
    spectateTargetPid: 0,
    spectateLostTimer: 0,
    intro: { active: false, phase: 'done' },
    toast: { open: false, text: '', tone: 'info', remaining: 0, duration: 2.2 },
    dialog: { open: false, config: EMPTY_DIALOG_CONFIG, selectedIdx: 0, remaining: 0 },

    toggleCharPanel(): void {
      world.charPanelOpen = !world.charPanelOpen
      if (world.charPanelOpen) {
        world.settingsPanelOpen = false
        world.mobileLayoutEditOpen = false
        world.smash.hubOpen = false
        world.smash.rulesOpen = false
        world.rebindingAction = ''
        world.modalGuardTimer = 0.22
      }
      world.playSfx('uiClick')
    },
    equipWeapon: () => false,
    toggleBlessingPanel(): void {},
    closeBlessingPanel(): void {},
    selectBlessingInspect(): void {},
    openHeroPanel(): void {
      world.charPanelOpen = false
      world.settingsPanelOpen = false
      world.mobileLayoutEditOpen = false
      world.selectedHeroIdx = getPlayableHeroIndex(player.heroId)
      world.heroPanelOpen = true
      world.modalGuardTimer = 0.2
      world.playSfx('uiClick')
    },
    closeHeroPanel(): void {
      world.heroPanelOpen = false
      world.playSfx('uiClick')
    },
    openGuidePanel(): void {},
    closeGuidePanel(): void {},
    openSettingsPanel(): void {
      world.charPanelOpen = false
      world.settingsPanelOpen = true
      world.rebindingAction = ''
      world.modalGuardTimer = 0.22
      world.playSfx('uiClick')
    },
    toggleSettingsPanel(): void {
      if (world.settingsPanelOpen) {
        world.closeSettingsPanel()
      } else {
        world.openSettingsPanel()
      }
    },
    closeSettingsPanel(): void {
      world.settingsPanelOpen = false
      world.rebindingAction = ''
      world.playSfx('uiClick')
    },
    openMobileLayoutEdit(): void {
      world.charPanelOpen = false
      world.settingsPanelOpen = false
      world.rebindingAction = ''
      world.mobileLayoutEditOpen = true
      world.modalGuardTimer = 0.22
      world.playSfx('uiClick')
    },
    closeMobileLayoutEdit(): void {
      world.mobileLayoutEditOpen = false
      world.playSfx('uiClick')
    },
    saveMobileLayout(layout: MobileLayoutProfile): void {
      world.mobileLayout = cloneMobileLayoutProfile(layout)
      world.mobileLayoutEditOpen = false
      world.playSfx('uiClick')
      world.showToast('移动端按键布局已保存！', 'success', 1.8)
    },
    selectGuideHero(): void {},
    selectHero(delta: number): void {
      const len = PLAYABLE_HERO_IDS.length
      if (len <= 0) return
      world.selectedHeroIdx = (((world.selectedHeroIdx + delta) % len) + len) % len
      world.playSfx('uiClick')
    },
    selectHeroByIndex(idx: number): void {
      const len = PLAYABLE_HERO_IDS.length
      if (len <= 0) return
      world.selectedHeroIdx = clamp(idx, 0, len - 1)
      world.playSfx('uiClick')
    },
    confirmHeroSelect(): boolean {
      const len = PLAYABLE_HERO_IDS.length
      if (len <= 0) {
        world.heroPanelOpen = false
        return false
      }
      const idx = clamp(world.selectedHeroIdx, 0, len - 1)
      const hid = PLAYABLE_HERO_IDS[idx]
      if (hid !== player.heroId) {
        handleSmashPanelAction(ctx, { type: 'select_hero', heroId: hid })
      } else {
        world.playSfx('uiClick')
      }
      world.heroPanelOpen = false
      return true
    },
    switchHero(heroId?: string): void {
      const nextId = heroId ?? getNextPlayableHeroId(player.heroId)
      if (nextId === player.heroId) return
      syncHeroProfileFromPlayer(world)
      const nextHero = getHeroProto(nextId)
      const prevBottom = player.y + player.h
      player.heroId = nextHero.id
      player.heroName = nextHero.name
      player.w = nextHero.w
      player.h = nextHero.h
      player.y = prevBottom - nextHero.h
      player.vx = 0
      player.vy = 0
      player.actionState = 'idle'
      player.actionTime = 0
      player.comboChainContext = 0
      player.postLightWindow = 0
      player.stamina = STAMINA_CONFIG.MAX_STAMINA
      player.maxStamina = STAMINA_CONFIG.MAX_STAMINA
      player.staminaRegenDelay = 0
      player.dodgeCd = 0
      player.riptideTimer = 0
      player.guardBlockCd = 0
      player.guardHitTimer = 0
      player.suppressCdTimer = 0
      player.heroRuntime = getHeroKit(nextHero.id).hooks.createRuntimeState()
      player.bufferedInput = ''
      player.bufferTimer = 0
      player.firedHitMask = {}
      player.trailSamples.length = 0
      world.selectedHeroIdx = getPlayableHeroIndex(nextHero.id)
      syncPlayerFromHeroProfile(world, nextHero.id)
      recalcPlayerStats(player, true, world)
      mpBroadcastPlayerState(ctx, 'p')
      world.playSfx('uiClick')
      addFloatingText(
        world,
        player.x + player.w * 0.5,
        player.y - 38,
        `切换角色：${nextHero.name}!`,
        'info'
      )
    },
    introAdvance(): void {},
    introSkip(): void {},
    requestSaveNow(): void {},
    requestExitStage(): void {
      world.openDialog({
        id: 'exit_stage_confirm',
        title: '离开游戏',
        message: '确定要退出当前对局并离开关卡吗？',
        tone: 'warn',
        closable: true,
        defaultIdx: 1,
        buttons: [
          {
            label: '确认退出',
            tone: 'danger',
            onConfirm: () => {
              saveTransport?.exitStage?.()
              return true
            }
          },
          {
            label: '继续游戏',
            tone: 'primary',
            onConfirm: () => true
          }
        ]
      })
    },
    castExitVote(): void {},
    nudgeChatNotice(): void {},
    respondPartyGather(): void {},
    showToast(text: string, tone: ToastTone = 'info', duration = 2.2): void {
      world.toast.open = true
      world.toast.text = text
      world.toast.tone = tone
      world.toast.duration = Math.max(0.6, duration)
      world.toast.remaining = world.toast.duration
    },
    openDialog(config: DialogConfig): void {
      world.dialog.open = true
      world.dialog.config = config
      world.dialog.selectedIdx = Math.max(
        0,
        Math.min(config.buttons.length - 1, config.defaultIdx ?? 0)
      )
      world.dialog.remaining = 0.16
      world.playSfx('uiClick')
    },
    closeDialog(triggerCancel = true): void {
      if (!world.dialog.open) return
      const onCancel = world.dialog.config.onCancel
      world.dialog.open = false
      world.dialog.config = EMPTY_DIALOG_CONFIG
      world.dialog.selectedIdx = 0
      world.dialog.remaining = 0
      if (triggerCancel && onCancel !== undefined) {
        onCancel()
      }
      world.playSfx('uiClick')
    },
    selectDialogOption(idxOrDelta: number, isDelta = false): void {
      if (!world.dialog.open) return
      const total = world.dialog.config.buttons.length
      if (total <= 0) return
      if (isDelta) {
        world.dialog.selectedIdx = (world.dialog.selectedIdx + idxOrDelta + total) % total
      } else {
        world.dialog.selectedIdx = Math.max(0, Math.min(total - 1, idxOrDelta))
      }
      world.playSfx('uiClick')
    },
    confirmDialogOption(idx?: number): boolean {
      if (!world.dialog.open) return false
      if (world.dialog.remaining > 0) return false
      const targetIdx = idx ?? world.dialog.selectedIdx
      const btn = world.dialog.config.buttons[targetIdx]
      if (btn === undefined) return false
      const shouldClose = btn.onConfirm() !== false
      if (shouldClose) {
        world.dialog.open = false
        world.dialog.config = EMPTY_DIALOG_CONFIG
        world.dialog.selectedIdx = 0
        world.dialog.remaining = 0
      }
      world.playSfx('uiClick')
      return true
    },
    enterSpectate: () => false,
    cycleSpectateTarget: () => false,
    openDeathDialogFromSpectate(): void {},
    toggleControlMode(): void {
      world.controlMode = world.controlMode === 'kbm' ? 'keyboard' : 'kbm'
      world.rebindingAction = ''
      world.playSfx('uiClick')
      world.showToast(
        world.controlMode === 'kbm'
          ? '已切换为：键鼠操作（J/K 攻防 + E 闪避 + Q 绝招）'
          : '已切换为：右手全键盘（Z/X 攻防 + C 绝招）',
        'info',
        2.0
      )
    },
    toggleChatNotice(): void {
      world.showChatNotice = !world.showChatNotice
      world.playSfx('uiClick')
    },
    toggleAudioMuted(): void {
      world.audioMuted = !world.audioMuted
      audioTransport?.setMuted(world.audioMuted)
      if (!world.audioMuted) {
        world.syncMapBgm()
        world.playSfx('uiClick')
      }
    },
    toggleShowMonsterHp(): void {
      world.showMonsterHp = !world.showMonsterHp
      world.playSfx('uiClick')
    },
    toggleTownCameraMode(): void {
      world.townCameraMode = world.townCameraMode === 'smooth' ? 'room' : 'smooth'
      world.playSfx('uiClick')
    },
    toggleReduceMotion(): void {
      world.reduceMotion = !world.reduceMotion
      if (world.reduceMotion) {
        world.shakeTimer = 0
        world.shakeAmp = 0
      }
      world.playSfx('uiClick')
    },
    startRebind(action: BindableActionId): void {
      if (world.rebindingAction === action) {
        world.rebindingAction = ''
      } else {
        world.rebindingAction = action
        world.rebindStartedAt = world.worldTime
      }
      world.playSfx('uiClick')
    },
    cancelRebind(): void {
      world.rebindingAction = ''
      world.playSfx('uiClick')
    },
    applyRebindKey(keyId: KeyCodeId): void {
      if (world.rebindingAction === '') return
      const targetAction = world.rebindingAction
      const activeMap = world.keybindings[world.controlMode]
      const prevKey = activeMap[targetAction]
      const conflictAction = findBoundAction(activeMap, keyId)
      activeMap[targetAction] = keyId
      if (conflictAction !== undefined && conflictAction !== targetAction) {
        activeMap[conflictAction] = prevKey
        world.showToast(
          `[${getActionLabel(targetAction)}] 已绑定 ${getKeyLabel(keyId)}（与「${getActionLabel(conflictAction)}」互换）`,
          'info',
          2.4
        )
      } else {
        world.showToast(
          `[${getActionLabel(targetAction)}] 已绑定为 ${getKeyLabel(keyId)}`,
          'success',
          2.0
        )
      }
      world.rebindingAction = ''
      world.playSfx('uiClick')
    },
    resetKeybindings(): void {
      world.keybindings[world.controlMode] = createDefaultKeybindingsForMode(world.controlMode)
      world.rebindingAction = ''
      world.playSfx('uiClick')
      world.showToast('当前模式快捷键已恢复默认', 'info', 2.0)
    },
    syncMapBgm(): void {
      if (audioTransport === undefined) return
      audioTransport.syncBgm(
        resolveMapBgmPacked(world.currentMap.id, 1, world.currentMap.bgm),
        world.audioMuted
      )
    },
    playSfx(key: SfxKey): void {
      audioTransport?.playSfx(key, world.worldTime, world.audioMuted)
    },
    step(dt: number, rawInput: InputSnapshot): void {
      const safeDt = Math.min(dt, 0.05)
      world.worldTime += safeDt
      world.prevPlayerX = player.x
      world.prevPlayerY = player.y
      world.prevCamX = world.camX
      world.prevCamY = world.camY

      const input = rawInput

      if (world.modalGuardTimer > 0) {
        world.modalGuardTimer = Math.max(0, world.modalGuardTimer - safeDt)
      }
      if (world.dialog.open && world.dialog.remaining > 0) {
        world.dialog.remaining = Math.max(0, world.dialog.remaining - safeDt)
      }
      if (world.toast.open) {
        world.toast.remaining -= safeDt
        if (world.toast.remaining <= 0) {
          world.toast.open = false
          world.toast.remaining = 0
        }
      }

      let simDt = safeDt
      if (isArenaBattleMapId(world.currentMap.id) && world.smash.rulesOpen) {
        player.invulnTimer = Math.max(player.invulnTimer, 0.25)
        simDt = 0
      } else if (world.hitstopTimer > 0) {
        if (input.dodgePressed || input.ultPressed) {
          world.hitstopTimer = 0
        } else {
          world.hitstopTimer = Math.max(0, world.hitstopTimer - safeDt)
          simDt = 0
        }
      }

      updatePlayer(ctx, simDt, input)
      if (simDt > 0) {
        updateWaves(ctx, simDt)
        updateHeroProjectiles(ctx, simDt)
        updateHeroFields(ctx, simDt)
        updateMonsters(ctx, simDt)
        if (world.pvp.phase === 'training') {
          ctx.pvpAiHooks?.stepAi(ctx, simDt)
          pvpStepVictim(world, simDt)
        }
        stepSmash(ctx, simDt)
      }
      updateRemotePlayers(world, safeDt)
      stepMultiplayer(ctx, safeDt, mpHandlers)

      for (let i = world.slashEffects.length - 1; i >= 0; i--) {
        const fx = world.slashEffects[i]
        fx.life -= safeDt
        if (fx.life <= 0) {
          world.slashEffects.splice(i, 1)
        }
      }

      for (let i = world.floatingTexts.length - 1; i >= 0; i--) {
        const ft = world.floatingTexts[i]
        ft.y += ft.vy * safeDt
        ft.life -= safeDt
        if (ft.life <= 0) {
          world.floatingTexts.splice(i, 1)
        }
      }

      if (world.shakeTimer > 0) {
        world.shakeTimer = Math.max(0, world.shakeTimer - safeDt)
        if (world.shakeTimer <= 0) {
          world.shakeAmp = 0
        }
      }

      updateCamera(world, safeDt)
    },

    debugUnlockAllWeapons(): void {},
    debugAdjustLevel(): void {},
    equipWeaponInstance: () => false,
    toggleWeaponLock: () => false,
    salvageWeaponInstance: () => false,
    claimHeroHonor: () => false,
    equipHeroTitle: () => false,
    openPvpEntry(): void {},
    enterPvpTraining(mode, behavior): void {
      world.pvp.statMode = mode
      if (behavior !== undefined) world.pvp.dummy.behavior = behavior
      setPvpReturnTarget(world.currentMap.id, world.player.x + world.player.w * 0.5, world.player.y + world.player.h)
      loadMap(ctx, PVP_ARENA_MAP_ID, 460, 600)
    },
    pvpPanelAction(action): void {
      handlePvpPanelAction(ctx, action)
    },
    pvpLobbyAction(): void {},
    openMinigameHub(): void {
      openMinigameHub(ctx)
    },
    smashPanelAction(action): void {
      if (action.type === 'enter_smash') {
        openSmashEntry(ctx, () => {
          loadMap(ctx, SMASH_ARENA_MAP_ID, 960, 560)
        })
        return
      }
      if (action.type === 'leave_smash') {
        loadMap(ctx, SMASH_PREP_MAP_ID, 800, 560)
        return
      }
      handleSmashPanelAction(ctx, action)
    },
    onMpRoster(yourPid: number, hostPid: number, pids: number[], names: string[]): void {
      handleMpRoster(ctx, yourPid, hostPid, pids, names)
    },
    onMpPacket(fromPid: number, kind: string, data: string): void {
      handleMpPacket(ctx, mpHandlers, fromPid, kind, data)
    }
  }

  const ctx: WorldContext = {
    world,
    spawnTimers: [],
    allocUid(): number {
      return nextUid++
    },
    requestMapLoad(mapId, spawnX, spawnGroundY, forcedInstanceId): void {
      loadMap(ctx, mapId, spawnX, spawnGroundY, undefined, forcedInstanceId)
    },
    pvpAiHooks: createPvpAiHooks(),
    ...(mpTransport !== undefined ? { mpTransport } : {})
  }

  const mpHandlers: MpPacketHandlers = {
    createMonsterForZone: () => undefined,
    applyRemoteHit(): void {},
    applySyncedDamage(): void {},
    applySyncedKill(): void {},
    applySyncedBossMove(): void {},
    applySyncedBossHazards(): void {},
    switchToMap(mapId, _endlessFloor, _easterBossId, preserveSpectateTargetPid, instanceId): void {
      const mData = MAPS[mapId] ?? MAPS[START_MAP_ID]
      loadMap(
        ctx,
        mData.id,
        mData.defaultSpawn.x,
        mData.defaultSpawn.groundY,
        preserveSpectateTargetPid,
        instanceId
      )
    },
    switchToSmashLobby(inviterPid, instanceId): void {
      prepareSmashLobbyFromGather(ctx, inviterPid)
      loadMap(ctx, SMASH_ARENA_MAP_ID, 960, 560, undefined, instanceId)
    },
    onSmashPacket(fromPid, kind, data): void {
      handleIncomingSmashPacket(ctx, fromPid, kind, data)
    }
  }

  recalcPlayerStats(player, true, world)
  const startMap = MAPS[START_MAP_ID]
  loadMap(ctx, startMap.id, startMap.defaultSpawn.x, startMap.defaultSpawn.groundY)

  return world
}
