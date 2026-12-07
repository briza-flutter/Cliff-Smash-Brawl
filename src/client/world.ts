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
import { SMASH_ARENA_MAP_ID, SMASH_PREP_MAP_ID } from './world/smash/smash_rules'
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
  ExpeditionTab,
  InputSnapshot,
  MapleWorld,
  MpTransport,
  PlayerState,
  PvpState,
  ToastTone,
  WorldContext
} from './world/types'
import { addFloatingText, updateCamera } from './world/utils'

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

const EMPTY_PVP_STATE: PvpState = {
  hubOpen: false,
  modeSelectOpen: false,
  statMode: 'balanced',
  matchType: 'ffa',
  phase: 'none',
  lobbyTab: 'lobby',
  rulesOpen: false,
  returnMapId: START_MAP_ID,
  returnX: 800,
  returnGroundY: 560,
  countdownTimer: 0,
  matchTimer: 0,
  maxRounds: 1,
  currentRound: 1,
  redWins: 0,
  blueWins: 0,
  roundWinnerSlot: '',
  roundEndTimer: 0,
  winnerSlot: '',
  returnLobbyTimer: 0,
  lobbyMembers: [],
  fighters: [],
  inviterPid: 0,
  hostSyncAccum: 0,
  trainingAiBehavior: 'sparring',
  ai: {
    active: false,
    heroId: 'tartaglia',
    name: 'AI',
    hp: 100,
    maxHp: 100,
    sp: 0,
    maxSp: 100,
    x: 0,
    y: 0,
    w: 44,
    h: 68,
    vx: 0,
    vy: 0,
    facing: -1,
    grounded: true,
    actionState: 'idle',
    actionTime: 0,
    hurtBlinkTimer: 0,
    knockbackTimer: 0,
    invulnTimer: 0,
    guardBlockCd: 0,
    guardHitTimer: 0,
    heroRuntime: getHeroKit('tartaglia').hooks.createRuntimeState(),
    trailSamples: [],
    thinkTimer: 0,
    atkCdTimer: 0,
    guardHoldTimer: 0,
    chantHoldTimer: 0,
    chantTargetStage: 0,
    strafeDir: 0,
    strafeTimer: 0,
    jumpCdTimer: 0,
    evadeCdTimer: 0,
    pendingCombo: [],
    juggleActive: false,
    juggleHits: 0,
    guardStamina: 100,
    guardRegenDelay: 0,
    guardBrokenTimer: 0,
    dodgeChainCount: 0,
    dodgeChainResetTimer: 0
  },
  victim: {
    juggleActive: false,
    juggleHits: 0,
    guardStamina: 100,
    guardRegenDelay: 0,
    guardBrokenTimer: 0,
    dodgeChainCount: 0,
    dodgeChainResetTimer: 0
  },
  escapeCdTimer: 0,
  dodgeCooldownTimer: 0,
  castSeq: 0,
  lastDamageByPid: {}
} as unknown as PvpState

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
    atkSpeed: CONFIG.UPGRADE.WEAPON.ATK_SPEED_BASE,
    moveSpeed: initialHero.moveSpeed,
    attackW: initialHero.attackW,
    maxTargets: initialHero.maxTargets,

    coins: 0,
    stones: 0,
    protectStones: { 10: 0, 11: 0, 12: 0, 13: 0, 14: 0, 15: 0 },
    upgradeScrolls: { 10: 0, 11: 0, 12: 0, 13: 0, 14: 0, 15: 0 },
    equippedWeaponId: initialStarterWeapon.id,
    equippedWeaponUid: 0,
    weaponLvs: { [initialStarterWeapon.id]: 0 },
    weaponLv: 0,
    weaponPrefixId: 0,
    weaponSuffixId: 0,
    armorLv: 0,
    armorPrefixId: 0,
    armorSuffixId: 0
  }

  const world: MapleWorld = {
    pvp: EMPTY_PVP_STATE,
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
    loots: [],
    lootRevealBursts: [],
    pickupLogs: [],
    nextPickupLogId: 1,
    waves: [],
    heroProjectiles: [],
    heroFields: [],
    arcaneOrbs: [],
    evieSpells: [],
    slashEffects: [],
    bossTelegraphs: [],
    bossSlashes: [],
    bossProjectiles: [],
    poisonDeathAnims: [],
    floatingTexts: [],
    worldTime: 0,
    hitstopTimer: 0,
    shakeTimer: 0,
    shakeAmp: 0,
    upgradePanelOpen: false,
    enchantPanelOpen: false,
    expeditionPanelOpen: false,
    charPanelOpen: false,
    blessingPanelOpen: false,
    heroPanelOpen: false,
    guidePanelOpen: false,
    settingsPanelOpen: false,
    mobileLayoutEditOpen: false,
    sharedCoins: 0,
    enchantScrolls: {},
    heroProfiles: createInitialHeroProfiles(),
    selectedHeroIdx: getPlayableHeroIndex(initialHero.id),
    selectedUpgradeIdx: 0,
    useProtectStone: false,
    useUpgradeScroll: false,
    guideHeroIdx: 0,
    expeditionTab: 'story',
    inputDevice: 'kbm',
    selectedEnchantTargetUid: 0,
    selectedEnchantScrollId: 0,
    upgradeCast: {
      active: false,
      target: 'weapon',
      elapsed: 0,
      duration: 1,
      useProtect: false,
      useScroll: false
    },
    upgradeResult: {
      kind: 'none',
      target: 'weapon',
      fromLv: 0,
      toLv: 0,
      label: '',
      elapsed: 0,
      duration: 1
    },
    enchantCast: { active: false, targetUid: 0, scrollId: 0, elapsed: 0, duration: 1 },
    enchantResult: { kind: 'none', label: '', elapsed: 0, duration: 1 },
    selectedExpeditionIdx: 0,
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
    enchantPity: {},
    rebindingAction: '',
    rebindStartedAt: -10,
    modalGuardTimer: 0,
    saveFeatureEnabled: false,
    victoryPortalActive: false,
    storyProgress: { clearedChapters: {} },
    arena: { phase: 'none' },
    bossFight: {
      active: false,
      bossName: '',
      elapsedSec: 0,
      localDamage: 0,
      localMaxHit: 0,
      localPerfectDodges: 0,
      localHitsTaken: 0,
      localDeaths: 0,
      lastDodgeCountTime: -10,
      peerStats: {},
      reportPendingTimer: 0,
      clearedBossName: '',
      reportShown: false
    },
    activePacts: [],
    pactTimerSec: 0,
    pactEnraged: false,
    endlessFloor: 1,
    endlessRun: {
      runSeed: 0,
      roomKind: 'normal',
      activeMutators: [],
      branchOptions: [],
      blessings: {},
      thunderBursts: [],
      homingMissiles: [],
      fieldFx: [],
      emberZones: [],
      bloodOrbs: [],
      stormStrikes: [],
      revivesLeft: 0,
      easterEggBossId: '',
      shrineResolved: true,
      timeCollapseExpired: false
    } as unknown as MapleWorld['endlessRun'],
    blessingDraft: {
      open: false,
      reason: 'checkpoint',
      options: [],
      selectedIdx: 0,
      pendingDraws: 0,
      totalDraws: 0,
      completedDraws: 0,
      openElapsed: 0,
      openDelay: 0
    },
    playerDead: false,
    spectating: false,
    spectateTargetPid: 0,
    spectateLostTimer: 0,
    intro: { active: false, phase: 'done' },
    toast: { open: false, text: '', tone: 'info', remaining: 0, duration: 2.2 },
    dialog: { open: false, config: EMPTY_DIALOG_CONFIG, selectedIdx: 0, remaining: 0 },

    toggleCharPanel(): void {},
    equipWeapon: () => false,
    toggleBlessingPanel(): void {},
    closeBlessingPanel(): void {},
    selectBlessingInspect(): void {},
    openHeroPanel(): void {},
    closeHeroPanel(): void {},
    openGuidePanel(): void {},
    closeGuidePanel(): void {},
    openSettingsPanel(): void {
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
    selectHero(): void {},
    selectHeroByIndex(): void {},
    confirmHeroSelect: () => false,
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
    requestAbandonChallenge(): void {},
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
      if (world.currentMap.id === SMASH_ARENA_MAP_ID && world.smash.rulesOpen) {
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

    getWeaponUpgradeCost: () => ({ coins: 0, stones: 0 }),
    getArmorUpgradeCost: () => ({ coins: 0, stones: 0 }),
    tryUpgradeWeapon: () => false,
    tryUpgradeArmor: () => false,
    openForgeMysteryBox: () => false,
    toggleProtectStone(): void {},
    toggleUpgradeScroll(): void {},
    cancelUpgradeCast(): void {},
    debugAdjustUpgrade(): void {},
    debugGrantTestMats(): void {},
    debugAdjustProtectStones(): void {},
    debugUnlockAllWeapons(): void {},
    debugAdjustLevel(): void {},
    selectUpgrade(): void {},
    confirmUpgrade: () => false,
    closeUpgradePanel(): void {},
    openEnchantPanel(): void {},
    closeEnchantPanel(): void {},
    selectEnchantTarget(): void {},
    selectEnchantScroll(): void {},
    tryApplyEnchant: () => false,
    cancelEnchantCast(): void {},
    salvageEnchantScroll: () => false,
    debugGrantTestEnchants(): void {},
    equipWeaponInstance: () => false,
    toggleWeaponLock: () => false,
    salvageWeaponInstance: () => false,
    closeExpeditionPanel(): void {},
    selectExpeditionTab(_tab: ExpeditionTab): void {},
    selectExpedition(): void {},
    selectExpeditionByIndex(): void {},
    departExpedition: () => false,
    selectBlessingOption(): void {},
    confirmBlessingOption: () => false,
    skipBlessingDraft: () => false,
    autoFillBlessingDraft: () => false,
    claimHeroHonor: () => false,
    equipHeroTitle: () => false,
    openPvpEntry(): void {},
    enterPvpTraining(): void {},
    pvpPanelAction(): void {},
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
