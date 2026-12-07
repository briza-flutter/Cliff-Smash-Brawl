/**
 * 悬崖击飞大乱斗（Cliff Smash Brawl）- 独立类型定义
 * 与既有 PVP 模块完全解耦，仅通过极简胶水钩子接入世界与渲染。
 */

import type { HeroId } from '../../characters/index'
import type { ArenaLobbyMemberBase } from '../arena_lobby_shared'
import type { PlayerState, PvpMatchType } from '../types'

export type SmashPhase = 'none' | 'lobby' | 'countdown' | 'fighting' | 'match_end'

export type SmashDifficulty = 'entry' | 'master'

export type SmashOrbKind = 'gale' | 'bomb' | 'nectar'

export type SmashLobbyTab = 'config' | 'rules'

export type SmashTeam = 'red' | 'blue' | 'ffa'

export type SmashLobbyMember = ArenaLobbyMemberBase

export type SmashPanelAction =
  | { readonly type: 'close_hub' }
  | { readonly type: 'enter_smash' }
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
  deaths: number
  alive: boolean
  respawnTimer: number
  respawnInvulnTimer: number
  galeBuffTimer: number
  lastAttackerSlot: number
  lastHitTime: number
  guardStamina: number
  guardRegenDelay: number
  guardBrokenTimer: number
  guardPerfectLatch: boolean
  dodgeChainCount: number
  dodgeChainResetTimer: number
  riptideTimer: number
  eliminatedOrder: number
  /** AI 参战者独立运行体（slot >= 1 有值） */
  actor?: PlayerState
  /** 挂在 world.monsters 中的受击代理 UID（slot >= 1 有值） */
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

export interface SmashState {
  hubOpen: boolean
  onlineMode: boolean
  inviterPid: number
  phase: SmashPhase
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
  winnerSlot: number
  winnerTeam: 'red' | 'blue' | ''
  koBannerText: string
  koBannerTimer: number
  returnLobbyTimer: number
  syncAccum: number
  /** 准备图 30s 倒计时（多人联机时由房主同步，归零自动开战） */
  prepCountdownTimer: number
  /** 是否处于准备图热身对打中 */
  prepSparring: boolean
}
