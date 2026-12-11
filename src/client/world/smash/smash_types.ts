/**
 * 竞技场多模式（悬崖击飞大乱斗 & 矿脉抢点）- 独立类型定义
 */

import type { HeroId } from '../../characters/index'
import type { ArenaLobbyMemberBase } from '../arena_lobby_shared'
import type { PlayerState, PvpMatchType } from '../types'

export type ArenaMode = 'smash' | 'koth'

export type SmashPhase =
  'none' | 'lobby' | 'map_roll' | 'hero_pick' | 'countdown' | 'fighting' | 'match_end'

export type SmashDifficulty = 'entry' | 'master'

export type SmashOrbKind = 'bomb' | 'lance' | 'gale' | 'nectar' | 'crystal'

export type SmashElementAura = '' | 'hydro' | 'pyro'

export type SmashWeatherEventKind = '' | 'wind_left' | 'wind_right' | 'island_drop'

export type SmashLobbyTab = 'config' | 'rules'

export type SmashTeam = 'red' | 'blue' | 'ffa'

export type KothZoneOwner = 'idle' | 'red' | 'blue' | 'contested'

export type MatchPaceStage = 0 | 1 | 2

export type SmashLobbyMember = ArenaLobbyMemberBase

export type SmashPanelAction =
  | { readonly type: 'close_hub' }
  | { readonly type: 'enter_smash' }
  | { readonly type: 'roll_random_map' }
  | { readonly type: 'skip_map_roll' }
  | { readonly type: 'next_match' }
  | { readonly type: 'exit_game' }
  | { readonly type: 'set_ai_count'; readonly count: 1 | 2 | 3 }
  | { readonly type: 'set_total_slots'; readonly total: 2 | 3 | 4 }
  | { readonly type: 'set_stocks'; readonly stocks: 3 | 5 }
  | { readonly type: 'set_difficulty'; readonly difficulty: SmashDifficulty }
  | { readonly type: 'set_lobby_tab'; readonly tab: SmashLobbyTab }
  | { readonly type: 'toggle_match_type' }
  | { readonly type: 'join_red' }
  | { readonly type: 'join_blue' }
  | { readonly type: 'toggle_ready' }
  | { readonly type: 'switch_hero' }
  | { readonly type: 'select_hero'; readonly heroId: HeroId }
  | { readonly type: 'select_map'; readonly mapId: string }
  | { readonly type: 'start_match' }
  | { readonly type: 'restart_match' }
  | { readonly type: 'open_lobby' }
  | { readonly type: 'toggle_rules'; readonly open: boolean }
  | { readonly type: 'leave_smash' }

export interface SmashFighterState {
  readonly slot: number
  readonly isPlayer: boolean
  pid?: number
  isRemote: boolean
  team: SmashTeam
  heroId: HeroId
  name: string
  stocks: number
  maxStocks: number
  knockPct: number
  maxKnockPct: number
  kos: number
  kills: number
  deaths: number
  capPoints: number
  alive: boolean
  respawnTimer: number
  respawnInvulnTimer: number
  galeBuffTimer: number
  heldOrb: SmashOrbKind | ''
  nectarBuffTimer: number
  lastAttackerSlot: number
  lastHitTime: number
  lastCombatTime: number
  outOfCombatHealAccum: number
  guardStamina: number
  guardRegenDelay: number
  guardBrokenTimer: number
  guardPerfectLatch: boolean
  dodgeChainCount: number
  dodgeChainResetTimer: number
  riptideTimer: number
  elemAura: SmashElementAura
  elemAuraTimer: number
  crystalShield: number
  crystalShieldTimer: number
  allyGuardTimer: number
  suctionHoldTimer: number
  suctionOwnerSlot: number
  justDodgeCounterTimer: number
  justDodgeTriggered: boolean
  clashCdTimer: number
  kothEjectCdTimer: number
  wasInKothZone: boolean
  comboHitsTaken: number
  comboResetTimer: number
  comboProtectTimer: number
  multiAttackerTimer: number
  airRecoverCdTimer: number
  eliminatedOrder: number
  actor?: PlayerState
  proxyUid?: number
  thinkTimer: number
  atkCdTimer: number
  skillHoldTimer: number
  strafeDir: -1 | 0 | 1
  strafeTimer: number
  jumpCdTimer: number
  dropPlatTimer: number
  evadeCdTimer: number
  targetSlot: number
  pendingCombo: string[]
}

export interface SmashOrbState {
  readonly id: number
  readonly kind: SmashOrbKind
  readonly x: number
  readonly y: number
  readonly radius: number
  ttl: number
  bobPhase: number
}

export interface SmashSpringPadState {
  readonly x: number
  readonly y: number
  readonly w: number
  cdTimer: number
  flashTimer: number
}

export interface KothMatchState {
  redScore: number
  blueScore: number
  activeZoneIdx: 0 | 1 | 2
  nextZoneIdx: 0 | 1 | 2
  zoneTimer: number
  zoneState: KothZoneOwner
  overtime: boolean
  overtimeTimer: number
  pillarActive: boolean
  pillarZoneIdx: 0 | 1 | 2
  pillarX: number
  pillarY: number
  pillarProgress: number
  pillarCapTeam: '' | 'red' | 'blue'
  pillarSpawnTimer: number
  redBoostTimer: number
  blueBoostTimer: number
  contestLeader: '' | 'red' | 'blue'
  cannonActive: boolean
  cannonTeam: '' | 'red' | 'blue'
  cannonTargetZoneIdx: 0 | 1 | 2
  cannonTimer: number
  cannonBlastFxTimer: number
  pillarHitFlashTimer: number
}

export interface SmashState {
  hubOpen: boolean
  onlineMode: boolean
  inviterPid: number
  arenaMode: ArenaMode
  selectedMapId: string
  lastArenaMapId: string
  phase: SmashPhase
  flowTimer: number
  lobbyTab: SmashLobbyTab
  rulesOpen: boolean
  aiCount: 0 | 1 | 2 | 3
  totalSlots: 2 | 3 | 4
  maxStocks: 3 | 5
  difficulty: SmashDifficulty
  matchType: PvpMatchType
  lobbyMembers: SmashLobbyMember[]
  returnMapId: string
  returnX: number
  returnGroundY: number
  countdownTimer: number
  matchTimer: number
  orbSpawnTimer: number
  nextOrbId: number
  nextElimOrder: number
  fighters: SmashFighterState[]
  orbs: SmashOrbState[]
  springs: SmashSpringPadState[]
  koth: KothMatchState
  eventKind: SmashWeatherEventKind
  eventTimer: number
  eventWarnTimer: number
  eventCdTimer: number
  leadSlot: number
  winnerSlot: number
  winnerTeam: 'red' | 'blue' | ''
  koBannerText: string
  koBannerTimer: number
  paceStage: MatchPaceStage
  phaseBannerTitle: string
  phaseBannerSub: string
  phaseBannerTone: 'info' | 'warn' | 'danger'
  phaseBannerTimer: number
  returnLobbyTimer: number
  syncAccum: number
  prepCountdownTimer: number
  prepSparring: boolean
}
