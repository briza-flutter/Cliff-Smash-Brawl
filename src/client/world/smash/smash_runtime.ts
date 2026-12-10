/**
 * 悬崖击飞大乱斗（Cliff Smash Brawl）- 运行时状态机与物理结算
 *
 * 职责：
 * - 管理奇趣游艺大厅入口状态、乱斗配置大厅、倒计时、混战对局与结算战报
 * - 管理 1~3 名独立 AI 参战者及其 world.monsters 受击代理（smashTarget）
 * - 结算击飞值（knockPct）、四向深渊 KO、风场弹簧垫与乱斗道具球
 */

import {
  getDefaultWeaponForHero,
  getHeroKit,
  getHeroProto,
  getMoveDef,
  isHeroId,
  PLAYABLE_HERO_IDS,
  SP_CONFIG,
  STAMINA_CONFIG,
  type HeroId,
  type HitWindowDef,
  type MonsterProto,
  type SpritePart
} from '../../characters/index'
import { CONFIG } from '../../config'
import { isCombatBusy } from '../action_rules'
import {
  collectSameInstanceActivePids,
  ensureValidTeamDistribution,
  getArenaLobbyStartBlockReason,
  getArenaPeerDisplayName,
  isArenaTeamOpponents,
  MAX_ARENA_TEAM_MEMBERS,
  normalizeArenaTeamSlot,
  reassignMembersForMatchType,
  syncArenaLobbyRoster
} from '../arena_lobby_shared'
import {
  checkFighterWaveOverlap,
  createFighterProxyMonster,
  enterFighterHurtState,
  isFighterCounterHitWindow,
  isFighterEscapeOrSuperState,
  isMeleeClashMove
} from '../fighter_shared'
import {
  findRosterMember,
  getMapHostPid,
  isMultiplayerActive,
  isSameInstancePeer,
  markPacketSeqSeen,
  mpBroadcastPlayerState,
  mpSendPvpPacket,
  mpSendSmashDmgPacket,
  splitParts,
  toNum
} from '../mp_core'
import { startPartyGather } from '../mp_party'
import { allocInstanceId } from '../multiplayer'
import {
  applyRemoteOptimisticPvpHit,
  applyRemotePvpHitImpulse,
  rollbackRemoteOptimisticPvpHit
} from '../mp_remotes'
import { computeHeroStats, recalcPlayerStats } from '../progression'
import {
  computePvpDamage,
  computePvpHitstun,
  computePvpKnockSpeed,
  computePvpLaunchVy,
  PVP_ARENA_MAP_ID,
  PVP_TEMPLATE
} from '../pvp_rules'
import type {
  DebugHitboxRect,
  HeroProjectileEntity,
  MapleWorld,
  MonsterEntity,
  PlayerState,
  PvpMatchType,
  RemotePlayerState,
  WaveEntity,
  WorldContext
} from '../types'
import { aabbOverlap, addFloatingText, clamp, truncateDisplayName } from '../utils'
import {
  getKothSpawnPos,
  resolveKothHitOnActor,
  respawnKothFighter,
  stepKothZonesAndScore
} from './koth_logic'
import {
  createInitialKothState,
  KOTH_MATCH,
  KOTH_ORB_SPAWN_POINTS,
  KOTH_SPRINGS,
  KOTH_ZONES
} from './koth_rules'
import { stepSmashAiFighter } from './smash_ai'
import {
  applyHeavyShieldBreakIfNoelle,
  applySmashComboProtectEscape,
  evaluateMultiAttackerReduction,
  evaluateSmashComboProtection,
  hitKothPillarIfOverlap,
  isHeavyBreakerMove,
  resolveSmashElementalReaction,
  tryGrantDodgeHeavyOnInvulnHit,
  tryJustDodgeOnHit
} from './smash_interactions'
import {
  ARENA_HERO_PICK_SEC,
  ARENA_MAP_ROLL_SEC,
  computeSmashHitSpGain,
  computeSmashKnockDelta,
  computeSmashLaunchVelocity,
  getMatchPaceStage,
  getSmashOrbLabel,
  getSmashOrbShortVerb,
  isArenaBattleMapId,
  KOTH_ARENA_MAP_ID,
  SMASH_ARENA_MAP_ID,
  SMASH_BLAST,
  SMASH_MAIN_ISLAND,
  SMASH_MATCH,
  SMASH_PREP_COUNTDOWN_SEC,
  SMASH_PREP_MAP_ID
} from './smash_rules'
import type {
  ArenaMode,
  SmashDifficulty,
  SmashFighterState,
  SmashLobbyMember,
  SmashOrbKind,
  SmashPanelAction,
  SmashPhase,
  SmashSpringPadState,
  SmashState,
  SmashTeam
} from './smash_types'

const DUMMY_PROXY_PARTS: readonly SpritePart[] = [
  { dx: 0, dy: 0, w: 44, h: 68, color: [120, 200, 255, 160], role: 'body' }
]

const SMASH_STATE_SYNC_PERIOD_SEC = 0.33
const SMASH_CFG_SYNC_PERIOD_SEC = 0.8

const SMASH_SPAWN_POSITIONS: readonly {
  readonly x: number
  readonly y: number
  readonly facing: 1 | -1
}[] = [
  { x: 1020, y: 630, facing: 1 },
  { x: 1540, y: 630, facing: -1 },
  { x: 1000, y: 465, facing: 1 },
  { x: 1560, y: 465, facing: -1 }
]

const ORB_SPAWN_POINTS: readonly { readonly x: number; readonly y: number }[] = [
  { x: 1280, y: 210 },
  { x: 1280, y: 595 },
  { x: 1000, y: 432 },
  { x: 1560, y: 432 },
  { x: 560, y: 515 },
  { x: 2000, y: 515 }
]

let claimedOrbIds: Record<number, boolean> = {}

function createDefaultSprings(arenaMode: ArenaMode = 'smash'): SmashSpringPadState[] {
  if (arenaMode === 'koth') {
    return KOTH_SPRINGS.map((sp) => ({
      x: sp.x,
      y: sp.y,
      w: sp.w,
      cdTimer: 0,
      flashTimer: 0
    }))
  }
  return [
    { x: 890, y: SMASH_MAIN_ISLAND.Y, w: 68, cdTimer: 0, flashTimer: 0 },
    { x: 1670, y: SMASH_MAIN_ISLAND.Y, w: 68, cdTimer: 0, flashTimer: 0 },
    { x: 560, y: 550, w: 64, cdTimer: 0, flashTimer: 0 },
    { x: 2000, y: 550, w: 64, cdTimer: 0, flashTimer: 0 }
  ]
}

export function createInitialSmashState(): SmashState {
  return {
    hubOpen: false,
    onlineMode: false,
    inviterPid: 0,
    arenaMode: 'smash',
    selectedMapId: SMASH_ARENA_MAP_ID,
    lastArenaMapId: '',
    phase: 'none',
    flowTimer: 0,
    lobbyTab: 'config',
    rulesOpen: false,
    aiCount: 3,
    totalSlots: 4,
    maxStocks: SMASH_MATCH.DEFAULT_STOCKS,
    difficulty: 'entry',
    matchType: 'team',
    lobbyMembers: [],
    returnMapId: 'town',
    returnX: 1695,
    returnGroundY: 600,
    countdownTimer: 0,
    matchTimer: SMASH_MATCH.DURATION_SEC,
    orbSpawnTimer: SMASH_MATCH.ORB_INITIAL_DELAY_SEC,
    nextOrbId: 1,
    nextElimOrder: 1,
    fighters: [],
    orbs: [],
    springs: createDefaultSprings('smash'),
    koth: createInitialKothState(),
    eventKind: '',
    eventTimer: 0,
    eventWarnTimer: 0,
    eventCdTimer: 18,
    leadSlot: -1,
    winnerSlot: -1,
    winnerTeam: '',
    koBannerText: '',
    koBannerTimer: 0,
    paceStage: 0,
    phaseBannerTitle: '',
    phaseBannerSub: '',
    phaseBannerTone: 'info',
    phaseBannerTimer: 0,
    returnLobbyTimer: 0,
    syncAccum: 0,
    prepCountdownTimer: 0,
    prepSparring: false
  }
}

export function getSmashHumanPids(world: MapleWorld): number[] {
  if (!world.smash.onlineMode || !isMultiplayerActive(world)) {
    return world.mp.localPid > 0 ? [world.mp.localPid] : [0]
  }
  return collectSameInstanceActivePids(world, 4)
}

function findSmashLobbyMember(smash: SmashState, pid: number): SmashLobbyMember | undefined {
  for (let i = 0; i < smash.lobbyMembers.length; i++) {
    if (smash.lobbyMembers[i].pid === pid) return smash.lobbyMembers[i]
  }
  return undefined
}

function getLocalSmashLobbyMember(world: MapleWorld): SmashLobbyMember | undefined {
  return findSmashLobbyMember(world.smash, world.mp.localPid)
}

export function getSmashStartBlockReason(world: MapleWorld): string {
  return getArenaLobbyStartBlockReason(world.smash.lobbyMembers, world.smash.matchType, true)
}

function syncSmashLobbyMembers(world: MapleWorld): boolean {
  if (!world.smash.onlineMode || !isMultiplayerActive(world)) return false
  if (!isArenaBattleMapId(world.currentMap.id) && world.currentMap.id !== SMASH_PREP_MAP_ID) {
    return false
  }
  return syncArenaLobbyRoster(
    world,
    world.smash.lobbyMembers,
    world.smash.matchType,
    (pid, name, heroId, slot) => ({
      pid,
      name,
      heroId,
      slot: slot === 'spec' ? (world.smash.matchType === 'team' ? 'red' : 'ffa') : slot,
      ready: false
    }),
    4
  )
}

function syncSmashPrepFighters(ctx: WorldContext): void {
  const { world } = ctx
  const smash = world.smash
  syncSmashLobbyMembers(world)
  const humanPids = getSmashHumanPids(world)
  const nextFighters: SmashFighterState[] = []
  for (let i = 0; i < humanPids.length; i++) {
    const pid = humanPids[i]
    const isLocal = pid === world.mp.localPid
    const r = isLocal ? undefined : findRemoteByPid(world, pid)
    const member = findSmashLobbyMember(smash, pid)
    const rawHid = isLocal ? world.player.heroId : (r?.heroId ?? member?.heroId)
    const hid: HeroId = isHeroId(rawHid) ? rawHid : 'tartaglia'
    const label = getArenaPeerDisplayName(world, pid)
    const team: SmashTeam =
      smash.matchType === 'team' ? (member?.slot === 'blue' ? 'blue' : 'red') : 'ffa'
    const existing = findFighterByPid(smash, pid)
    if (existing !== undefined && existing.isPlayer === isLocal) {
      existing.heroId = hid
      existing.name = label
      existing.team = team
      existing.alive = true
      existing.stocks = 99
      nextFighters.push(existing)
    } else {
      nextFighters.push(
        createSmashFighterEntry(
          i,
          isLocal,
          hid,
          label,
          99,
          undefined,
          undefined,
          pid,
          !isLocal,
          team
        )
      )
    }
  }
  smash.fighters = nextFighters
  syncSmashProxies(ctx)
}

function sendLocalSmashSlot(ctx: WorldContext): void {
  const { world } = ctx
  if (!world.smash.onlineMode || !isMultiplayerActive(world)) return
  if (!isArenaBattleMapId(world.currentMap.id) && world.currentMap.id !== SMASH_PREP_MAP_ID) {
    return
  }
  const m = getLocalSmashLobbyMember(world)
  const slot = normalizeArenaTeamSlot(m?.slot, world.smash.matchType, false)
  const readyFlag = m?.ready === true ? 1 : 0
  mpSendPvpPacket(ctx, 0, 'sm_slot', `${slot},${readyFlag},${world.player.heroId}`, true)
}

export function isSmashFriendly(
  smash: SmashState,
  a: SmashFighterState,
  b: SmashFighterState
): boolean {
  return !isArenaTeamOpponents(smash.matchType, a.team, b.team)
}

function getSmashSpawnByRole(
  arenaMode: ArenaMode,
  matchType: PvpMatchType,
  totalSlots: number,
  slot: number,
  team: SmashTeam,
  teamOrderIdx: number
): { readonly x: number; readonly y: number; readonly facing: 1 | -1 } {
  if (arenaMode === 'koth') {
    return getKothSpawnPos(team, teamOrderIdx)
  }
  if (matchType === 'team') {
    if (team === 'red') {
      const sp = teamOrderIdx % 2 === 0 ? SMASH_SPAWN_POSITIONS[0] : SMASH_SPAWN_POSITIONS[2]
      return { x: totalSlots === 2 && teamOrderIdx === 0 ? 1020 : sp.x, y: sp.y, facing: 1 }
    }
    if (team === 'blue') {
      const sp = teamOrderIdx % 2 === 0 ? SMASH_SPAWN_POSITIONS[1] : SMASH_SPAWN_POSITIONS[3]
      return { x: totalSlots === 2 && teamOrderIdx === 0 ? 1540 : sp.x, y: sp.y, facing: -1 }
    }
  }
  const sp = SMASH_SPAWN_POSITIONS[slot % SMASH_SPAWN_POSITIONS.length]
  return { x: totalSlots === 2 && slot === 0 ? 1020 : sp.x, y: sp.y, facing: sp.facing }
}

export function getEffectiveSmashControllerPid(world: MapleWorld): number {
  if (!world.smash.onlineMode || !isMultiplayerActive(world)) {
    return world.mp.localPid
  }
  const inv = world.smash.inviterPid
  if (inv > 0) {
    if (inv === world.mp.localPid) return inv
    const remotes = world.mp.remotes
    for (let i = 0; i < remotes.length; i++) {
      const r = remotes[i]
      if (r.pid === inv && isSameInstancePeer(world, r)) {
        return inv
      }
    }
  }
  if (world.currentMap.id === SMASH_PREP_MAP_ID && world.mp.hostPid > 0) {
    if (world.mp.hostPid === world.mp.localPid) return world.mp.hostPid
    const remotes = world.mp.remotes
    for (let i = 0; i < remotes.length; i++) {
      const r = remotes[i]
      if (r.pid === world.mp.hostPid && (r.mapId === '' || r.mapId === SMASH_PREP_MAP_ID)) {
        return world.mp.hostPid
      }
    }
  }
  return getMapHostPid(world)
}

export function isSmashController(world: MapleWorld): boolean {
  if (!world.smash.onlineMode || !isMultiplayerActive(world)) return true
  return getEffectiveSmashControllerPid(world) === world.mp.localPid
}

export function getSmashControllerName(world: MapleWorld): string {
  const pid = getEffectiveSmashControllerPid(world)
  if (pid <= 0) return '发起人'
  const raw = findRosterMember(world.mp, pid)?.name ?? `P${pid}`
  return truncateDisplayName(raw, 12)
}

function findRemoteByPid(world: MapleWorld, pid: number): RemotePlayerState | undefined {
  const remotes = world.mp.remotes
  for (let i = 0; i < remotes.length; i++) {
    if (remotes[i].pid === pid && isSameInstancePeer(world, remotes[i])) {
      return remotes[i]
    }
  }
  return undefined
}

function findFighterByPid(smash: SmashState, pid: number): SmashFighterState | undefined {
  for (let i = 0; i < smash.fighters.length; i++) {
    if (smash.fighters[i].pid === pid) return smash.fighters[i]
  }
  return undefined
}

function getLocalSmashFighter(smash: SmashState): SmashFighterState | undefined {
  for (let i = 0; i < smash.fighters.length; i++) {
    if (smash.fighters[i].isPlayer) return smash.fighters[i]
  }
  return undefined
}

/** 打开「悬崖击飞大乱斗」入口（多人房间中允许选择邀请队友或单人练手，与决斗场一致） */
export function openSmashEntry(ctx: WorldContext, enterSoloArena: () => void): void {
  const { world } = ctx
  if (world.currentMap.id !== SMASH_ARENA_MAP_ID) {
    world.smash.returnMapId = world.currentMap.id
    world.smash.returnX = world.player.x + world.player.w * 0.5
    world.smash.returnGroundY = world.player.y + world.player.h
  }
  world.smash.hubOpen = false
  if (!isMultiplayerActive(world)) {
    world.smash.onlineMode = false
    world.smash.inviterPid = 0
    enterSoloArena()
    return
  }

  world.openDialog({
    id: 'smash_entry',
    title: `悬崖击飞大乱斗（当前房间 ${world.mp.roster.length} 人）`,
    message:
      '选择要进入的对战方式：\n' +
      '• 邀请队友混战：向全队发送集结邀请，2~4 名真人纯手搓混战（联机不带 AI）\n' +
      '• 单人练手 / AI：仅自己进入裂空浮岛，与 1~3 名 AI 切磋',
    tone: 'info',
    closable: true,
    defaultIdx: 0,
    buttons: [
      {
        label: '★ 邀请队友混战',
        tone: 'gold',
        onConfirm: () => {
          startPartyGather(
            ctx,
            `${SMASH_ARENA_MAP_ID}@${world.mp.localPid}`,
            '悬崖击飞大乱斗',
            false
          )
          return true
        }
      },
      {
        label: '◈ 单人练手 / AI',
        tone: 'secondary',
        onConfirm: () => {
          world.smash.onlineMode = false
          world.smash.inviterPid = 0
          enterSoloArena()
          return true
        }
      },
      {
        label: '取消',
        tone: 'secondary',
        onConfirm: () => true
      }
    ]
  })
}

/** 集结进入悬崖乱斗前写入联机模式与发起人 PID */
export function prepareSmashLobbyFromGather(ctx: WorldContext, inviterPid: number): void {
  const { world } = ctx
  if (world.currentMap.id !== SMASH_ARENA_MAP_ID) {
    world.smash.returnMapId = world.currentMap.id
    world.smash.returnX = world.player.x + world.player.w * 0.5
    world.smash.returnGroundY = world.player.y + world.player.h
  }
  world.smash.hubOpen = false
  world.smash.onlineMode = true
  world.smash.inviterPid = inviterPid > 0 ? inviterPid : world.mp.localPid
}

/** 打开城镇「奇趣游艺大厅」弹窗，并互斥关闭其他面板 */
export function openMinigameHub(ctx: WorldContext): void {
  const { world } = ctx
  world.charPanelOpen = false
  world.heroPanelOpen = false
  world.guidePanelOpen = false
  world.settingsPanelOpen = false
  world.smash.hubOpen = true
  world.modalGuardTimer = 0.22
  world.playSfx('uiClick')
}

function applyBalancedTemplateToActor(actor: PlayerState, heroId: HeroId): void {
  const stats = computeHeroStats(
    heroId,
    PVP_TEMPLATE.LEVEL,
    PVP_TEMPLATE.WEAPON_LV,
    PVP_TEMPLATE.ARMOR_LV
  )
  const heroBonuses = getHeroKit(heroId).hooks.getStatBonuses?.(actor)
  actor.level = PVP_TEMPLATE.LEVEL
  actor.combatLevel = PVP_TEMPLATE.LEVEL
  actor.weaponLv = PVP_TEMPLATE.WEAPON_LV
  actor.armorLv = PVP_TEMPLATE.ARMOR_LV
  actor.equippedWeaponId = getDefaultWeaponForHero(heroId).id
  actor.atk = stats.atk
  actor.crit = Math.max(0, stats.crit + (heroBonuses?.critBonus ?? 0))
  actor.critResist = clamp(stats.critResist + (heroBonuses?.critResistBonus ?? 0), 0, 0.9)
  actor.critMult = stats.critMult + (heroBonuses?.critMultBonus ?? 0)
  actor.atkCapBonus = Math.max(0, stats.atkCapBonus + (heroBonuses?.atkCapBonus ?? 0))
  actor.atkSpeed = stats.atkSpeed + (heroBonuses?.atkSpeedBonus ?? 0)
  actor.def = stats.def + (heroBonuses?.defBonus ?? 0)
  actor.moveSpeed = stats.moveSpeed
  actor.attackW = stats.attackW
  actor.maxTargets = stats.maxTargets
  actor.maxHp = Math.max(1, stats.maxHp)
  actor.hp = actor.maxHp
}

export function createSmashAiActor(
  heroId: HeroId,
  x: number,
  groundY: number,
  facing: 1 | -1
): PlayerState {
  const hero = getHeroProto(heroId)
  const starter = getDefaultWeaponForHero(heroId)
  const actor: PlayerState = {
    heroId,
    heroName: hero.name,
    x: x - hero.w * 0.5,
    y: groundY - hero.h,
    w: hero.w,
    h: hero.h,
    vx: 0,
    vy: 0,
    facing,
    grounded: true,
    standingOneWay: groundY < SMASH_MAIN_ISLAND.Y,
    jumpsLeft: 2,
    dropThroughTimer: 0,
    invulnTimer: 0,
    hurtBlinkTimer: 0,
    knockbackTimer: 0,
    guardBlockCd: 0,
    guardHitTimer: 0,
    attackCd: 0,
    sp: SMASH_MATCH.INITIAL_SP,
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
    heroRuntime: getHeroKit(heroId).hooks.createRuntimeState(),
    bufferedInput: '',
    bufferTimer: 0,
    firedHitMask: {},
    ultBaseFacing: facing,
    ultDirs: [1, 1, 1],
    trailSamples: [],
    trailAccum: 0,
    level: PVP_TEMPLATE.LEVEL,
    combatLevel: PVP_TEMPLATE.LEVEL,
    exp: 0,
    nextExp: 1,
    hp: hero.baseHp,
    maxHp: hero.baseHp,
    atk: hero.baseAtk,
    def: hero.baseDef,
    crit: hero.baseCrit,
    critResist: hero.baseCritResist ?? CONFIG.PLAYER.BASE_CRIT_RESIST,
    critMult: hero.baseCritMult ?? CONFIG.PLAYER.CRIT_MULT,
    atkCapBonus: 0,
    atkSpeed: 1,
    moveSpeed: hero.moveSpeed,
    attackW: hero.attackW,
    maxTargets: hero.maxTargets,
    equippedWeaponId: starter.id,
    equippedWeaponUid: 0,
    weaponLv: PVP_TEMPLATE.WEAPON_LV,
    armorLv: PVP_TEMPLATE.ARMOR_LV
  }
  applyBalancedTemplateToActor(actor, heroId)
  return actor
}

function buildSmashProxyProto(
  heroId: HeroId,
  label: string,
  maxHp: number,
  def: number,
  critResist: number
): MonsterProto {
  const hero = getHeroProto(heroId)
  return {
    id: `smash_proxy_${heroId}`,
    name: label,
    w: hero.w,
    h: hero.h,
    hp: maxHp,
    atk: 0,
    def,
    critResist,
    speed: 0,
    smashTarget: true,
    fallbackColor: [120, 200, 255, 255],
    parts: DUMMY_PROXY_PARTS
  }
}

function clearSmashArenaEntities(world: MapleWorld): void {
  for (let i = world.monsters.length - 1; i >= 0; i--) {
    if (world.monsters[i].proto.smashTarget === true) {
      world.monsters.splice(i, 1)
    }
  }
  world.waves = world.waves.filter((w) => w.smashOwnerSlot === undefined)
  world.heroProjectiles = world.heroProjectiles.filter((p) => p.smashOwnerSlot === undefined)
  world.heroFields = world.heroFields.filter((f) => f.ownerSlot < 0)
}

function pickAiHeroes(count: number, occupiedHeroes: readonly HeroId[]): HeroId[] {
  const others: HeroId[] = []
  for (let i = 0; i < PLAYABLE_HERO_IDS.length; i++) {
    if (occupiedHeroes.indexOf(PLAYABLE_HERO_IDS[i]) < 0) {
      others.push(PLAYABLE_HERO_IDS[i])
    }
  }
  const pool: HeroId[] = [...others, ...PLAYABLE_HERO_IDS]
  const res: HeroId[] = []
  for (let i = 0; i < count; i++) {
    res.push(pool[i % pool.length])
  }
  return res
}

export function createSmashFighterEntry(
  slot: number,
  isPlayer: boolean,
  heroId: HeroId,
  name: string,
  maxStocks: number,
  actor?: PlayerState,
  proxyUid?: number,
  pid?: number,
  isRemote = false,
  team: SmashTeam = 'ffa'
): SmashFighterState {
  const entry: SmashFighterState = {
    slot,
    isPlayer,
    isRemote,
    team,
    heroId,
    name,
    stocks: maxStocks,
    maxStocks,
    knockPct: 0,
    maxKnockPct: 0,
    kos: 0,
    kills: 0,
    deaths: 0,
    capPoints: 0,
    alive: true,
    respawnTimer: 0,
    respawnInvulnTimer: 0,
    galeBuffTimer: 0,
    heldOrb: '',
    nectarBuffTimer: 0,
    lastAttackerSlot: -1,
    lastHitTime: -100,
    outOfCombatHealAccum: 0,
    guardStamina: SMASH_MATCH.GUARD_MAX_STAMINA,
    guardRegenDelay: 0,
    guardBrokenTimer: 0,
    guardPerfectLatch: false,
    dodgeChainCount: 0,
    dodgeChainResetTimer: 0,
    riptideTimer: 0,
    elemAura: '',
    elemAuraTimer: 0,
    crystalShield: 0,
    crystalShieldTimer: 0,
    allyGuardTimer: 0,
    suctionHoldTimer: 0,
    suctionOwnerSlot: -1,
    justDodgeCounterTimer: 0,
    justDodgeTriggered: false,
    clashCdTimer: 0,
    kothEjectCdTimer: 0,
    wasInKothZone: false,
    comboHitsTaken: 0,
    comboResetTimer: 0,
    comboProtectTimer: 0,
    multiAttackerTimer: 0,
    airRecoverCdTimer: 0,
    eliminatedOrder: 0,
    thinkTimer: 0,
    atkCdTimer: 0.25 + slot * 0.12,
    skillHoldTimer: 0,
    strafeDir: 0,
    strafeTimer: 0,
    jumpCdTimer: 0,
    dropPlatTimer: 0,
    evadeCdTimer: 0,
    targetSlot: 0,
    pendingCombo: []
  }
  if (actor !== undefined) entry.actor = actor
  if (proxyUid !== undefined) entry.proxyUid = proxyUid
  if (pid !== undefined) entry.pid = pid
  return entry
}

function resetPlayerForSmash(
  world: MapleWorld,
  x: number,
  groundY: number,
  facing: 1 | -1 = 1
): void {
  const p = world.player
  p.x = x - p.w * 0.5
  p.y = groundY - p.h
  p.vx = 0
  p.vy = 0
  p.facing = facing
  p.grounded = true
  p.standingOneWay = false
  p.jumpsLeft = 2
  p.knockbackTimer = 0
  p.hurtBlinkTimer = 0
  p.invulnTimer = 0.5
  p.actionState = 'idle'
  p.actionTime = 0
  p.bufferedInput = ''
  p.bufferTimer = 0
  p.trailSamples.length = 0
  p.suppressCdTimer = 0
  p.stamina = STAMINA_CONFIG.MAX_STAMINA
  p.staminaRegenDelay = 0
  p.dodgeCd = 0
  p.riptideTimer = 0
  recalcPlayerStats(p, true, world)
  p.sp = SMASH_MATCH.INITIAL_SP
  world.playerDead = false
  world.prevPlayerX = p.x
  world.prevPlayerY = p.y
}

function createSmashProxyEntity(
  ctx: WorldContext,
  slot: number,
  heroId: HeroId,
  label: string,
  x: number,
  y: number,
  w: number,
  h: number,
  facing: 1 | -1,
  grounded: boolean
): MonsterEntity | undefined {
  const { world } = ctx
  const plat = world.currentMap.platforms[0]
  if (plat === undefined) return undefined
  const stats = computeHeroStats(
    heroId,
    PVP_TEMPLATE.LEVEL,
    PVP_TEMPLATE.WEAPON_LV,
    PVP_TEMPLATE.ARMOR_LV
  )
  const proto = buildSmashProxyProto(
    heroId,
    label,
    Math.max(1, stats.maxHp),
    stats.def,
    stats.critResist
  )
  const uid = ctx.allocUid()
  const proxy = createFighterProxyMonster(
    uid,
    proto,
    plat,
    x,
    y,
    w,
    h,
    facing,
    grounded,
    proto.hp,
    proto.hp,
    { smashSlot: slot }
  )
  world.monsters.push(proxy)
  return proxy
}

export function syncSmashProxies(ctx: WorldContext): void {
  const { world } = ctx
  const smash = world.smash
  const wantedSlots: Record<number, boolean> = {}
  const localFighter = getLocalSmashFighter(smash)

  for (let i = 0; i < smash.fighters.length; i++) {
    const f = smash.fighters[i]
    if (f.isPlayer) continue
    if (localFighter !== undefined && isSmashFriendly(smash, localFighter, f)) {
      const allyProxy = findProxyBySlot(world, f.slot)
      if (allyProxy !== undefined) {
        allyProxy.x = -9999
        allyProxy.y = -9999
      }
      continue
    }
    wantedSlots[f.slot] = true
    let proxy = findProxyBySlot(world, f.slot)

    if (f.isRemote && f.pid !== undefined) {
      const r = findRemoteByPid(world, f.pid)
      if (!f.alive || r === undefined) {
        if (proxy !== undefined) {
          proxy.x = -9999
          proxy.y = -9999
        }
        continue
      }
      if (proxy === undefined) {
        proxy = createSmashProxyEntity(
          ctx,
          f.slot,
          f.heroId,
          f.name,
          r.x,
          r.y,
          r.w,
          r.h,
          r.facing,
          r.grounded
        )
        if (proxy !== undefined) f.proxyUid = proxy.uid
      }
      if (proxy !== undefined) {
        proxy.x = r.x
        proxy.y = r.y
        proxy.w = r.w
        proxy.h = r.h
        proxy.dir = r.facing
        proxy.grounded = r.grounded
        proxy.vx = r.vx
        proxy.vy = r.vy
        proxy.hp = proxy.maxHp
      }
    } else if (f.actor !== undefined) {
      const a = f.actor
      if (!f.alive) {
        if (proxy !== undefined) {
          proxy.x = -9999
          proxy.y = -9999
        }
        continue
      }
      if (proxy === undefined) {
        proxy = createSmashProxyEntity(
          ctx,
          f.slot,
          f.heroId,
          f.name,
          a.x,
          a.y,
          a.w,
          a.h,
          a.facing,
          a.grounded
        )
        if (proxy !== undefined) f.proxyUid = proxy.uid
      }
      if (proxy !== undefined) {
        proxy.x = a.x
        proxy.y = a.y
        proxy.w = a.w
        proxy.h = a.h
        proxy.dir = a.facing
        proxy.grounded = a.grounded
        proxy.vx = a.vx
        proxy.vy = a.vy
        proxy.hp = proxy.maxHp
      }
    }
  }

  for (let i = world.monsters.length - 1; i >= 0; i--) {
    const m = world.monsters[i]
    if (m.proto.smashTarget === true && (m.smashSlot === undefined || !wantedSlots[m.smashSlot])) {
      world.monsters.splice(i, 1)
    }
  }
}

function cleanFieldText(raw: string): string {
  return raw.split('|').join(' ').split(';').join(' ').split(',').join(' ')
}

function broadcastSmashConfig(ctx: WorldContext): void {
  const { world } = ctx
  const smash = world.smash
  if (!smash.onlineMode || !isMultiplayerActive(world) || !isSmashController(world)) return
  const mParts: string[] = []
  for (let i = 0; i < smash.lobbyMembers.length; i++) {
    const m = smash.lobbyMembers[i]
    mParts.push(`${m.pid},${m.slot},${m.ready ? 1 : 0},${m.heroId}`)
  }
  mpSendPvpPacket(
    ctx,
    0,
    'sm_cfg',
    `${smash.totalSlots}|${smash.maxStocks}|${smash.difficulty}|${smash.inviterPid}|${smash.matchType}|${mParts.join(';')}`,
    true
  )
}

function broadcastSmashFlow(ctx: WorldContext): void {
  const { world } = ctx
  const smash = world.smash
  if (!smash.onlineMode || !isMultiplayerActive(world) || !isSmashController(world)) return
  const mParts: string[] = []
  for (let i = 0; i < smash.lobbyMembers.length; i++) {
    const m = smash.lobbyMembers[i]
    mParts.push(`${m.pid},${m.slot},${m.ready ? 1 : 0},${m.heroId}`)
  }
  const payload =
    `${smash.phase}|${smash.selectedMapId}|${smash.arenaMode}|${smash.matchType}|` +
    `${Math.round(smash.flowTimer * 100)}|${mParts.join(';')}`
  mpSendPvpPacket(ctx, 0, 'sm_flow', payload, true)
}

function broadcastSmashState(ctx: WorldContext, urgent = false): void {
  const { world } = ctx
  const smash = world.smash
  if (!smash.onlineMode || !isMultiplayerActive(world) || !isSmashController(world)) return

  const fParts: string[] = []
  for (let i = 0; i < smash.fighters.length; i++) {
    const f = smash.fighters[i]
    const fa = getFighterActor(world, f)
    const hpVal = fa !== undefined ? Math.round(fa.hp) : 0
    fParts.push(
      `${f.slot},${f.pid ?? 0},${f.heroId},${cleanFieldText(f.name)},${f.stocks},${f.maxStocks},` +
        `${Math.round(f.knockPct)},${Math.round(f.maxKnockPct)},${f.kos},${f.deaths},${f.alive ? 1 : 0},` +
        `${Math.round(f.respawnTimer * 100)},${Math.round(f.respawnInvulnTimer * 100)},` +
        `${Math.round(f.galeBuffTimer * 100)},${f.lastAttackerSlot},${f.eliminatedOrder},${f.team},` +
        `${f.kills},${Math.round(f.capPoints)},${hpVal},${f.heldOrb},${Math.round(f.nectarBuffTimer * 100)},` +
        `${f.elemAura},${f.crystalShield > 0 && f.crystalShieldTimer > 0 ? 1 : 0}`
    )
  }
  const oParts: string[] = []
  for (let i = 0; i < smash.orbs.length; i++) {
    const o = smash.orbs[i]
    oParts.push(
      `${o.id},${o.kind},${Math.round(o.x)},${Math.round(o.y)},${Math.round(o.ttl * 100)}`
    )
  }

  const k = smash.koth
  const kothStr =
    `${Math.round(k.redScore * 10)},${Math.round(k.blueScore * 10)},${k.activeZoneIdx},` +
    `${k.nextZoneIdx},${Math.round(k.zoneTimer * 100)},${k.zoneState},${k.overtime ? 1 : 0},${Math.round(k.overtimeTimer * 100)},` +
    `${k.pillarActive ? 1 : 0},${k.pillarZoneIdx},${Math.round(k.pillarProgress)},${k.pillarCapTeam},` +
    `${Math.round(k.redBoostTimer * 10)},${Math.round(k.blueBoostTimer * 10)},${k.contestLeader},` +
    `${k.cannonActive ? 1 : 0},${k.cannonTeam},${k.cannonTargetZoneIdx},${Math.round(k.cannonTimer * 100)}`
  const eventStr = `${smash.eventKind},${Math.round(smash.eventTimer * 10)},${Math.round(smash.eventWarnTimer * 10)},${smash.leadSlot}`

  const timerVal = smash.phase === 'match_end' ? smash.returnLobbyTimer : smash.countdownTimer
  const payload =
    `${smash.phase}|${Math.round(timerVal * 100)}|${Math.round(smash.matchTimer * 100)}|` +
    `${smash.winnerSlot}|${smash.totalSlots}|${smash.maxStocks}|${smash.difficulty}|${smash.inviterPid}|` +
    `${cleanFieldText(smash.koBannerText)}|${fParts.join(';')}|${oParts.join(';')}|` +
    `${smash.matchType}|${smash.winnerTeam}|${smash.arenaMode}|${smash.selectedMapId}|${kothStr}|${eventStr}`
  mpSendPvpPacket(ctx, 0, 'sm_st', payload, urgent)
}

function setupSmashMatch(ctx: WorldContext): void {
  const { world } = ctx
  const smash = world.smash
  const p = world.player
  const plat = world.currentMap.platforms[0]
  if (plat === undefined) return

  const isOnline = smash.onlineMode && isMultiplayerActive(world)
  const onlineHumanPids = isOnline ? getSmashHumanPids(world) : []
  if (isOnline && onlineHumanPids.length < 2 && smash.lobbyMembers.length >= 2) {
    for (let i = 0; i < smash.lobbyMembers.length; i++) {
      const pid = smash.lobbyMembers[i].pid
      if (pid > 0 && onlineHumanPids.indexOf(pid) < 0) {
        onlineHumanPids.push(pid)
      }
    }
    onlineHumanPids.sort((a, b) => a - b)
  }
  if (isOnline && onlineHumanPids.length < 2) {
    world.playSfx('uiError')
    world.showToast('联机模式至少需要 2 名真人入场，可等待队友或走单人入口与 AI 练手', 'warn', 2.6)
    return
  }
  if (isOnline) {
    syncSmashLobbyMembers(world)
    if (smash.matchType === 'team') {
      let redCount = 0
      let blueCount = 0
      for (let i = 0; i < onlineHumanPids.length; i++) {
        const m = findSmashLobbyMember(smash, onlineHumanPids[i])
        if (m?.slot === 'blue') blueCount += 1
        else redCount += 1
      }
      if (
        redCount <= 0 ||
        blueCount <= 0 ||
        redCount > MAX_ARENA_TEAM_MEMBERS ||
        blueCount > MAX_ARENA_TEAM_MEMBERS
      ) {
        ensureValidTeamDistribution(smash.lobbyMembers, smash.matchType, false)
      }
    }
  }

  clearSmashArenaEntities(world)
  claimedOrbIds = {}
  const isKoth = world.currentMap.id === KOTH_ARENA_MAP_ID
  smash.arenaMode = isKoth ? 'koth' : 'smash'
  smash.selectedMapId = world.currentMap.id
  smash.lastArenaMapId = world.currentMap.id
  smash.matchType = 'team'
  smash.orbs = []
  smash.springs = createDefaultSprings(smash.arenaMode)
  smash.koth = createInitialKothState()
  smash.eventKind = ''
  smash.eventTimer = 0
  smash.eventWarnTimer = 0
  smash.eventCdTimer = 18
  smash.leadSlot = -1
  smash.orbSpawnTimer = SMASH_MATCH.ORB_INITIAL_DELAY_SEC
  smash.nextOrbId = 1
  smash.nextElimOrder = 1
  smash.winnerSlot = -1
  smash.winnerTeam = ''
  smash.koBannerText = ''
  smash.koBannerTimer = 0
  smash.paceStage = 0
  smash.phaseBannerTitle = ''
  smash.phaseBannerSub = ''
  smash.phaseBannerTone = 'info'
  smash.phaseBannerTimer = 0
  smash.matchTimer = isKoth ? KOTH_MATCH.DURATION_SEC : SMASH_MATCH.DURATION_SEC
  smash.countdownTimer = SMASH_MATCH.COUNTDOWN_SEC
  smash.rulesOpen = false
  smash.phase = 'countdown'
  smash.syncAccum = 0

  const pHero: HeroId = isHeroId(p.heroId) ? p.heroId : 'tartaglia'
  const fighters: SmashFighterState[] = []
  const occupiedHeroes: HeroId[] = []
  let redCountSoFar = 0
  let blueCountSoFar = 0

  if (!isOnline) {
    const total = 4 as const
    smash.totalSlots = total
    smash.aiCount = 3
    const pTeam: SmashTeam = smash.matchType === 'team' ? 'red' : 'ffa'
    const pSp = getSmashSpawnByRole(smash.arenaMode, smash.matchType, total, 0, pTeam, 0)
    if (pTeam === 'red') redCountSoFar += 1
    resetPlayerForSmash(world, pSp.x, pSp.y, pSp.facing)
    fighters.push(
      createSmashFighterEntry(
        0,
        true,
        pHero,
        `玩家·${getHeroProto(pHero).name}`,
        smash.maxStocks,
        undefined,
        undefined,
        world.mp.localPid > 0 ? world.mp.localPid : undefined,
        false,
        pTeam
      )
    )
    occupiedHeroes.push(pHero)
  } else {
    const humanPids = onlineHumanPids
    const total = clamp(humanPids.length, 2, 4) as 2 | 3 | 4
    smash.totalSlots = total
    smash.aiCount = 0

    for (let i = 0; i < humanPids.length; i++) {
      const pid = humanPids[i]
      const isLocal = pid === world.mp.localPid
      const r = isLocal ? undefined : findRemoteByPid(world, pid)
      const member = findSmashLobbyMember(smash, pid)
      const rawHid = isLocal ? pHero : (member?.heroId ?? r?.heroId)
      const hid: HeroId = isHeroId(rawHid) ? rawHid : 'tartaglia'
      const rawName = isLocal
        ? (findRosterMember(world.mp, pid)?.name ?? '')
        : (r?.name ?? findRosterMember(world.mp, pid)?.name ?? '')
      const label =
        rawName !== ''
          ? truncateDisplayName(rawName, 10)
          : isLocal
            ? `玩家·${getHeroProto(hid).name}`
            : `P${pid}`
      const team: SmashTeam =
        smash.matchType === 'team'
          ? member?.slot === 'blue'
            ? 'blue'
            : member?.slot === 'red'
              ? 'red'
              : i % 2 === 0
                ? 'red'
                : 'blue'
          : 'ffa'
      const teamIdx = team === 'red' ? redCountSoFar : team === 'blue' ? blueCountSoFar : i
      if (team === 'red') redCountSoFar += 1
      else if (team === 'blue') blueCountSoFar += 1
      if (isLocal) {
        const sp = getSmashSpawnByRole(smash.arenaMode, smash.matchType, total, i, team, teamIdx)
        resetPlayerForSmash(world, sp.x, sp.y, sp.facing)
      }
      fighters.push(
        createSmashFighterEntry(
          i,
          isLocal,
          hid,
          label,
          smash.maxStocks,
          undefined,
          undefined,
          pid,
          !isLocal,
          team
        )
      )
      occupiedHeroes.push(hid)
    }
  }

  const aiHeroes = pickAiHeroes(smash.aiCount, occupiedHeroes)
  const humanCount = fighters.length
  for (let i = 0; i < aiHeroes.length; i++) {
    const slot = humanCount + i
    const hid = aiHeroes[i]
    const team: SmashTeam = smash.matchType === 'team' ? (slot % 2 === 0 ? 'red' : 'blue') : 'ffa'
    const teamIdx = team === 'red' ? redCountSoFar : team === 'blue' ? blueCountSoFar : slot
    if (team === 'red') redCountSoFar += 1
    else if (team === 'blue') blueCountSoFar += 1
    const sp = getSmashSpawnByRole(
      smash.arenaMode,
      smash.matchType,
      smash.totalSlots,
      slot,
      team,
      teamIdx
    )
    const actor = createSmashAiActor(hid, sp.x, sp.y, sp.facing)
    const label = `AI${i + 1}·${getHeroProto(hid).name}`
    const proxy = createSmashProxyEntity(
      ctx,
      slot,
      hid,
      label,
      actor.x,
      actor.y,
      actor.w,
      actor.h,
      actor.facing,
      actor.grounded
    )
    fighters.push(
      createSmashFighterEntry(
        slot,
        false,
        hid,
        label,
        smash.maxStocks,
        actor,
        proxy?.uid,
        undefined,
        false,
        team
      )
    )
  }

  smash.fighters = fighters
  syncSmashProxies(ctx)
  mpBroadcastPlayerState(ctx, 'p', true)
  broadcastSmashState(ctx, true)
  world.playSfx('uiClick')
}

function startArenaMapRoll(ctx: WorldContext): void {
  const { world } = ctx
  const smash = world.smash
  const isOnline = smash.onlineMode && isMultiplayerActive(world)
  const pickedMap = Math.random() < 0.5 ? SMASH_ARENA_MAP_ID : KOTH_ARENA_MAP_ID
  smash.selectedMapId = pickedMap
  smash.arenaMode = pickedMap === KOTH_ARENA_MAP_ID ? 'koth' : 'smash'
  smash.matchType = 'team'
  smash.prepSparring = false
  smash.rulesOpen = false
  smash.phase = 'map_roll'
  smash.flowTimer = ARENA_MAP_ROLL_SEC
  if (isOnline) {
    syncSmashLobbyMembers(world)
    ensureValidTeamDistribution(smash.lobbyMembers, smash.matchType, false)
    broadcastSmashConfig(ctx)
    broadcastSmashFlow(ctx)
  }
  world.playSfx('uiClick')
}

function startOnlinePrepCountdown(ctx: WorldContext): void {
  const { world } = ctx
  const smash = world.smash
  smash.phase = 'none'
  smash.prepSparring = true
  smash.prepCountdownTimer = SMASH_PREP_COUNTDOWN_SEC
  syncSmashPrepFighters(ctx)
  if (isSmashController(world)) {
    broadcastSmashFlow(ctx)
    mpSendPvpPacket(ctx, 0, 'sm_prep', `${Math.round(smash.prepCountdownTimer * 10)}`, true)
  }
  const mapTitle =
    smash.selectedMapId === KOTH_ARENA_MAP_ID ? '晶簇矿坑·三台争夺' : '裂空浮岛·乱斗擂台'
  world.showToast(
    `本局地图：${mapTitle}！${SMASH_PREP_COUNTDOWN_SEC} 秒后开战，可前往教官处换角色！`,
    'info',
    3.2
  )
}

function enterHeroPickPhase(ctx: WorldContext): void {
  const { world } = ctx
  const smash = world.smash
  const isOnline = smash.onlineMode && isMultiplayerActive(world)
  smash.phase = 'hero_pick'
  smash.flowTimer = ARENA_HERO_PICK_SEC
  if (isOnline) {
    for (let i = 0; i < smash.lobbyMembers.length; i++) {
      smash.lobbyMembers[i].ready = false
    }
    broadcastSmashFlow(ctx)
  }
  world.playSfx('uiClick')
}

function launchRolledArena(ctx: WorldContext): void {
  const { world } = ctx
  const smash = world.smash
  const targetMap = isArenaBattleMapId(smash.selectedMapId)
    ? smash.selectedMapId
    : SMASH_ARENA_MAP_ID
  const sx = targetMap === KOTH_ARENA_MAP_ID ? 1200 : SMASH_MAIN_ISLAND.CENTER_X
  const sy = targetMap === KOTH_ARENA_MAP_ID ? KOTH_MATCH.SPAWN_Y : SMASH_MAIN_ISLAND.Y
  smash.prepSparring = true
  if (smash.onlineMode && isMultiplayerActive(world)) {
    const sharedInstId = allocInstanceId(world.mp)
    syncSmashLobbyMembers(world)
    ensureValidTeamDistribution(smash.lobbyMembers, smash.matchType, false)
    for (let i = 0; i < world.mp.remotes.length; i++) {
      const r = world.mp.remotes[i]
      if (findSmashLobbyMember(smash, r.pid) !== undefined || r.mapId === SMASH_PREP_MAP_ID) {
        r.mapId = targetMap
        r.instanceId = sharedInstId
      }
    }
    mpSendPvpPacket(ctx, 0, 'sm_go', `${sharedInstId},${targetMap}`, true)
    ctx.requestMapLoad?.(targetMap, sx, sy, sharedInstId)
    return
  }
  ctx.requestMapLoad?.(targetMap, sx, sy)
}

export function smashOnMapLoaded(ctx: WorldContext): void {
  const { world } = ctx
  const smash = world.smash
  if (world.currentMap.id === SMASH_PREP_MAP_ID) {
    const openLobbyOnLoad =
      (smash.phase === 'lobby' || smash.phase === 'map_roll') && !isMultiplayerActive(world)
    smash.hubOpen = false
    smash.rulesOpen = false
    smash.winnerTeam = ''
    smash.koBannerText = ''
    smash.koBannerTimer = 0
    smash.paceStage = 0
    smash.phaseBannerTitle = ''
    smash.phaseBannerSub = ''
    smash.phaseBannerTone = 'info'
    smash.phaseBannerTimer = 0
    smash.orbs = []
    smash.springs = []
    smash.fighters = []
    smash.lobbyMembers = []
    smash.syncAccum = 0
    clearSmashArenaEntities(world)
    claimedOrbIds = {}
    resetPlayerForSmash(world, 800, 560)

    if (isMultiplayerActive(world)) {
      smash.onlineMode = true
      smash.maxStocks = SMASH_MATCH.DEFAULT_STOCKS
      smash.prepSparring = false
      smash.prepCountdownTimer = 0
      smash.aiCount = 0
      syncSmashLobbyMembers(world)
      smash.totalSlots = clamp(smash.lobbyMembers.length, 2, 4) as 2 | 3 | 4
      sendLocalSmashSlot(ctx)
      if (isSmashController(world)) {
        startArenaMapRoll(ctx)
      } else {
        smash.phase = 'map_roll'
        smash.flowTimer = ARENA_MAP_ROLL_SEC
        mpSendPvpPacket(ctx, getEffectiveSmashControllerPid(world), 'sm_req', '1', true)
      }
      world.showToast('已进入备战大厅！正在抽取本局对战地图...', 'info', 3.0)
    } else {
      smash.onlineMode = false
      smash.inviterPid = 0
      smash.prepSparring = false
      smash.prepCountdownTimer = 0
      smash.totalSlots = 4
      smash.aiCount = 3
      smash.maxStocks = SMASH_MATCH.DEFAULT_STOCKS
      smash.selectedMapId = isArenaBattleMapId(smash.selectedMapId)
        ? smash.selectedMapId
        : SMASH_ARENA_MAP_ID
      smash.arenaMode = smash.selectedMapId === KOTH_ARENA_MAP_ID ? 'koth' : 'smash'
      smash.lobbyTab = 'config'
      if (openLobbyOnLoad) {
        smash.phase = 'lobby'
      } else {
        smash.phase = 'none'
        world.showToast('已进入备战大厅！可前往教官处换角色，或找竞技裁判选图开战', 'info', 3.0)
      }
    }
    return
  }

  if (isArenaBattleMapId(world.currentMap.id)) {
    const isKoth = world.currentMap.id === KOTH_ARENA_MAP_ID
    const fromPrep = smash.prepSparring
    smash.hubOpen = false
    smash.prepSparring = false
    smash.prepCountdownTimer = 0
    smash.arenaMode = isKoth ? 'koth' : 'smash'
    smash.selectedMapId = world.currentMap.id
    smash.matchType = 'team'
    smash.lobbyTab = 'config'
    smash.rulesOpen = false
    smash.winnerTeam = ''
    smash.koBannerText = ''
    smash.koBannerTimer = 0
    smash.paceStage = 0
    smash.phaseBannerTitle = ''
    smash.phaseBannerSub = ''
    smash.phaseBannerTone = 'info'
    smash.phaseBannerTimer = 0
    smash.orbs = []
    smash.springs = createDefaultSprings(smash.arenaMode)
    smash.koth = createInitialKothState()
    smash.fighters = []
    smash.syncAccum = 0
    clearSmashArenaEntities(world)
    claimedOrbIds = {}
    resetPlayerForSmash(
      world,
      isKoth ? 1200 : SMASH_MAIN_ISLAND.CENTER_X,
      isKoth ? KOTH_MATCH.SPAWN_Y : SMASH_MAIN_ISLAND.Y
    )

    if (smash.onlineMode && isMultiplayerActive(world)) {
      syncSmashLobbyMembers(world)
      const humans = getSmashHumanPids(world).length
      smash.totalSlots = clamp(humans, 2, 4) as 2 | 3 | 4
      smash.aiCount = 0
      sendLocalSmashSlot(ctx)
      if (fromPrep) {
        if (isSmashController(world)) {
          setupSmashMatch(ctx)
        } else {
          smash.phase = 'countdown'
          smash.countdownTimer = SMASH_MATCH.COUNTDOWN_SEC
        }
      } else {
        smash.phase = 'lobby'
        if (isSmashController(world)) {
          broadcastSmashConfig(ctx)
        } else {
          mpSendPvpPacket(ctx, getEffectiveSmashControllerPid(world), 'sm_req', '1', true)
        }
      }
    } else {
      smash.onlineMode = false
      smash.inviterPid = 0
      smash.totalSlots = 4
      smash.aiCount = 3
      setupSmashMatch(ctx)
    }
    return
  }

  if (smash.phase !== 'none' || smash.onlineMode || smash.prepSparring) {
    smash.phase = 'none'
    smash.onlineMode = false
    smash.prepSparring = false
    smash.prepCountdownTimer = 0
    smash.inviterPid = 0
    smash.rulesOpen = false
    smash.fighters = []
    smash.lobbyMembers = []
    smash.winnerTeam = ''
    smash.koBannerText = ''
    smash.koBannerTimer = 0
    smash.paceStage = 0
    smash.phaseBannerTitle = ''
    smash.phaseBannerSub = ''
    smash.phaseBannerTone = 'info'
    smash.phaseBannerTimer = 0
    smash.orbs = []
    recalcPlayerStats(world.player, world.currentMap.isSafeZone, world)
  }
}

function returnToSmashLobby(ctx: WorldContext): void {
  const { world } = ctx
  const smash = world.smash
  clearSmashArenaEntities(world)
  claimedOrbIds = {}
  smash.orbs = []
  smash.phase = 'lobby'
  smash.lobbyTab = 'config'
  smash.rulesOpen = false
  smash.returnLobbyTimer = 0
  smash.winnerTeam = ''
  for (let i = 0; i < smash.lobbyMembers.length; i++) {
    smash.lobbyMembers[i].ready = false
  }
  if (smash.onlineMode && isMultiplayerActive(world)) {
    syncSmashLobbyMembers(world)
  }
  resetPlayerForSmash(world, SMASH_MAIN_ISLAND.CENTER_X, SMASH_MAIN_ISLAND.Y)
  broadcastSmashConfig(ctx)
  broadcastSmashState(ctx, true)
  world.playSfx('uiClick')
}

export function handleSmashPanelAction(ctx: WorldContext, action: SmashPanelAction): void {
  const { world } = ctx
  const smash = world.smash
  if (action.type === 'close_hub') {
    smash.hubOpen = false
    smash.rulesOpen = false
    if (!isMultiplayerActive(world) && smash.phase === 'lobby') {
      smash.phase = 'none'
    }
    world.playSfx('uiClick')
    return
  }
  if (action.type === 'set_lobby_tab') {
    smash.lobbyTab = action.tab
    world.playSfx('uiClick')
    return
  }
  if (action.type === 'toggle_rules') {
    smash.rulesOpen = action.open
    world.playSfx('uiClick')
    return
  }

  const isOnline = smash.onlineMode && isMultiplayerActive(world)

  if (action.type === 'select_hero') {
    if (
      smash.phase !== 'lobby' &&
      smash.phase !== 'hero_pick' &&
      !smash.prepSparring &&
      world.currentMap.id !== SMASH_PREP_MAP_ID
    ) {
      return
    }
    const busy =
      smash.phase !== 'hero_pick' &&
      world.player.actionState !== 'idle' &&
      world.player.actionState !== 'run'
    if (busy) {
      world.playSfx('uiError')
      return
    }
    world.switchHero(action.heroId)
    recalcPlayerStats(world.player, true, world)
    if (isOnline) {
      const localM = getLocalSmashLobbyMember(world)
      if (localM !== undefined) localM.heroId = world.player.heroId as HeroId
      sendLocalSmashSlot(ctx)
      if (isSmashController(world)) broadcastSmashConfig(ctx)
    }
    return
  }

  if (action.type === 'select_map') {
    const nextMap = isArenaBattleMapId(action.mapId) ? action.mapId : SMASH_ARENA_MAP_ID
    smash.selectedMapId = nextMap
    smash.arenaMode = nextMap === KOTH_ARENA_MAP_ID ? 'koth' : 'smash'
    world.playSfx('uiClick')
    return
  }

  if (action.type === 'roll_random_map') {
    if (isOnline && !isSmashController(world)) {
      world.playSfx('uiError')
      return
    }
    startArenaMapRoll(ctx)
    return
  }

  if (action.type === 'skip_map_roll') {
    if (smash.phase !== 'map_roll') return
    if (isOnline && !isSmashController(world)) return
    if (isOnline) {
      startOnlinePrepCountdown(ctx)
    } else {
      launchRolledArena(ctx)
    }
    return
  }

  if (action.type === 'next_match') {
    if (isOnline) return
    smash.phase = 'lobby'
    ctx.requestMapLoad?.(SMASH_PREP_MAP_ID, 800, 560)
    return
  }

  if (action.type === 'exit_game') {
    world.requestExitStage()
    return
  }

  if (action.type === 'switch_hero') {
    if (
      smash.phase !== 'lobby' &&
      smash.phase !== 'hero_pick' &&
      !smash.prepSparring &&
      world.currentMap.id !== SMASH_PREP_MAP_ID
    ) {
      return
    }
    const busy =
      smash.phase !== 'hero_pick' &&
      world.player.actionState !== 'idle' &&
      world.player.actionState !== 'run'
    if (busy) {
      world.playSfx('uiError')
      return
    }
    world.switchHero()
    recalcPlayerStats(world.player, true, world)
    if (isOnline) {
      const localM = getLocalSmashLobbyMember(world)
      if (localM !== undefined) localM.heroId = world.player.heroId as HeroId
      sendLocalSmashSlot(ctx)
      if (isSmashController(world)) broadcastSmashConfig(ctx)
    }
    return
  }

  if (action.type === 'toggle_ready') {
    if (smash.phase === 'hero_pick' && !isOnline) {
      launchRolledArena(ctx)
      return
    }
    if ((smash.phase !== 'lobby' && smash.phase !== 'hero_pick') || !isOnline) return
    const localM = getLocalSmashLobbyMember(world)
    if (localM === undefined) return
    localM.ready = !localM.ready
    world.playSfx('uiClick')
    sendLocalSmashSlot(ctx)
    if (isSmashController(world)) {
      broadcastSmashConfig(ctx)
      if (smash.phase === 'hero_pick') broadcastSmashFlow(ctx)
    }
    return
  }

  if (action.type === 'join_red' || action.type === 'join_blue') {
    if (
      (smash.phase !== 'lobby' && smash.phase !== 'hero_pick') ||
      !isOnline ||
      smash.matchType !== 'team'
    ) {
      return
    }
    const localM = getLocalSmashLobbyMember(world)
    if (localM === undefined) return
    const nextSlot = action.type === 'join_red' ? 'red' : 'blue'
    if (localM.slot !== nextSlot) {
      let otherCount = 0
      for (let i = 0; i < smash.lobbyMembers.length; i++) {
        const lm = smash.lobbyMembers[i]
        if (lm.pid !== localM.pid && lm.slot === nextSlot) {
          otherCount += 1
        }
      }
      if (otherCount >= MAX_ARENA_TEAM_MEMBERS) {
        world.playSfx('uiError')
        world.showToast('该阵营已满（每组最多 2 人）', 'warn', 2.0)
        return
      }
      localM.slot = nextSlot
      localM.ready = false
      world.playSfx('uiClick')
      sendLocalSmashSlot(ctx)
      if (isSmashController(world)) {
        broadcastSmashConfig(ctx)
        if (smash.phase === 'hero_pick') broadcastSmashFlow(ctx)
      }
    }
    return
  }

  if (action.type === 'open_lobby') {
    if (world.currentMap.id === SMASH_PREP_MAP_ID && !isOnline) {
      smash.rulesOpen = false
      smash.lobbyTab = 'config'
      smash.phase = smash.phase === 'lobby' ? 'none' : 'lobby'
      world.playSfx('uiClick')
      return
    }
    if (isOnline) {
      if (!isSmashController(world)) {
        mpSendPvpPacket(ctx, getEffectiveSmashControllerPid(world), 'sm_ret', '1', true)
        world.playSfx('uiClick')
        world.showToast('已请求全员返回备战大厅...', 'info', 2.0)
        return
      }
      mpSendPvpPacket(ctx, 0, 'sm_ret_prep', '1', true)
      ctx.requestMapLoad?.(SMASH_PREP_MAP_ID, 800, 560)
      return
    }
    ctx.requestMapLoad?.(SMASH_PREP_MAP_ID, 800, 560)
    return
  }

  if (
    action.type === 'set_ai_count' ||
    action.type === 'set_total_slots' ||
    action.type === 'set_stocks' ||
    action.type === 'set_difficulty' ||
    action.type === 'toggle_match_type' ||
    action.type === 'start_match' ||
    action.type === 'restart_match'
  ) {
    if (!isSmashController(world)) {
      world.playSfx('uiError')
      world.showToast(
        `只有发起人「${getSmashControllerName(world)}」可以修改配置与开战`,
        'warn',
        2.2
      )
      return
    }
  }

  if (action.type === 'toggle_match_type') {
    smash.matchType = 'team'
    if (isOnline) {
      reassignMembersForMatchType(smash.lobbyMembers, smash.matchType, true)
      broadcastSmashConfig(ctx)
      world.showToast('当前双模式均为 2v2 红蓝组队对抗', 'info', 2.0)
    }
    world.playSfx('uiClick')
    return
  }

  if (action.type === 'set_ai_count') {
    if (isOnline) {
      world.playSfx('uiError')
      world.showToast('联机模式为纯真人乱斗（不带 AI），按入场人数自动开战', 'info', 2.0)
      return
    }
    const total = clamp(action.count + 1, 2, 4) as 2 | 3 | 4
    smash.totalSlots = total
    smash.aiCount = (total - 1) as 0 | 1 | 2 | 3
    broadcastSmashConfig(ctx)
    world.playSfx('uiClick')
    return
  }
  if (action.type === 'set_total_slots') {
    if (isOnline) {
      world.playSfx('uiError')
      world.showToast('联机模式为纯真人乱斗（不带 AI），按入场人数自动开战', 'info', 2.0)
      return
    }
    smash.totalSlots = action.total
    smash.aiCount = (action.total - 1) as 0 | 1 | 2 | 3
    broadcastSmashConfig(ctx)
    world.playSfx('uiClick')
    return
  }
  if (action.type === 'set_stocks') {
    smash.maxStocks = action.stocks
    if (isOnline) {
      for (let i = 0; i < smash.lobbyMembers.length; i++) {
        smash.lobbyMembers[i].ready = false
      }
    }
    broadcastSmashConfig(ctx)
    world.playSfx('uiClick')
    return
  }
  if (action.type === 'set_difficulty') {
    if (isOnline) {
      world.playSfx('uiError')
      world.showToast('联机模式为纯真人乱斗（不带 AI），按入场人数自动开战', 'info', 2.0)
      return
    }
    smash.difficulty = action.difficulty
    broadcastSmashConfig(ctx)
    world.playSfx('uiClick')
    return
  }
  if (action.type === 'start_match') {
    if (world.currentMap.id === SMASH_PREP_MAP_ID) {
      if (!isOnline) {
        smash.maxStocks = SMASH_MATCH.DEFAULT_STOCKS
        smash.matchType = 'team'
        smash.aiCount = 3
        smash.totalSlots = 4
        launchRolledArena(ctx)
      } else {
        startArenaMapRoll(ctx)
      }
      return
    }
    if (isOnline && smash.phase === 'lobby') {
      const reason = getSmashStartBlockReason(world)
      if (reason !== '') {
        world.playSfx('uiError')
        world.showToast(reason, 'warn', 2.2)
        return
      }
    }
    setupSmashMatch(ctx)
    return
  }
  if (action.type === 'restart_match') {
    setupSmashMatch(ctx)
  }
}

function getFighterBySlot(smash: SmashState, slot: number): SmashFighterState | undefined {
  for (let i = 0; i < smash.fighters.length; i++) {
    if (smash.fighters[i].slot === slot) return smash.fighters[i]
  }
  return undefined
}

function getFighterActor(world: MapleWorld, f: SmashFighterState): PlayerState | undefined {
  return f.isPlayer ? world.player : f.actor
}

function getFighterHitBox(
  world: MapleWorld,
  f: SmashFighterState
): { readonly x: number; readonly y: number; readonly w: number; readonly h: number } | undefined {
  if (f.isPlayer) return world.player
  if (f.isRemote && f.pid !== undefined) return findRemoteByPid(world, f.pid)
  return f.actor
}

function findProxyBySlot(world: MapleWorld, slot: number): MonsterEntity | undefined {
  for (let i = 0; i < world.monsters.length; i++) {
    const m = world.monsters[i]
    if (m.proto.smashTarget === true && m.smashSlot === slot) return m
  }
  return undefined
}

let nextSmashDmgSeq = 0
const seenSmashDmgSeqs: Record<number, number[]> = {}

function emitLocalSmashDmgAck(
  ctx: WorldContext,
  attackerPid: number,
  victimSlot: number,
  attackerSlot: number,
  victim: SmashFighterState,
  res: {
    readonly hitResult: 0 | 1 | 2
    readonly delta: number
    readonly blocked: boolean
    readonly guardBreak: boolean
  },
  actor: PlayerState,
  hitSeq = 0
): void {
  const { world } = ctx
  if (victim.isPlayer && victim.alive) {
    mpBroadcastPlayerState(ctx, 'p', true)
  }
  nextSmashDmgSeq += 1
  const ackStunCs = Math.max(0, Math.round(actor.knockbackTimer * 100))
  const ackPSeq = world.mp.localPSeq
  const payload =
    `${victimSlot},${attackerSlot},${Math.round(victim.knockPct)},${Math.round(victim.maxKnockPct)},` +
    `${res.delta},${res.hitResult === 2 ? 1 : 0},${res.blocked ? 1 : 0},${res.guardBreak ? 1 : 0},` +
    `${Math.round(actor.x)},${Math.round(actor.y)},${Math.round(actor.vx)},${Math.round(actor.vy)},` +
    `${actor.grounded ? 1 : 0},${actor.actionState},${ackStunCs},${ackPSeq},${hitSeq},${nextSmashDmgSeq},${Math.round(actor.hp)}`
  mpSendSmashDmgPacket(ctx, attackerPid, payload)
}

function isSmashProjectileMove(moveKey: string): boolean {
  return (
    moveKey === 'item_bomb' ||
    moveKey === 'item_lance' ||
    moveKey === 'item_gale' ||
    moveKey === 'hydro_arrow' ||
    moveKey === 'riptide_arrow' ||
    moveKey === 'burst_arrow' ||
    moveKey === 'dawn_phoenix' ||
    moveKey === 'wave'
  )
}

function applyClashRecoilState(
  actor: PlayerState,
  vx: number,
  vy: number,
  recoilSec: number,
  invulnSec: number
): void {
  actor.vx = vx
  actor.vy = vy
  actor.grounded = false
  actor.knockbackTimer = recoilSec
  actor.guardHitTimer = recoilSec
  actor.invulnTimer = Math.max(actor.invulnTimer, invulnSec)
  actor.hurtBlinkTimer = 0.1
  actor.actionState = 'idle'
  actor.actionTime = 0
  actor.isAirSpike = false
  actor.dodgeHeavySwing = false
  actor.bufferedInput = ''
  actor.bufferTimer = 0
}

function emitClashSparkFx(
  world: MapleWorld,
  x: number,
  y: number,
  radius: number,
  maxAge: number,
  hitstop: number,
  shakeAmp: number,
  shakeTimer: number,
  label: string,
  tone: 'crit' | 'playerHit' | 'sp'
): void {
  world.heroFields.push({
    kind: 'clash_spark',
    x,
    y,
    radius,
    age: 0,
    maxAge,
    ownerSlot: -1,
    healAccum: 0
  })
  world.hitstopTimer = Math.max(world.hitstopTimer, hitstop)
  world.shakeAmp = Math.max(world.shakeAmp, shakeAmp)
  world.shakeTimer = Math.max(world.shakeTimer, shakeTimer)
  addFloatingText(world, x, y - 38, label, tone)
  world.playSfx('hitCrit')
}

function resolveIncomingHitOnActor(
  ctx: WorldContext,
  attackerSlot: number,
  atkHeroId: HeroId,
  atkStats: {
    readonly atk: number
    readonly crit: number
    readonly critMult: number
    readonly atkCapBonus: number
  },
  atkCx: number,
  _atkActorForSp: PlayerState | undefined,
  hasGale: boolean,
  defender: SmashFighterState,
  defActor: PlayerState,
  moveKey: string,
  mult: number,
  knockX: number,
  knockDir: 1 | -1,
  launchY: number,
  sourceKind: string,
  forceCrit = false,
  isMultiHit = false,
  overrideIsAirSpike = false,
  overrideDodgeHeavy = false
): {
  readonly hitResult: 0 | 1 | 2
  readonly delta: number
  readonly blocked: boolean
  readonly guardBreak: boolean
} {
  const { world } = ctx
  const smash = world.smash
  if (!defender.alive || defender.respawnInvulnTimer > 0) {
    return { hitResult: 0, delta: 0, blocked: false, guardBreak: false }
  }
  const isPvpTraining = world.currentMap.id === PVP_ARENA_MAP_ID && world.pvp.phase === 'training'
  if (smash.arenaMode === 'koth' && (world.currentMap.id === KOTH_ARENA_MAP_ID || isPvpTraining)) {
    if (
      isPvpTraining &&
      !defender.isPlayer &&
      ctx.pvpAiHooks?.onBeforeTrainingHit?.(ctx, defender, defActor, mult, sourceKind, moveKey) ===
        true
    ) {
      return { hitResult: 0, delta: 0, blocked: true, guardBreak: false }
    }
    const kr = resolveKothHitOnActor(
      ctx,
      attackerSlot,
      atkHeroId,
      atkStats,
      atkCx,
      _atkActorForSp,
      defender,
      defActor,
      moveKey,
      mult,
      knockX,
      knockDir,
      launchY,
      sourceKind,
      forceCrit,
      hasGale,
      overrideIsAirSpike,
      overrideDodgeHeavy
    )
    if (isPvpTraining && kr.hitResult > 0) {
      ctx.pvpAiHooks?.onAfterTrainingHit?.(
        ctx,
        defender,
        defActor,
        moveKey,
        kr.dmg,
        kr.hitResult === 2,
        kr.killed
      )
    }
    return { hitResult: kr.hitResult, delta: kr.dmg, blocked: false, guardBreak: kr.killed }
  }

  const defCx = defActor.x + defActor.w * 0.5
  if (tryJustDodgeOnHit(world, defender, defActor)) {
    return { hitResult: 0, delta: 0, blocked: false, guardBreak: false }
  }
  if (defActor.invulnTimer > 0) {
    tryGrantDodgeHeavyOnInvulnHit(world, defActor)
    return { hitResult: 0, delta: 0, blocked: false, guardBreak: false }
  }

  const comboRes = evaluateSmashComboProtection(world, defender, defActor)
  const isAirSpike = overrideIsAirSpike || _atkActorForSp?.isAirSpike === true
  const isHeavy = isHeavyBreakerMove(
    moveKey,
    sourceKind,
    isAirSpike,
    overrideDodgeHeavy || _atkActorForSp?.dodgeHeavySwing === true
  )
  const elemMult = resolveSmashElementalReaction(
    world,
    attackerSlot,
    atkHeroId,
    _atkActorForSp,
    defender,
    defActor,
    moveKey
  )
  const inSuctionCoop =
    defender.suctionHoldTimer > 0 &&
    defender.suctionOwnerSlot >= 0 &&
    defender.suctionOwnerSlot !== attackerSlot
  const coopMult = inSuctionCoop ? SMASH_MATCH.COOP_SUCTION_MULT : 1
  if (inSuctionCoop) {
    addFloatingText(world, defCx, defActor.y - 44, '★ 合击!', 'sp')
  }

  const dmgRes = computePvpDamage(
    {
      heroId: atkHeroId,
      atk: atkStats.atk,
      crit: atkStats.crit,
      critMult: atkStats.critMult,
      atkCapBonus: atkStats.atkCapBonus
    },
    { heroId: defActor.heroId, def: defActor.def, critResist: defActor.critResist },
    mult * elemMult * coopMult,
    moveKey,
    forceCrit
  )

  const hadNoelleShield =
    defActor.heroId === 'noelle' &&
    ((defActor.heroRuntime as { readonly shieldTimer?: number } | undefined)?.shieldTimer ?? 0) >
      0
  const defHooks = getHeroKit(defActor.heroId).hooks
  defHooks.onIncomingHit?.(
    {
      world,
      player: defActor,
      enterAction: () => {},
      canCancel: () => false,
      playSfx: (k) => world.playSfx(k),
      floatText: (t, k, oy = -26) => addFloatingText(world, defCx, defActor.y + oy, t, k),
      recalcStats: () => {},
      getPlaybackScale: () => 1,
      isCombatBusy: () => false,
      hasSameMapPeers: () => false,
      spawnHeroProjectile: () => {},
      spawnHeroField: () => {},
      applyGaleSuction: () => {}
    },
    dmgRes.dmg,
    atkCx
  )
  const heavyBrokeShield = applyHeavyShieldBreakIfNoelle(
    world,
    defActor,
    dmgRes.dmg,
    hadNoelleShield,
    isHeavy
  )

  let crystalDmgMult = 1
  let crystalKnockMult = 1
  if (defender.crystalShield > 0 && defender.crystalShieldTimer > 0) {
    defender.crystalShield = 0
    defender.crystalShieldTimer = 0
    crystalDmgMult = SMASH_MATCH.CRYSTAL_DMG_REDUCE
    crystalKnockMult = SMASH_MATCH.CRYSTAL_KNOCK_REDUCE
    addFloatingText(world, defCx, defActor.y - 44, '◆ 结晶挡击!', 'loot')
  }
  const allyGuardDmgMult = defender.allyGuardTimer > 0 ? SMASH_MATCH.ALLY_GUARD_DMG_REDUCE : 1
  const allyGuardKnockMult = defender.allyGuardTimer > 0 ? SMASH_MATCH.ALLY_GUARD_KNOCK_REDUCE : 1

  const counterHit = isFighterCounterHitWindow(
    defActor.heroId,
    defActor.actionState,
    defActor.actionTime
  )
  const paceStage = smash.phase === 'fighting' ? getMatchPaceStage(smash.matchTimer) : 0
  const paceDmgMult = paceStage === 1 ? CONFIG.SMASH.ACCEL_MULT : paceStage === 2 ? 2.5 : 1
  const paceKnockMult = paceStage === 2 ? 1.85 : paceStage === 1 ? 1.22 : 1
  let delta = Math.max(
    1,
    Math.round(
      computeSmashKnockDelta(
        mult * elemMult * coopMult,
        sourceKind,
        dmgRes.isCrit,
        counterHit,
        hasGale,
        false,
        isMultiHit
      ) * paceDmgMult
    )
  )
  const multiAtkMult = evaluateMultiAttackerReduction(world, defender, attackerSlot)
  const nectarReduce = defender.nectarBuffTimer > 0 ? SMASH_MATCH.NECTAR_DMG_REDUCE : 1
  const totalDefReduce =
    nectarReduce * crystalDmgMult * allyGuardDmgMult * comboRes.dmgMult * multiAtkMult
  if (totalDefReduce < 1) {
    delta = Math.max(1, Math.round(delta * totalDefReduce))
  }

  let hpBreak = false
  if (world.currentMap.id === SMASH_ARENA_MAP_ID && smash.phase === 'fighting') {
    const smashHpDmg = Math.max(
      1,
      Math.round(dmgRes.dmg * paceDmgMult * (hasGale ? SMASH_MATCH.GALE_DMG_MULT : 1) * totalDefReduce)
    )
    defActor.hp = Math.max(0, defActor.hp - smashHpDmg)
    if (defActor.hp <= 0) {
      hpBreak = true
      defActor.hp = defActor.maxHp
      delta += SMASH_MATCH.HP_BREAK_BONUS_PCT
    }
  }

  if (counterHit && paceStage < 2) {
    world.hitstopTimer = Math.max(world.hitstopTimer, 0.085)
    world.shakeTimer = Math.max(world.shakeTimer, 0.12)
    world.shakeAmp = Math.max(world.shakeAmp, 4.8)
    addFloatingText(world, defCx, defActor.y - 44, '★ 破招!', 'crit')
  }

  defender.knockPct =
    paceStage === 2
      ? SMASH_MATCH.MAX_KNOCK_PCT
      : clamp(defender.knockPct + delta, 0, SMASH_MATCH.MAX_KNOCK_PCT)
  defender.maxKnockPct = Math.max(defender.maxKnockPct, defender.knockPct)
  defender.lastAttackerSlot = attackerSlot
  defender.lastHitTime = world.worldTime

  const launch = computeSmashLaunchVelocity(
    atkHeroId,
    defActor.heroId,
    moveKey,
    knockX * elemMult,
    launchY,
    sourceKind,
    defender.knockPct,
    hasGale
  )
  const suctionOwner = inSuctionCoop ? getFighterBySlot(smash, defender.suctionOwnerSlot) : undefined
  const suctionActor = suctionOwner !== undefined ? getFighterActor(world, suctionOwner) : undefined
  const keepInVortex = inSuctionCoop && suctionActor?.actionState === 'skill_hold'
  const windMatch =
    smash.arenaMode === 'smash' &&
    smash.eventTimer > 0 &&
    ((smash.eventKind === 'wind_left' && knockDir < 0) ||
      (smash.eventKind === 'wind_right' && knockDir > 0))
  const windKnockMult = windMatch ? SMASH_MATCH.WEATHER_WIND_KNOCK_MULT : 1
  const knockMult =
    (defHooks.getIncomingKnockMult?.(defActor) ?? 1) *
    nectarReduce *
    crystalKnockMult *
    allyGuardKnockMult *
    windKnockMult *
    paceKnockMult *
    (multiAtkMult < 1 ? 0.78 : 1) *
    (keepInVortex ? 0.25 : 1)
  const hasSuperArmor = !heavyBrokeShield && defHooks.isHurtSuperArmor?.(defActor) === true && !hpBreak

  if (isAirSpike && !defActor.grounded) {
    defActor.vx = knockDir * Math.min(launch.vx * knockMult, 220)
    defActor.vy = SMASH_MATCH.AIR_SPIKE_VY + defender.knockPct * 1.6
    defActor.grounded = false
    addFloatingText(world, defCx, defActor.y - 42, '▼ 陨击下砸!', 'crit')
  } else {
    defActor.vx = knockDir * launch.vx * knockMult
    if (launch.vy < 0 || hpBreak || (isAirSpike && defActor.grounded)) {
      const rawVy =
        isAirSpike && defActor.grounded
          ? -240
          : launch.vy < 0
            ? launch.vy * knockMult
            : -280
      defActor.vy = hpBreak ? Math.min(rawVy, -280) : rawVy
      defActor.grounded = false
    }
  }
  defActor.hurtBlinkTimer = CONFIG.PLAYER.HURT_BLINK_SEC
  if (comboRes.triggeredProtect) {
    applySmashComboProtectEscape(world, defActor, knockDir)
  } else {
    if (isAirSpike && !defActor.grounded) {
      defActor.vx = knockDir * Math.min(launch.vx * knockMult, 220)
      defActor.vy = SMASH_MATCH.AIR_SPIKE_VY + defender.knockPct * 1.6
      defActor.grounded = false
      addFloatingText(world, defCx, defActor.y - 42, '▼ 陨击下砸!', 'crit')
    } else {
      defActor.vx = knockDir * launch.vx * knockMult
      if (launch.vy < 0 || hpBreak || (isAirSpike && defActor.grounded)) {
        const rawVy =
          isAirSpike && defActor.grounded
            ? -240
            : launch.vy < 0
              ? launch.vy * knockMult * comboRes.launchVyMult
              : -280 * comboRes.launchVyMult
        defActor.vy = hpBreak ? Math.min(rawVy, -280) : rawVy
        defActor.grounded = false
      }
    }
    if (!hasSuperArmor) {
      const baseStun =
        moveKey === 'item_lance'
          ? Math.max(launch.hitstun, SMASH_MATCH.LANCE_STUN_SEC)
          : heavyBrokeShield
            ? Math.max(launch.hitstun, 1.0)
            : launch.hitstun
      const scaledStun = Math.max(0.12, baseStun * comboRes.stunMult)
      const isHardStun = hpBreak || heavyBrokeShield || moveKey === 'item_lance'
      enterFighterHurtState(defActor, hpBreak ? SMASH_MATCH.HP_BREAK_STUN_SEC : scaledStun, isHardStun)
      defActor.trailSamples.length = 0
      defHooks.onHurtInterrupt?.(
        {
          world,
          player: defActor,
          enterAction: () => {},
          canCancel: () => false,
          playSfx: (k) => world.playSfx(k),
          floatText: () => {},
          recalcStats: () => {},
          getPlaybackScale: () => 1,
          isCombatBusy: () => false,
          hasSameMapPeers: () => false,
          spawnHeroProjectile: () => {},
          spawnHeroField: () => {},
          applyGaleSuction: () => {}
        },
        false
      )
    }
  }

  world.playSfx(dmgRes.isCrit || counterHit || hpBreak ? 'hitCrit' : 'hitNormal')
  if (defender.isPlayer || attackerSlot === getLocalSmashFighter(smash)?.slot) {
    world.shakeAmp = Math.max(world.shakeAmp, hpBreak || defender.knockPct >= 120 ? 5.2 : 2.6)
    world.shakeTimer = Math.max(world.shakeTimer, 0.1)
  }

  const pctTag = hpBreak
    ? `✕ 血量击溃 +${delta}%!`
    : dmgRes.isCrit
      ? `暴击 +${delta}%!`
      : counterHit
        ? `破招 +${delta}%`
        : `+${delta}%`
  addFloatingText(
    world,
    defCx,
    defActor.y - 16,
    pctTag,
    hpBreak || dmgRes.isCrit || defender.knockPct >= 140 ? 'crit' : 'playerHit'
  )
  return { hitResult: dmgRes.isCrit ? 2 : 1, delta, blocked: false, guardBreak: hpBreak }
}

/**
 * 悬崖大乱斗统一受击结算（本地单机 + 多人联机分发）
 * 返回：0 = 未生效/未暴击，1 = 命中，2 = 暴击
 */
function applySmashHit(
  ctx: WorldContext,
  attackerSlot: number,
  defenderSlot: number,
  moveKey: string,
  mult: number,
  knockX: number,
  knockDir: 1 | -1,
  launchY: number,
  sourceKind: string,
  forceCrit = false,
  isMultiHit = false
): 0 | 1 | 2 {
  const { world } = ctx
  const smash = world.smash
  const isPvpTraining = world.currentMap.id === PVP_ARENA_MAP_ID && world.pvp.phase === 'training'
  if (smash.phase !== 'fighting' && !smash.prepSparring && !isPvpTraining) return 0
  if (attackerSlot === defenderSlot) return 0

  const attacker = getFighterBySlot(smash, attackerSlot)
  const defender = getFighterBySlot(smash, defenderSlot)
  if (attacker === undefined || defender === undefined || !defender.alive) return 0
  if (isSmashFriendly(smash, attacker, defender)) return 0
  if (defender.respawnInvulnTimer > 0) return 0

  const atkActor = getFighterActor(world, attacker)
  const defActorLocal = defender.isRemote ? undefined : getFighterActor(world, defender)

  // 1. 极限闪避反击增益（除道具外）
  const isItemAttack =
    moveKey === 'item_bomb' || moveKey === 'item_lance' || moveKey === 'item_gale'
  if (!isItemAttack && attacker.justDodgeCounterTimer > 0) {
    attacker.justDodgeCounterTimer = 0
    mult *= SMASH_MATCH.JUST_DODGE_COUNTER_MULT
    knockX *= 1.25
    forceCrit = true
    if (atkActor !== undefined) {
      addFloatingText(world, atkActor.x + atkActor.w * 0.5, atkActor.y - 38, '★ 闪避反击!', 'sp')
    }
  }

  // 2. 近战拼刀交互（仅非投射物、非大招、非道具近战）：重招压穿轻招，同级双向大幅震退并回能回体
  const isProjMove = isSmashProjectileMove(moveKey)
  if (
    !isMultiHit &&
    !isProjMove &&
    sourceKind !== 'ult' &&
    attacker.clashCdTimer <= 0 &&
    defender.clashCdTimer <= 0 &&
    atkActor !== undefined &&
    defActorLocal !== undefined
  ) {
    const dSt = defActorLocal.actionState
    if (isMeleeClashMove(dSt, defActorLocal.heroId)) {
      const defMove = getMoveDef(dSt, defActorLocal.heroId)
      const defU = defMove.duration > 0 ? defActorLocal.actionTime / defMove.duration : 1
      const atkCx = atkActor.x + atkActor.w * 0.5
      const defCx = defActorLocal.x + defActorLocal.w * 0.5
      if (
        defU >= 0.1 &&
        defU <= 0.58 &&
        Math.abs(atkCx - defCx) <= 155 &&
        Math.abs(atkActor.y + atkActor.h - (defActorLocal.y + defActorLocal.h)) <= 90
      ) {
        attacker.clashCdTimer = SMASH_MATCH.CLASH_CD_SEC
        defender.clashCdTimer = SMASH_MATCH.CLASH_CD_SEC
        const pushDir: 1 | -1 = atkCx <= defCx ? -1 : 1
        const midX = (atkCx + defCx) * 0.5
        const midY = (atkActor.y + defActorLocal.y + atkActor.h) * 0.5
        const atkDodgeHeavy = atkActor.dodgeHeavySwing === true
        const defDodgeHeavy = defActorLocal.dodgeHeavySwing === true
        const atkHeavy = isHeavyBreakerMove(
          moveKey,
          sourceKind,
          atkActor.isAirSpike === true,
          atkDodgeHeavy
        )
        const defSourceKind = defMove.category === 'skill' ? 'skill' : 'attack'
        const defHeavy = isHeavyBreakerMove(
          dSt,
          defSourceKind,
          defActorLocal.isAirSpike === true,
          defDodgeHeavy
        )

        if ((atkHeavy && !defHeavy) || (atkDodgeHeavy && !defDodgeHeavy)) {
          mult *= atkDodgeHeavy
            ? SMASH_MATCH.DODGE_HEAVY_CLASH_MULT
            : SMASH_MATCH.CLASH_HEAVY_WIN_MULT
          world.heroFields.push({
            kind: 'clash_spark',
            x: midX,
            y: midY,
            radius: 82,
            age: 0,
            maxAge: 0.36,
            ownerSlot: -1,
            healAccum: 0
          })
          world.hitstopTimer = Math.max(world.hitstopTimer, 0.11)
          world.shakeAmp = Math.max(world.shakeAmp, 6.0)
          world.shakeTimer = Math.max(world.shakeTimer, 0.16)
          addFloatingText(
            world,
            midX,
            midY - 38,
            atkDodgeHeavy ? '★ 闪避重击压刀!' : '★ 重击压刀!',
            'crit'
          )
          world.playSfx('hitCrit')
        } else if ((!atkHeavy && defHeavy) || (!atkDodgeHeavy && defDodgeHeavy)) {
          const recoilDur = SMASH_MATCH.CLASH_RECOIL_SEC + 0.06
          atkActor.vx = pushDir * (SMASH_MATCH.CLASH_PUSH_VX + 40)
          atkActor.vy = SMASH_MATCH.CLASH_PUSH_VY - 15
          atkActor.grounded = false
          atkActor.knockbackTimer = recoilDur
          atkActor.guardHitTimer = recoilDur
          atkActor.invulnTimer = Math.max(atkActor.invulnTimer, 0.12)
          atkActor.hurtBlinkTimer = 0.1
          atkActor.actionState = 'idle'
          atkActor.actionTime = 0
          atkActor.isAirSpike = false
          atkActor.dodgeHeavySwing = false
          atkActor.bufferedInput = ''
          atkActor.bufferTimer = 0
          defActorLocal.sp = Math.min(
            defActorLocal.maxSp,
            defActorLocal.sp + SMASH_MATCH.CLASH_SP_REWARD
          )
          world.heroFields.push({
            kind: 'clash_spark',
            x: midX,
            y: midY,
            radius: 86,
            age: 0,
            maxAge: 0.38,
            ownerSlot: -1,
            healAccum: 0
          })
          world.hitstopTimer = Math.max(world.hitstopTimer, 0.11)
          world.shakeAmp = Math.max(world.shakeAmp, 6.0)
          world.shakeTimer = Math.max(world.shakeTimer, 0.16)
          addFloatingText(world, midX, midY - 38, '✕ 弹刀震退!', 'playerHit')
          world.playSfx('hitCrit')
          return 0
        } else {
          atkActor.vx = pushDir * SMASH_MATCH.CLASH_PUSH_VX
          defActorLocal.vx = -pushDir * SMASH_MATCH.CLASH_PUSH_VX
          atkActor.vy = SMASH_MATCH.CLASH_PUSH_VY
          defActorLocal.vy = SMASH_MATCH.CLASH_PUSH_VY
          atkActor.grounded = false
          defActorLocal.grounded = false
          atkActor.knockbackTimer = SMASH_MATCH.CLASH_RECOIL_SEC
          defActorLocal.knockbackTimer = SMASH_MATCH.CLASH_RECOIL_SEC
          atkActor.guardHitTimer = SMASH_MATCH.CLASH_RECOIL_SEC
          defActorLocal.guardHitTimer = SMASH_MATCH.CLASH_RECOIL_SEC
          atkActor.invulnTimer = Math.max(atkActor.invulnTimer, SMASH_MATCH.CLASH_INVULN_SEC)
          defActorLocal.invulnTimer = Math.max(
            defActorLocal.invulnTimer,
            SMASH_MATCH.CLASH_INVULN_SEC
          )
          atkActor.hurtBlinkTimer = 0.1
          defActorLocal.hurtBlinkTimer = 0.1
          atkActor.actionState = 'idle'
          atkActor.actionTime = 0
          atkActor.isAirSpike = false
          atkActor.dodgeHeavySwing = false
          atkActor.bufferedInput = ''
          atkActor.bufferTimer = 0
          defActorLocal.actionState = 'idle'
          defActorLocal.actionTime = 0
          defActorLocal.isAirSpike = false
          defActorLocal.dodgeHeavySwing = false
          defActorLocal.bufferedInput = ''
          defActorLocal.bufferTimer = 0
          atkActor.sp = Math.min(atkActor.maxSp, atkActor.sp + SMASH_MATCH.CLASH_SP_REWARD)
          defActorLocal.sp = Math.min(
            defActorLocal.maxSp,
            defActorLocal.sp + SMASH_MATCH.CLASH_SP_REWARD
          )
          atkActor.stamina = Math.min(
            atkActor.maxStamina,
            atkActor.stamina + SMASH_MATCH.CLASH_STAMINA_REWARD
          )
          defActorLocal.stamina = Math.min(
            defActorLocal.maxStamina,
            defActorLocal.stamina + SMASH_MATCH.CLASH_STAMINA_REWARD
          )
          world.heroFields.push({
            kind: 'clash_spark',
            x: midX,
            y: midY,
            radius: 96,
            age: 0,
            maxAge: 0.42,
            ownerSlot: -1,
            healAccum: 0
          })
          world.hitstopTimer = Math.max(world.hitstopTimer, 0.13)
          world.shakeAmp = Math.max(world.shakeAmp, 7.2)
          world.shakeTimer = Math.max(world.shakeTimer, 0.18)
          addFloatingText(world, midX, midY - 38, '★ 拼刀震开!', 'sp')
          world.playSfx('hitCrit')
          return 0
        }
      }
    }
  }

  const atkStats =
    atkActor !== undefined
      ? {
          atk: atkActor.atk,
          crit: atkActor.crit,
          critMult: atkActor.critMult,
          atkCapBonus: atkActor.atkCapBonus
        }
      : (() => {
          const s = computeHeroStats(
            attacker.heroId,
            PVP_TEMPLATE.LEVEL,
            PVP_TEMPLATE.WEAPON_LV,
            PVP_TEMPLATE.ARMOR_LV
          )
          return { atk: s.atk, crit: s.crit, critMult: s.critMult, atkCapBonus: s.atkCapBonus }
        })()

  // 远端真人作为受击方：交由对方本地客户端裁决（盾防/闪避即时响应），再回执 sm_dmg；
  // 攻击方先在本地 0ms 乐观预测挑飞轨迹，消除 1 个 RTT 的起飞相位滞后
  if (defender.isRemote && defender.pid !== undefined) {
    if (attacker.isPlayer || (!attacker.isRemote && isSmashController(world))) {
      let hitSeq = 0
      if (attacker.isPlayer) {
        world.mp.nextHitSeq += 1
        hitSeq = world.mp.nextHitSeq
      }
      const payload =
        `${attackerSlot},${moveKey},${Math.round(mult * 100)},${Math.round(knockX)},${knockDir},` +
        `${Math.round(launchY)},${sourceKind},${forceCrit ? 1 : 0},${isMultiHit ? 1 : 0},` +
        `${Math.round(atkStats.atk)},${Math.round(atkStats.crit * 1000)},` +
        `${Math.round(atkStats.critMult * 100)},${Math.round(atkStats.atkCapBonus)},${attacker.heroId},${hitSeq},` +
        `${atkActor?.isAirSpike === true ? 1 : 0},${atkActor?.dodgeHeavySwing === true ? 1 : 0}`
      mpSendPvpPacket(ctx, defender.pid, 'sm_hit', payload, true)

      if (attacker.isPlayer) {
        const remote = findRemoteByPid(world, defender.pid)
        const likelyMeleeClash =
          remote !== undefined &&
          !isMultiHit &&
          !isProjMove &&
          sourceKind !== 'ult' &&
          attacker.clashCdTimer <= 0 &&
          defender.clashCdTimer <= 0 &&
          isMeleeClashMove(remote.actionState, remote.heroId)
        if (
          remote !== undefined &&
          !remote.dead &&
          defender.respawnInvulnTimer <= 0 &&
          !likelyMeleeClash &&
          !isFighterEscapeOrSuperState(remote.actionState, remote.pvpStatusTag, remote.heroId)
        ) {
          const isAirSpike = atkActor?.isAirSpike === true
          const crystalKnockMult =
            defender.crystalShield > 0 && defender.crystalShieldTimer > 0
              ? SMASH_MATCH.CRYSTAL_KNOCK_REDUCE
              : 1
          const allyGuardKnockMult =
            defender.allyGuardTimer > 0 ? SMASH_MATCH.ALLY_GUARD_KNOCK_REDUCE : 1
          const predKnockMult = crystalKnockMult * allyGuardKnockMult
          if (smash.arenaMode === 'koth') {
            const atkHeroId: HeroId =
              atkActor !== undefined && isHeroId(atkActor.heroId)
                ? atkActor.heroId
                : attacker.heroId
            const kSpeed = computePvpKnockSpeed(
              atkHeroId,
              moveKey,
              knockX,
              sourceKind,
              launchY,
              !remote.grounded
            )
            const kothVy = computePvpLaunchVy(atkHeroId, moveKey, launchY)
            const kothStun = computePvpHitstun(atkHeroId, moveKey, 0.24)
            let predVx = knockDir * kSpeed * predKnockMult
            let predVy = kothVy < 0 ? kothVy * predKnockMult : 0
            let applyVy = predVy < 0
            if (isAirSpike && !remote.grounded) {
              predVx = knockDir * Math.min(kSpeed * predKnockMult, 220)
              predVy = SMASH_MATCH.AIR_SPIKE_VY
              applyVy = true
            } else if (isAirSpike && remote.grounded) {
              predVy = -240
              applyVy = true
            }
            applyRemoteOptimisticPvpHit(
              world,
              remote,
              predVx,
              predVy,
              applyVy,
              false,
              0,
              kothStun,
              hitSeq
            )
          } else {
            const predDelta = computeSmashKnockDelta(
              mult,
              sourceKind,
              forceCrit,
              false,
              attacker.galeBuffTimer > 0,
              false,
              isMultiHit
            )
            const predPct = clamp(defender.knockPct + predDelta, 0, SMASH_MATCH.MAX_KNOCK_PCT)
            const atkHeroId: HeroId =
              atkActor !== undefined && isHeroId(atkActor.heroId)
                ? atkActor.heroId
                : attacker.heroId
            const launch = computeSmashLaunchVelocity(
              atkHeroId,
              remote.heroId,
              moveKey,
              knockX,
              launchY,
              sourceKind,
              predPct,
              attacker.galeBuffTimer > 0
            )
            let predVx = knockDir * launch.vx * predKnockMult
            let predVy = launch.vy * predKnockMult
            let applyVy = predVy < 0
            if (isAirSpike && !remote.grounded) {
              predVx = knockDir * Math.min(launch.vx * predKnockMult, 240)
              predVy = SMASH_MATCH.AIR_SPIKE_VY
              applyVy = true
            } else if (isAirSpike && remote.grounded) {
              predVy = Math.min(predVy, -320)
              applyVy = true
            }
            applyRemoteOptimisticPvpHit(
              world,
              remote,
              predVx,
              predVy,
              applyVy,
              false,
              0,
              launch.hitstun,
              hitSeq
            )
          }
          syncSmashProxies(ctx)
        }
      }
    }
    return 0
  }

  const defActor = getFighterActor(world, defender)
  if (defActor === undefined || atkActor === undefined) return 0
  const atkCx = atkActor.x + atkActor.w * 0.5
  const hasGale = attacker.galeBuffTimer > 0
  const atkHeroId: HeroId = isHeroId(atkActor.heroId) ? atkActor.heroId : attacker.heroId
  const res = resolveIncomingHitOnActor(
    ctx,
    attackerSlot,
    atkHeroId,
    atkStats,
    atkCx,
    atkActor,
    hasGale,
    defender,
    defActor,
    moveKey,
    mult,
    knockX,
    knockDir,
    launchY,
    sourceKind,
    forceCrit,
    isMultiHit
  )

  if (res.hitResult > 0 && smash.onlineMode && isMultiplayerActive(world)) {
    if (defender.isPlayer) {
      emitLocalSmashDmgAck(
        ctx,
        attacker.pid ?? 0,
        defenderSlot,
        attackerSlot,
        defender,
        res,
        defActor
      )
    } else if (isSmashController(world)) {
      smash.syncAccum = 99
    }
  }
  return res.hitResult
}

/** 玩家攻击命中 AI 或远端真人 smashTarget 代理（由 combat.ts damageMonster 转发） */
export function smashDamageProxy(
  ctx: WorldContext,
  mIdx: number,
  mult: number,
  knockX: number,
  knockDir: 1 | -1,
  launchY = 0,
  _hitstunSec = 0.3,
  sourceKind = 'attack',
  srcKey = '',
  forceCrit = false,
  isProjectile = false
): 0 | 1 | 2 {
  const { world } = ctx
  const m = world.monsters[mIdx]
  if (m === undefined || m.smashSlot === undefined) return 0
  const localFighter = getLocalSmashFighter(world.smash)
  if (localFighter === undefined) return 0
  const target = getFighterBySlot(world.smash, m.smashSlot)
  if (target === undefined) return 0
  // 远端真人的投射物交由对方本地 remoteVisualOnly 命中窗口裁决，避免重复命中
  if (isProjectile && target.isRemote) return 0

  const moveKey = srcKey !== '' ? srcKey : world.player.actionState
  const moveDef = getMoveDef(moveKey, world.player.heroId)
  const isMultiHit = isProjectile || moveDef.hits.length >= 3
  return applySmashHit(
    ctx,
    localFighter.slot,
    m.smashSlot,
    moveKey,
    mult,
    knockX,
    knockDir,
    launchY,
    sourceKind,
    forceCrit,
    isMultiHit
  )
}

/** 步进与检测 AI 发射的剑气波（命中除施法者外的所有参战者） */
export function smashCheckWaveHit(ctx: WorldContext, w: WaveEntity): void {
  const { world } = ctx
  const smash = world.smash
  const isPvpTraining = world.currentMap.id === PVP_ARENA_MAP_ID && world.pvp.phase === 'training'
  if ((smash.phase !== 'fighting' && !isPvpTraining) || w.smashOwnerSlot === undefined) return
  if (w.smashHitSlots === undefined) w.smashHitSlots = {}
  const owner = getFighterBySlot(smash, w.smashOwnerSlot)

  for (let i = 0; i < smash.fighters.length; i++) {
    const f = smash.fighters[i]
    if (f.slot === w.smashOwnerSlot || !f.alive || w.smashHitSlots[f.slot]) continue
    if (owner !== undefined && isSmashFriendly(smash, owner, f)) continue
    const fa = getFighterHitBox(world, f)
    if (fa === undefined) continue
    if (checkFighterWaveOverlap(w, fa)) {
      w.smashHitSlots[f.slot] = true
      w.hitsLeft = Math.max(0, w.hitsLeft - 1)
      applySmashHit(
        ctx,
        w.smashOwnerSlot,
        f.slot,
        'wave',
        w.mult,
        180,
        w.facing,
        -120,
        'skill',
        false,
        false
      )
      if (w.hitsLeft <= 0) break
    }
  }
}

function resolveRemoteOwnerStats(
  world: MapleWorld,
  ownerPid: number,
  heroId: HeroId
): {
  readonly atk: number
  readonly crit: number
  readonly critMult: number
  readonly atkCapBonus: number
} {
  const s = computeHeroStats(
    heroId,
    PVP_TEMPLATE.LEVEL,
    PVP_TEMPLATE.WEAPON_LV,
    PVP_TEMPLATE.ARMOR_LV
  )
  const r = findRemoteByPid(world, ownerPid)
  if (r !== undefined && isHeroId(r.heroId)) {
    const rs = computeHeroStats(
      r.heroId,
      PVP_TEMPLATE.LEVEL,
      PVP_TEMPLATE.WEAPON_LV,
      PVP_TEMPLATE.ARMOR_LV
    )
    return { atk: rs.atk, crit: rs.crit, critMult: rs.critMult, atkCapBonus: rs.atkCapBonus }
  }
  return { atk: s.atk, crit: s.crit, critMult: s.critMult, atkCapBonus: s.atkCapBonus }
}

/** 联机模式下检测远端真人发射的剑气波命中本地玩家 */
export function smashCheckRemoteWaveHit(ctx: WorldContext, w: WaveEntity): void {
  const { world } = ctx
  const smash = world.smash
  if ((smash.phase !== 'fighting' && !smash.prepSparring) || w.ownerPid === undefined) return
  const attacker = findFighterByPid(smash, w.ownerPid)
  const local = getLocalSmashFighter(smash)
  if (
    attacker === undefined ||
    local === undefined ||
    attacker.slot === local.slot ||
    !local.alive ||
    isSmashFriendly(smash, attacker, local)
  ) {
    return
  }
  const p = world.player
  if (!checkFighterWaveOverlap(w, p)) return
  w.pvpLocalHit = true
  const stats = resolveRemoteOwnerStats(world, w.ownerPid, attacker.heroId)
  const res = resolveIncomingHitOnActor(
    ctx,
    attacker.slot,
    attacker.heroId,
    stats,
    w.x + w.w * 0.5,
    undefined,
    attacker.galeBuffTimer > 0,
    local,
    p,
    'wave',
    w.mult,
    180,
    w.facing,
    -120,
    'skill',
    false,
    true
  )
  if (res.hitResult > 0 && isMultiplayerActive(world)) {
    emitLocalSmashDmgAck(ctx, w.ownerPid, local.slot, attacker.slot, local, res, p)
  }
}
/** 达达利亚断流施加 / 引爆结算（返回本次伤害/击飞倍率加成） */
export function smashTriggerRiptideOnSlot(
  ctx: WorldContext,
  targetSlot: number,
  applyRiptide: boolean,
  triggerRiptide: boolean,
  consumeRiptide: boolean,
  isBurst: boolean
): number {
  const { world } = ctx
  const f = getFighterBySlot(world.smash, targetSlot)
  if (f === undefined || !f.alive) return 1
  const box = getFighterHitBox(world, f)
  const hadRiptide = f.riptideTimer > 0
  if (applyRiptide) {
    f.riptideTimer = 10
    if (f.isPlayer) world.player.riptideTimer = 10
    else if (f.actor !== undefined) f.actor.riptideTimer = 10
  }
  if (!hadRiptide || !triggerRiptide) return 1
  if (consumeRiptide) {
    f.riptideTimer = 0
    if (f.isPlayer) world.player.riptideTimer = 0
    else if (f.actor !== undefined) f.actor.riptideTimer = 0
  }
  if (box !== undefined) {
    const cx = box.x + box.w * 0.5
    const cy = box.y + box.h * 0.5
    world.heroFields.push({
      kind: 'riptide_burst',
      x: cx,
      y: cy,
      radius: isBurst ? 78 : 54,
      age: 0,
      maxAge: 0.38,
      ownerSlot: -1,
      healAccum: 0
    })
    addFloatingText(world, cx, box.y - 26, isBurst ? '★ 断流爆!' : '✦ 断流·斩', 'crit')
  }
  return isBurst ? 1.45 : 1.24
}

/** 英雄投射物碰撞检测（弓箭 / 断流箭 / 迪卢克黎明火凤） */
export function smashCheckHeroProjectileHit(ctx: WorldContext, pr: HeroProjectileEntity): boolean {
  const { world } = ctx
  const smash = world.smash
  const ownerSlot = pr.smashOwnerSlot ?? getLocalSmashFighter(smash)?.slot ?? 0
  const owner = getFighterBySlot(smash, ownerSlot)
  const isMultiTick = pr.multiHitInterval !== undefined
  if (isMultiTick && pr.hitTick > 0) return false
  if (
    smash.arenaMode === 'koth' &&
    owner !== undefined &&
    hitKothPillarIfOverlap(world, owner.team, pr)
  ) {
    if (!isMultiTick && pr.kind !== 'burst_arrow') return true
  }
  let hitAny = false
  for (let i = 0; i < smash.fighters.length; i++) {
    const f = smash.fighters[i]
    if (f.slot === ownerSlot || !f.alive) continue
    if (owner !== undefined && isSmashFriendly(smash, owner, f)) continue
    if (!isMultiTick && pr.hitUids[f.slot]) continue
    const fa = getFighterHitBox(world, f)
    if (fa === undefined || !aabbOverlap(pr.x, pr.y, pr.w, pr.h, fa.x, fa.y, fa.w, fa.h)) continue
    pr.hitUids[f.slot] = true
    hitAny = true
    if (pr.kind === 'item_bomb') {
      smashExplodeItemBomb(ctx, ownerSlot, pr.x + pr.w * 0.5, pr.y + pr.h * 0.5)
      break
    }
    const fActor = getFighterActor(world, f)
    const isNoelleShielded =
      fActor !== undefined &&
      fActor.heroId === 'noelle' &&
      ((fActor.heroRuntime as { readonly shieldTimer?: number } | undefined)?.shieldTimer ?? 0) >
        0
    if (
      isNoelleShielded &&
      (pr.kind === 'hydro_arrow' || pr.kind === 'riptide_arrow' || pr.kind === 'item_lance')
    ) {
      applySmashHit(
        ctx,
        ownerSlot,
        f.slot,
        pr.kind,
        pr.mult * 0.35,
        pr.knockX * 0.35,
        pr.facing,
        pr.launchY * 0.35,
        'attack',
        false,
        false
      )
      addFloatingText(world, fa.x + fa.w * 0.5, fa.y - 28, '◆ 岩盾拦截', 'info')
      return true
    }
    const ripBonus =
      pr.applyRiptide === true || pr.triggerRiptide === true
        ? smashTriggerRiptideOnSlot(
            ctx,
            f.slot,
            pr.applyRiptide === true,
            pr.triggerRiptide === true,
            false,
            pr.kind === 'burst_arrow'
          )
        : 1
    applySmashHit(
      ctx,
      ownerSlot,
      f.slot,
      pr.kind,
      pr.mult * ripBonus,
      pr.knockX * ripBonus,
      pr.facing,
      pr.launchY,
      pr.kind === 'dawn_phoenix' || pr.kind === 'burst_arrow' ? 'ult' : 'attack',
      false,
      isMultiTick
    )
    if (!isMultiTick && pr.kind !== 'burst_arrow') break
  }
  if (hitAny && pr.spGain > 0 && owner !== undefined) {
    const oa = getFighterActor(world, owner)
    if (oa !== undefined) {
      const spPaceMult = getMatchPaceStage(smash.matchTimer) >= 1 ? CONFIG.SMASH.ACCEL_MULT : 1
      oa.sp = Math.min(oa.maxSp, oa.sp + Math.round(computeSmashHitSpGain(pr.spGain) * spPaceMult))
    }
  }
  if (hitAny && isMultiTick) pr.hitTick = pr.multiHitInterval ?? 0.14
  return hitAny && !isMultiTick && pr.kind !== 'burst_arrow'
}

export function resolveSmashAiMeleeHit(
  ctx: WorldContext,
  attacker: SmashFighterState,
  rect: DebugHitboxRect,
  hit: HitWindowDef,
  moveKey: string,
  sourceKind: string,
  mult: number
): boolean {
  const { world } = ctx
  const smash = world.smash
  const atkActor = attacker.actor
  if (atkActor === undefined) return false
  const atkCx = atkActor.x + atkActor.w * 0.5
  const move = getMoveDef(moveKey, atkActor.heroId)
  const isMulti = move.hits.length >= 3
  let hitAny = false
  let hitOutsideMain = false
  if (smash.arenaMode === 'koth') {
    hitKothPillarIfOverlap(world, attacker.team, rect)
  }

  for (let i = 0; i < smash.fighters.length; i++) {
    const f = smash.fighters[i]
    if (f.slot === attacker.slot || !f.alive) continue
    if (isSmashFriendly(smash, attacker, f)) continue
    const fa = getFighterHitBox(world, f)
    if (fa === undefined) continue
    if (aabbOverlap(rect.x, rect.y, rect.w, rect.h, fa.x, fa.y, fa.w, fa.h)) {
      hitAny = true
      const fcx = fa.x + fa.w * 0.5
      if (fcx < SMASH_MAIN_ISLAND.X0 + 40 || fcx > SMASH_MAIN_ISLAND.X1 - 40) {
        hitOutsideMain = true
      }
      let dir: 1 | -1 = hit.area === 'both' ? (fcx >= atkCx ? 1 : -1) : atkActor.facing
      let knockMag = hit.knockX
      if (hit.offsetX !== undefined && hit.knockX < 0) {
        const anchorX = atkCx + atkActor.facing * hit.offsetX
        dir = fcx >= anchorX ? -1 : 1
        knockMag = Math.abs(hit.knockX)
      }
      applySmashHit(
        ctx,
        attacker.slot,
        f.slot,
        moveKey,
        mult,
        knockMag,
        dir,
        hit.launchY,
        sourceKind,
        false,
        isMulti
      )
    }
  }
  if (hitAny && hitOutsideMain && smash.arenaMode === 'smash' && hit.sp > 0) {
    const extraSp = Math.max(1, Math.round(computeSmashHitSpGain(hit.sp) * 0.5))
    atkActor.sp = Math.min(atkActor.maxSp, atkActor.sp + extraSp)
  }
  return hitAny
}

function triggerFighterKo(ctx: WorldContext, f: SmashFighterState): void {
  const { world } = ctx
  const smash = world.smash
  const box = getFighterHitBox(world, f)
  if (!f.alive) return

  f.alive = false
  f.stocks = Math.max(0, f.stocks - 1)
  f.deaths += 1
  f.galeBuffTimer = 0
  f.nectarBuffTimer = 0
  f.heldOrb = ''
  f.elemAura = ''
  f.elemAuraTimer = 0
  f.crystalShield = 0
  f.crystalShieldTimer = 0
  f.allyGuardTimer = 0
  f.suctionHoldTimer = 0
  f.suctionOwnerSlot = -1
  f.justDodgeCounterTimer = 0
  f.justDodgeTriggered = false
  f.clashCdTimer = 0
  f.kothEjectCdTimer = 0
  f.wasInKothZone = false
  f.comboHitsTaken = 0
  f.comboResetTimer = 0
  f.comboProtectTimer = 0
  f.multiAttackerTimer = 0
  f.airRecoverCdTimer = 0
  f.respawnTimer = f.stocks > 0 ? SMASH_MATCH.RESPAWN_DELAY_SEC : 0
  if (f.stocks <= 0) {
    f.eliminatedOrder = smash.nextElimOrder
    smash.nextElimOrder += 1
  }

  let killer: SmashFighterState | undefined
  if (
    f.lastAttackerSlot >= 0 &&
    world.worldTime - f.lastHitTime <= SMASH_MATCH.KO_CREDIT_WINDOW_SEC
  ) {
    killer = getFighterBySlot(smash, f.lastAttackerSlot)
  }
  if (killer !== undefined && killer.slot !== f.slot) {
    killer.kos += 1
    if (
      f.slot === smash.leadSlot &&
      (killer.team === 'red' || killer.team === 'blue') &&
      killer.team !== f.team
    ) {
      for (let ti = 0; ti < smash.fighters.length; ti++) {
        const tf = smash.fighters[ti]
        if (!tf.alive || tf.team !== killer.team) continue
        const ta = getFighterActor(world, tf)
        if (ta !== undefined) {
          ta.sp = Math.min(ta.maxSp, ta.sp + SMASH_MATCH.LEAD_KO_TEAM_SP)
        }
      }
      smash.koBannerText = `★ 击破核心 ${f.name}! 全队+${SMASH_MATCH.LEAD_KO_TEAM_SP}能!`
    } else {
      smash.koBannerText = `${killer.name} 击飞 ${f.name}! KO +1`
    }
  } else {
    smash.koBannerText = `${f.name} 跌入深渊!`
  }
  smash.koBannerTimer = 2.6

  const fxX =
    box !== undefined
      ? clamp(box.x + box.w * 0.5, SMASH_BLAST.LEFT + 40, SMASH_BLAST.RIGHT - 40)
      : SMASH_MAIN_ISLAND.CENTER_X
  const fxY =
    box !== undefined
      ? clamp(box.y + box.h * 0.5, 40, SMASH_BLAST.BOTTOM - 40)
      : SMASH_MAIN_ISLAND.Y
  addFloatingText(world, fxX, fxY, 'KO!', 'crit')
  world.playSfx('hitCrit')
  world.shakeAmp = Math.max(world.shakeAmp, 6.5)
  world.shakeTimer = Math.max(world.shakeTimer, 0.22)

  // 隐藏受击代理到安全位置等待复活或淘汰
  if (!f.isPlayer) {
    const proxy = findProxyBySlot(world, f.slot)
    if (proxy !== undefined) {
      proxy.x = -9999
      proxy.y = -9999
    }
  }
  if (smash.onlineMode && isMultiplayerActive(world) && isSmashController(world)) {
    broadcastSmashState(ctx, true)
  }
}

function respawnFighter(world: MapleWorld, f: SmashFighterState): void {
  f.alive = true
  f.knockPct = getMatchPaceStage(world.smash.matchTimer) === 2 ? SMASH_MATCH.MAX_KNOCK_PCT : 0
  f.lastAttackerSlot = -1
  f.lastHitTime = -100
  f.outOfCombatHealAccum = 0
  f.guardStamina = SMASH_MATCH.GUARD_MAX_STAMINA
  f.guardBrokenTimer = 0
  f.dodgeChainCount = 0
  f.dodgeChainResetTimer = 0
  f.riptideTimer = 0
  f.elemAura = ''
  f.elemAuraTimer = 0
  f.crystalShield = 0
  f.crystalShieldTimer = 0
  f.allyGuardTimer = 0
  f.suctionHoldTimer = 0
  f.suctionOwnerSlot = -1
  f.justDodgeCounterTimer = 0
  f.justDodgeTriggered = false
  f.clashCdTimer = 0
  f.kothEjectCdTimer = 0
  f.wasInKothZone = false
  f.comboHitsTaken = 0
  f.comboResetTimer = 0
  f.comboProtectTimer = 0
  f.multiAttackerTimer = 0
  f.airRecoverCdTimer = 0
  f.heldOrb = ''
  f.nectarBuffTimer = 0
  f.respawnInvulnTimer = SMASH_MATCH.RESPAWN_INVULN_SEC

  const actor = getFighterActor(world, f)
  if (actor === undefined) return

  const offset = (f.slot - 1.5) * 90
  actor.x = SMASH_MAIN_ISLAND.CENTER_X + offset - actor.w * 0.5
  actor.y = SMASH_MATCH.RESPAWN_Y - actor.h
  actor.vx = 0
  actor.vy = 0
  actor.grounded = false
  actor.jumpsLeft = 2
  actor.knockbackTimer = 0
  actor.hardStun = false
  actor.dodgeHeavyTimer = 0
  actor.dodgeHeavySwing = false
  actor.invulnTimer = SMASH_MATCH.RESPAWN_INVULN_SEC
  actor.hp = actor.maxHp
  actor.stamina = STAMINA_CONFIG.MAX_STAMINA
  actor.staminaRegenDelay = 0
  actor.dodgeCd = 0
  actor.riptideTimer = 0
  actor.actionState = 'idle'
  actor.actionTime = 0
  actor.trailSamples.length = 0

  if (f.isPlayer) {
    world.prevPlayerX = actor.x
    world.prevPlayerY = actor.y
  }
  addFloatingText(world, actor.x + actor.w * 0.5, actor.y - 20, '★ 重生护盾', 'sp')
}

function spawnSmashOrb(smash: SmashState): void {
  if (smash.orbs.length >= SMASH_MATCH.MAX_ORBS) return
  const pts = smash.arenaMode === 'koth' ? KOTH_ORB_SPAWN_POINTS : ORB_SPAWN_POINTS
  const pt = pts[Math.floor(Math.random() * pts.length)]
  const roll = Math.random()
  const kind: SmashOrbKind =
    roll < 0.28 ? 'bomb' : roll < 0.54 ? 'lance' : roll < 0.78 ? 'gale' : 'nectar'
  smash.orbs.push({
    id: smash.nextOrbId,
    kind,
    x: pt.x,
    y: pt.y,
    radius: SMASH_MATCH.ORB_RADIUS,
    ttl: SMASH_MATCH.ORB_TTL_SEC,
    bobPhase: Math.random() * Math.PI * 2
  })
  smash.nextOrbId += 1
}

export function smashExplodeItemBomb(
  ctx: WorldContext,
  ownerSlot: number,
  bx: number,
  by: number
): void {
  const { world } = ctx
  const smash = world.smash
  const owner = getFighterBySlot(smash, ownerSlot)
  world.heroFields.push({
    kind: 'item_bomb_blast',
    x: bx,
    y: by,
    radius: SMASH_MATCH.BOMB_RADIUS,
    age: 0,
    maxAge: 0.42,
    ownerSlot: -1,
    healAccum: 0
  })
  addFloatingText(world, bx, by - 26, '✦ 炎弹轰爆!', 'crit')
  world.playSfx('hitCrit')
  world.shakeAmp = Math.max(world.shakeAmp, 8.2)
  world.shakeTimer = Math.max(world.shakeTimer, 0.2)

  for (let ti = 0; ti < smash.fighters.length; ti++) {
    const tf = smash.fighters[ti]
    if (tf.slot === ownerSlot || !tf.alive) continue
    if (owner !== undefined && isSmashFriendly(smash, owner, tf)) continue
    const tb = getFighterHitBox(world, tf)
    if (tb === undefined) continue
    const tcx = tb.x + tb.w * 0.5
    const tcy = tb.y + tb.h * 0.5
    const bdx = tcx - bx
    const bdy = tcy - by
    if (bdx * bdx + bdy * bdy <= SMASH_MATCH.BOMB_RADIUS * SMASH_MATCH.BOMB_RADIUS) {
      const dir: 1 | -1 = bdx >= 0 ? 1 : -1
      applySmashHit(ctx, ownerSlot, tf.slot, 'item_bomb', 2.8, 76, dir, -340, 'skill', false, false)
    }
  }
}

function executeHeldOrbActivation(
  ctx: WorldContext,
  f: SmashFighterState,
  kind: SmashOrbKind,
  fx: number,
  fy: number,
  facing: 1 | -1,
  remoteVisualOnly: boolean
): void {
  const { world } = ctx
  const smash = world.smash
  const actor = getFighterActor(world, f)

  if (kind === 'bomb') {
    world.playSfx('waveCast')
    world.heroProjectiles.push({
      kind: 'item_bomb',
      x: fx + facing * 14 - 14,
      y: fy - 14,
      vx: facing * 660,
      vy: -210,
      gravity: 780,
      w: 28,
      h: 28,
      facing,
      age: 0,
      maxAge: 1.4,
      mult: 2.8,
      spGain: 15,
      knockX: 76,
      launchY: -340,
      hitstun: 0.5,
      hitTick: 0,
      hitUids: {},
      remoteVisualOnly,
      ownerPid: f.pid ?? 0,
      smashOwnerSlot: f.slot
    })
    addFloatingText(world, fx, fy - 24, '✦ 投掷炎弹!', 'crit')
    return
  }

  if (kind === 'lance') {
    world.playSfx('waveCast')
    world.heroProjectiles.push({
      kind: 'item_lance',
      x: fx + facing * 16 - 24,
      y: fy - 10,
      vx: facing * SMASH_MATCH.LANCE_SPEED,
      vy: 0,
      gravity: 0,
      w: 48,
      h: 20,
      facing,
      age: 0,
      maxAge: 0.95,
      mult: 2.45,
      spGain: 25,
      knockX: 72,
      launchY: -260,
      hitstun: SMASH_MATCH.LANCE_STUN_SEC,
      hitTick: 0,
      hitUids: {},
      remoteVisualOnly,
      ownerPid: f.pid ?? 0,
      smashOwnerSlot: f.slot
    })
    addFloatingText(world, fx, fy - 24, '◈ 雷晶穿透!', 'sp')
    return
  }

  if (kind === 'gale') {
    f.galeBuffTimer = SMASH_MATCH.GALE_DURATION_SEC
    world.playSfx('doubleJump')
    world.heroFields.push({
      kind: 'item_gale_burst',
      x: fx,
      y: fy,
      radius: 170,
      age: 0,
      maxAge: 0.45,
      ownerSlot: -1,
      healAccum: 0
    })
    addFloatingText(world, fx, fy - 28, '★ 狂风超载 10s!', 'sp')
    if (!remoteVisualOnly) {
      if (actor !== undefined) {
        actor.sp = Math.min(actor.maxSp, actor.sp + SMASH_MATCH.GALE_ACTIVATE_SP_GAIN)
      }
      for (let ti = 0; ti < smash.fighters.length; ti++) {
        const tf = smash.fighters[ti]
        if (tf.slot === f.slot || !tf.alive || isSmashFriendly(smash, f, tf)) continue
        const tb = getFighterHitBox(world, tf)
        if (tb === undefined) continue
        const bdx = tb.x + tb.w * 0.5 - fx
        const bdy = tb.y + tb.h * 0.5 - fy
        if (bdx * bdx + bdy * bdy <= 170 * 170) {
          const dir: 1 | -1 = bdx >= 0 ? 1 : -1
          applySmashHit(
            ctx,
            f.slot,
            tf.slot,
            'item_gale',
            1.35,
            58,
            dir,
            -280,
            'skill',
            false,
            false
          )
        }
      }
    }
    return
  }

  // nectar: 圣泉宝瓶范围圣疗 + 4.5s 护体减伤
  f.nectarBuffTimer = SMASH_MATCH.NECTAR_BUFF_SEC
  world.playSfx('pickupStone')
  world.heroFields.push({
    kind: 'item_nectar_aura',
    x: fx,
    y: fy,
    radius: SMASH_MATCH.NECTAR_AURA_RADIUS,
    age: 0,
    maxAge: 0.55,
    ownerSlot: -1,
    healAccum: 0
  })
  if (smash.arenaMode === 'koth') {
    addFloatingText(world, fx, fy - 28, '◆ 圣泉齐愈 +45%HP!', 'loot')
  } else {
    addFloatingText(world, fx, fy - 28, '◆ 圣泉清零 -65%击飞!', 'loot')
  }
  if (!remoteVisualOnly) {
    if (smash.arenaMode !== 'koth') {
      f.knockPct = Math.max(0, f.knockPct - SMASH_MATCH.NECTAR_HEAL_PCT)
    }
    if (actor !== undefined) {
      const ratio =
        smash.arenaMode === 'koth'
          ? SMASH_MATCH.NECTAR_KOTH_HEAL_RATIO
          : SMASH_MATCH.NECTAR_HP_RATIO
      actor.hp = Math.min(actor.maxHp, actor.hp + Math.round(actor.maxHp * ratio))
      actor.sp = Math.min(actor.maxSp, actor.sp + SMASH_MATCH.NECTAR_SP_GAIN)
    }
    for (let ti = 0; ti < smash.fighters.length; ti++) {
      const tf = smash.fighters[ti]
      if (tf.slot === f.slot || !tf.alive || !isSmashFriendly(smash, f, tf)) continue
      const tb = getFighterHitBox(world, tf)
      if (tb === undefined) continue
      const bdx = tb.x + tb.w * 0.5 - fx
      const bdy = tb.y + tb.h * 0.5 - fy
      if (
        bdx * bdx + bdy * bdy <=
        SMASH_MATCH.NECTAR_AURA_RADIUS * SMASH_MATCH.NECTAR_AURA_RADIUS
      ) {
        tf.nectarBuffTimer = Math.max(tf.nectarBuffTimer, SMASH_MATCH.NECTAR_BUFF_SEC)
        const ta = getFighterActor(world, tf)
        if (ta !== undefined) {
          ta.hp = Math.min(
            ta.maxHp,
            ta.hp + Math.round(ta.maxHp * SMASH_MATCH.NECTAR_KOTH_HEAL_RATIO)
          )
          ta.sp = Math.min(ta.maxSp, ta.sp + SMASH_MATCH.NECTAR_ALLY_SP_GAIN)
        }
      }
    }
  }
}

export function tryUseHeldSmashOrb(ctx: WorldContext, fighter?: SmashFighterState): boolean {
  const { world } = ctx
  const smash = world.smash
  if (smash.phase !== 'fighting' && !smash.prepSparring) return false
  const f = fighter ?? getLocalSmashFighter(smash)
  if (f === undefined || !f.alive || f.heldOrb === '') return false
  const actor = getFighterActor(world, f)
  if (actor === undefined) return false

  const kind = f.heldOrb
  const fx = actor.x + actor.w * 0.5
  const fy = actor.y + actor.h * 0.45
  const facing = actor.facing

  if (smash.onlineMode && isMultiplayerActive(world)) {
    f.heldOrb = ''
    executeHeldOrbActivation(
      ctx,
      f,
      kind,
      fx,
      fy,
      facing,
      !isSmashController(world) && (kind === 'bomb' || kind === 'lance')
    )
    mpSendPvpPacket(
      ctx,
      0,
      'sm_use',
      `${f.slot},${kind},${Math.round(fx)},${Math.round(fy)},${facing}`,
      true
    )
    if (isSmashController(world)) broadcastSmashState(ctx, true)
    return true
  }

  f.heldOrb = ''
  executeHeldOrbActivation(ctx, f, kind, fx, fy, facing, false)
  return true
}

function applyOrbPickupToFighter(ctx: WorldContext, orbIdx: number, f: SmashFighterState): void {
  const { world } = ctx
  const smash = world.smash
  const orb = smash.orbs[orbIdx]
  if (orb === undefined) return
  if (orb.kind !== 'crystal' && f.heldOrb !== '') return
  smash.orbs.splice(orbIdx, 1)
  world.playSfx('pickupStone')

  const box = getFighterHitBox(world, f)
  const fx = box !== undefined ? box.x + box.w * 0.5 : orb.x
  const fy = box !== undefined ? box.y : orb.y
  if (orb.kind === 'crystal') {
    f.crystalShield = 1
    f.crystalShieldTimer = SMASH_MATCH.CRYSTAL_SHIELD_SEC
    addFloatingText(world, fx, fy - 22, '◆ 岩结晶护盾!', 'loot')
  } else {
    f.heldOrb = orb.kind
    const label = getSmashOrbLabel(orb.kind)
    const verb = f.isPlayer ? ` 按F${getSmashOrbShortVerb(orb.kind)}!` : '!'
    addFloatingText(
      world,
      fx,
      fy - 22,
      `${label}${verb}`,
      orb.kind === 'bomb' ? 'crit' : orb.kind === 'nectar' ? 'loot' : 'sp'
    )
  }
  if (smash.onlineMode && isMultiplayerActive(world) && isSmashController(world)) {
    broadcastSmashState(ctx, true)
  }
}

function isSmashMatchFinished(smash: SmashState, _checkTimer: boolean): boolean {
  if (smash.matchType === 'team') {
    let redWithStocks = 0
    let blueWithStocks = 0
    for (let i = 0; i < smash.fighters.length; i++) {
      const f = smash.fighters[i]
      if (f.stocks <= 0) continue
      if (f.team === 'red') redWithStocks += 1
      else if (f.team === 'blue') blueWithStocks += 1
    }
    return redWithStocks <= 0 || blueWithStocks <= 0
  }
  let withStocks = 0
  for (let i = 0; i < smash.fighters.length; i++) {
    if (smash.fighters[i].stocks > 0) withStocks += 1
  }
  return withStocks <= 1
}

function finishSmashMatch(ctx: WorldContext): void {
  const { world } = ctx
  const smash = world.smash
  smash.phase = 'match_end'
  smash.rulesOpen = false

  // 按 剩余命数 > 淘汰顺序(未淘汰最大) > KO数 > 低击飞值 排序决出胜者
  const sorted = [...smash.fighters].sort((a, b) => {
    if (a.stocks !== b.stocks) return b.stocks - a.stocks
    if (a.eliminatedOrder !== b.eliminatedOrder) {
      if (a.eliminatedOrder === 0) return -1
      if (b.eliminatedOrder === 0) return 1
      return b.eliminatedOrder - a.eliminatedOrder
    }
    if (a.kos !== b.kos) return b.kos - a.kos
    return a.knockPct - b.knockPct
  })
  const local = getLocalSmashFighter(smash)
  if (smash.matchType === 'team') {
    let redStocks = 0
    let blueStocks = 0
    let redKos = 0
    let blueKos = 0
    let redPctSum = 0
    let bluePctSum = 0
    let redCount = 0
    let blueCount = 0
    for (let i = 0; i < smash.fighters.length; i++) {
      const f = smash.fighters[i]
      if (f.team === 'red') {
        redStocks += f.stocks
        redKos += f.kos
        redPctSum += f.knockPct
        redCount += 1
      } else if (f.team === 'blue') {
        blueStocks += f.stocks
        blueKos += f.kos
        bluePctSum += f.knockPct
        blueCount += 1
      }
    }
    const redAvgPct = redCount > 0 ? redPctSum / redCount : 999
    const blueAvgPct = blueCount > 0 ? bluePctSum / blueCount : 999
    let winTeam: 'red' | 'blue' | '' = ''
    if (redStocks !== blueStocks) {
      winTeam = redStocks > blueStocks ? 'red' : 'blue'
    } else if (redKos !== blueKos) {
      winTeam = redKos > blueKos ? 'red' : 'blue'
    } else if (Math.abs(redAvgPct - blueAvgPct) > 0.5) {
      winTeam = redAvgPct < blueAvgPct ? 'red' : 'blue'
    }
    smash.winnerTeam = winTeam
    let mvpSlot = sorted[0]?.slot ?? 0
    if (winTeam !== '') {
      for (let i = 0; i < sorted.length; i++) {
        if (sorted[i].team === winTeam) {
          mvpSlot = sorted[i].slot
          break
        }
      }
    }
    smash.winnerSlot = mvpSlot
    world.playSfx(
      local !== undefined && smash.winnerTeam !== '' && local.team === smash.winnerTeam
        ? 'stageClear'
        : 'uiClick'
    )
  } else {
    smash.winnerTeam = ''
    smash.winnerSlot = sorted[0]?.slot ?? 0
    world.playSfx(local !== undefined && smash.winnerSlot === local.slot ? 'stageClear' : 'uiClick')
  }
  smash.returnLobbyTimer = 0
  if (smash.onlineMode && isMultiplayerActive(world) && isSmashController(world)) {
    broadcastSmashState(ctx, true)
  }
}

function triggerKothDeath(ctx: WorldContext, f: SmashFighterState): void {
  const { world } = ctx
  const smash = world.smash
  if (!f.alive) return
  f.alive = false
  f.deaths += 1
  f.respawnTimer =
    getMatchPaceStage(smash.matchTimer) === 2
      ? CONFIG.SMASH.SUDDEN_DEATH_KOTH_RESPAWN_SEC
      : KOTH_MATCH.RESPAWN_DELAY_SEC
  f.galeBuffTimer = 0
  f.nectarBuffTimer = 0
  f.heldOrb = ''
  f.elemAura = ''
  f.elemAuraTimer = 0
  f.crystalShield = 0
  f.crystalShieldTimer = 0
  f.allyGuardTimer = 0
  f.suctionHoldTimer = 0
  f.suctionOwnerSlot = -1
  f.justDodgeCounterTimer = 0
  f.justDodgeTriggered = false
  f.clashCdTimer = 0
  f.kothEjectCdTimer = 0
  f.wasInKothZone = false
  f.comboHitsTaken = 0
  f.comboResetTimer = 0
  f.comboProtectTimer = 0
  f.multiAttackerTimer = 0
  f.airRecoverCdTimer = 0

  let killer: SmashFighterState | undefined
  if (
    f.lastAttackerSlot >= 0 &&
    world.worldTime - f.lastHitTime <= SMASH_MATCH.KO_CREDIT_WINDOW_SEC
  ) {
    killer = getFighterBySlot(smash, f.lastAttackerSlot)
  }
  if (killer !== undefined && killer.slot !== f.slot) {
    killer.kills += 1
    killer.kos += 1
    if ((killer.team === 'red' || killer.team === 'blue') && killer.team !== f.team) {
      const paceStage = getMatchPaceStage(smash.matchTimer)
      const killScore =
        paceStage === 2
          ? KOTH_MATCH.KILL_BONUS_SCORE_SUDDEN
          : paceStage === 1
            ? KOTH_MATCH.KILL_BONUS_SCORE_ACCEL
            : KOTH_MATCH.KILL_BONUS_SCORE_NORMAL
      if (killer.team === 'red') {
        smash.koth.redScore = Math.min(KOTH_MATCH.TARGET_SCORE, smash.koth.redScore + killScore)
      } else {
        smash.koth.blueScore = Math.min(KOTH_MATCH.TARGET_SCORE, smash.koth.blueScore + killScore)
      }
      killer.capPoints += killScore
      const killerActor = getFighterActor(world, killer)
      if (killer.alive && killerActor !== undefined) {
        killerActor.sp = Math.min(killerActor.maxSp, killerActor.sp + KOTH_MATCH.KILL_SP_GAIN)
        addFloatingText(
          world,
          killerActor.x + killerActor.w * 0.5,
          killerActor.y - 26,
          `★ 击倒 +${killScore}分 +${KOTH_MATCH.KILL_SP_GAIN}能`,
          'sp'
        )
      }
      smash.koBannerText = `${killer.name} 击倒 ${f.name} (+${killScore}分)!`
    } else {
      smash.koBannerText = `${killer.name} 击倒 ${f.name}!`
    }
  } else {
    smash.koBannerText = `${f.name} 阵亡`
  }
  smash.koBannerTimer = 2.2
  if (!f.isPlayer) {
    const proxy = findProxyBySlot(world, f.slot)
    if (proxy !== undefined) {
      proxy.x = -9999
      proxy.y = -9999
    }
  }
  if (smash.onlineMode && isMultiplayerActive(world) && isSmashController(world)) {
    broadcastSmashState(ctx, true)
  }
}

function finishKothMatch(ctx: WorldContext): void {
  const { world } = ctx
  const smash = world.smash
  const k = smash.koth
  smash.phase = 'match_end'
  smash.rulesOpen = false
  let winTeam: 'red' | 'blue' | '' = ''
  if (Math.abs(k.redScore - k.blueScore) >= 0.5) {
    winTeam = k.redScore > k.blueScore ? 'red' : 'blue'
  }
  smash.winnerTeam = winTeam
  const sorted = [...smash.fighters].sort((a, b) => {
    if (a.capPoints !== b.capPoints) return b.capPoints - a.capPoints
    if (a.kills !== b.kills) return b.kills - a.kills
    return a.deaths - b.deaths
  })
  let mvpSlot = sorted[0]?.slot ?? 0
  if (winTeam !== '') {
    for (let i = 0; i < sorted.length; i++) {
      if (sorted[i].team === winTeam) {
        mvpSlot = sorted[i].slot
        break
      }
    }
  }
  smash.winnerSlot = mvpSlot
  const local = getLocalSmashFighter(smash)
  world.playSfx(
    local !== undefined && smash.winnerTeam !== '' && local.team === smash.winnerTeam
      ? 'stageClear'
      : 'uiClick'
  )
  smash.returnLobbyTimer = 0
  if (smash.onlineMode && isMultiplayerActive(world) && isSmashController(world)) {
    broadcastSmashState(ctx, true)
  }
}

export function stepLocalSpringAndOrbs(
  ctx: WorldContext,
  f: SmashFighterState,
  actor: PlayerState,
  isAuth: boolean
): void {
  const { world } = ctx
  const smash = world.smash
  const acx = actor.x + actor.w * 0.5
  const aFoot = actor.y + actor.h
  for (let si = 0; si < smash.springs.length; si++) {
    const sp = smash.springs[si]
    if (
      sp.cdTimer <= 0 &&
      actor.vy >= 0 &&
      Math.abs(acx - sp.x) <= sp.w * 0.5 &&
      Math.abs(aFoot - sp.y) <= 18
    ) {
      sp.cdTimer = SMASH_MATCH.SPRING_CD_SEC
      sp.flashTimer = 0.45
      actor.vy = SMASH_MATCH.SPRING_VY
      actor.grounded = false
      actor.jumpsLeft = 2
      world.playSfx('doubleJump')
      addFloatingText(world, acx, actor.y - 16, '▲ 苍风跃!', 'sp')
    }
  }

  const acy = actor.y + actor.h * 0.5
  for (let oi = smash.orbs.length - 1; oi >= 0; oi--) {
    const orb = smash.orbs[oi]
    if (orb.kind !== 'crystal' && f.heldOrb !== '') continue
    const dx = acx - orb.x
    const dy = acy - orb.y
    if (dx * dx + dy * dy <= (orb.radius + 26) * (orb.radius + 26)) {
      if (isAuth) {
        applyOrbPickupToFighter(ctx, oi, f)
        break
      } else if (!claimedOrbIds[orb.id]) {
        claimedOrbIds[orb.id] = true
        mpSendPvpPacket(
          ctx,
          getEffectiveSmashControllerPid(world),
          'sm_orb',
          `${orb.id},${f.slot}`,
          true
        )
        break
      }
    }
  }
}

export function stepFighterOutOfCombatHeal(
  world: MapleWorld,
  f: SmashFighterState,
  actor: PlayerState,
  dt: number
): void {
  const inPvpTraining = world.currentMap.id === PVP_ARENA_MAP_ID && world.pvp.phase === 'training'
  if (
    !f.alive ||
    (world.smash.phase !== 'fighting' && !inPvpTraining) ||
    actor.hp <= 0 ||
    actor.hp >= actor.maxHp ||
    world.worldTime - f.lastHitTime < SMASH_MATCH.OUT_OF_COMBAT_HEAL_DELAY_SEC
  ) {
    f.outOfCombatHealAccum = 0
    return
  }
  f.outOfCombatHealAccum += dt
  if (f.outOfCombatHealAccum < SMASH_MATCH.OUT_OF_COMBAT_HEAL_TICK_SEC) return
  f.outOfCombatHealAccum -= SMASH_MATCH.OUT_OF_COMBAT_HEAL_TICK_SEC
  const healAmt = Math.max(
    1,
    Math.round(
      actor.maxHp *
        SMASH_MATCH.OUT_OF_COMBAT_HEAL_RATIO_PER_SEC *
        SMASH_MATCH.OUT_OF_COMBAT_HEAL_TICK_SEC
    )
  )
  const prevHp = actor.hp
  actor.hp = Math.min(actor.maxHp, actor.hp + healAmt)
  const gained = Math.round(actor.hp - prevHp)
  if (gained > 0) {
    addFloatingText(world, actor.x + actor.w * 0.5, actor.y - 18, `+${gained}`, 'loot')
  }
}

export function stepLocalPlayerProtection(
  world: MapleWorld,
  pFighter: SmashFighterState | undefined,
  dt: number
): void {
  const player = world.player
  const inPvpTraining = world.currentMap.id === PVP_ARENA_MAP_ID && world.pvp.phase === 'training'
  if (world.smash.phase !== 'fighting' && !inPvpTraining) {
    player.hp = player.maxHp
  }
  if (pFighter !== undefined && pFighter.heldOrb === 'nectar') {
    player.sp = Math.min(player.maxSp, player.sp + SMASH_MATCH.NECTAR_HOLD_SP_PER_SEC * dt)
  }
  if (pFighter === undefined || !pFighter.isPlayer) return
  stepFighterOutOfCombatHeal(world, pFighter, player, dt)

  if (
    pFighter.respawnInvulnTimer > 0 &&
    isCombatBusy(player.actionState) &&
    player.actionState !== 'hurt'
  ) {
    pFighter.respawnInvulnTimer = 0
    player.invulnTimer = 0
  }
  if (pFighter.guardBrokenTimer > 0) {
    pFighter.guardBrokenTimer = Math.max(0, pFighter.guardBrokenTimer - dt)
    if (pFighter.guardBrokenTimer <= 0) {
      pFighter.guardStamina = SMASH_MATCH.GUARD_MAX_STAMINA
    }
  } else if (pFighter.guardRegenDelay > 0) {
    pFighter.guardRegenDelay = Math.max(0, pFighter.guardRegenDelay - dt)
  } else if (pFighter.guardStamina < SMASH_MATCH.GUARD_MAX_STAMINA) {
    pFighter.guardStamina = Math.min(
      SMASH_MATCH.GUARD_MAX_STAMINA,
      pFighter.guardStamina + SMASH_MATCH.GUARD_REGEN_PER_SEC * dt
    )
  }
  if (pFighter.dodgeChainResetTimer > 0) {
    pFighter.dodgeChainResetTimer = Math.max(0, pFighter.dodgeChainResetTimer - dt)
    if (pFighter.dodgeChainResetTimer <= 0) {
      pFighter.dodgeChainCount = 0
    }
  }
}

export function stepSmashFighterStatusTimers(
  f: SmashFighterState,
  actor: PlayerState | undefined,
  dt: number
): void {
  f.galeBuffTimer = Math.max(0, f.galeBuffTimer - dt)
  f.nectarBuffTimer = Math.max(0, f.nectarBuffTimer - dt)
  f.respawnInvulnTimer = Math.max(0, f.respawnInvulnTimer - dt)
  if (f.elemAuraTimer > 0) {
    f.elemAuraTimer = Math.max(0, f.elemAuraTimer - dt)
    if (f.elemAuraTimer <= 0) f.elemAura = ''
  }
  if (f.crystalShieldTimer > 0) {
    f.crystalShieldTimer = Math.max(0, f.crystalShieldTimer - dt)
    if (f.crystalShieldTimer <= 0) f.crystalShield = 0
  }
  f.allyGuardTimer = Math.max(0, f.allyGuardTimer - dt)
  if (f.suctionHoldTimer > 0) {
    f.suctionHoldTimer = Math.max(0, f.suctionHoldTimer - dt)
    if (f.suctionHoldTimer <= 0) f.suctionOwnerSlot = -1
  }
  f.justDodgeCounterTimer = Math.max(0, f.justDodgeCounterTimer - dt)
  f.clashCdTimer = Math.max(0, f.clashCdTimer - dt)
  f.kothEjectCdTimer = Math.max(0, f.kothEjectCdTimer - dt)
  f.comboProtectTimer = Math.max(0, f.comboProtectTimer - dt)
  f.multiAttackerTimer = Math.max(0, f.multiAttackerTimer - dt)
  f.airRecoverCdTimer = Math.max(0, f.airRecoverCdTimer - dt)
  if (f.comboResetTimer > 0) {
    if (
      actor !== undefined &&
      actor.grounded &&
      actor.actionState !== 'hurt' &&
      actor.knockbackTimer <= 0 &&
      f.comboResetTimer > 0.35
    ) {
      f.comboResetTimer = 0.35
    }
    f.comboResetTimer = Math.max(0, f.comboResetTimer - dt)
    if (f.comboResetTimer <= 0) {
      f.comboHitsTaken = 0
    }
  }
  if (actor !== undefined && actor.actionState !== 'dodge') {
    f.justDodgeTriggered = false
  }
}

function stepSmashWeatherAndLead(world: MapleWorld, smash: SmashState, dt: number): void {
  if (smash.eventWarnTimer > 0) {
    smash.eventWarnTimer = Math.max(0, smash.eventWarnTimer - dt)
    if (smash.eventWarnTimer <= 0) {
      if (smash.eventKind === 'island_drop') {
        smash.orbs.push(
          {
            id: smash.nextOrbId++,
            kind: 'gale',
            x: 560,
            y: 515,
            radius: SMASH_MATCH.ORB_RADIUS,
            ttl: SMASH_MATCH.ORB_TTL_SEC,
            bobPhase: 0
          },
          {
            id: smash.nextOrbId++,
            kind: 'bomb',
            x: 2000,
            y: 515,
            radius: SMASH_MATCH.ORB_RADIUS,
            ttl: SMASH_MATCH.ORB_TTL_SEC,
            bobPhase: 1.5
          }
        )
        smash.koBannerText = '★ 左右副岛秘宝已降临!'
        smash.koBannerTimer = 2.6
        smash.eventKind = ''
        smash.eventTimer = 0
        smash.eventCdTimer = SMASH_MATCH.WEATHER_INTERVAL_SEC
        world.playSfx('stageClear')
      } else {
        smash.eventTimer = SMASH_MATCH.WEATHER_DURATION_SEC
        smash.koBannerText =
          smash.eventKind === 'wind_left'
            ? '★ 强东风来袭 7s · 向左击飞×1.3!'
            : '★ 强西风来袭 7s · 向右击飞×1.3!'
        smash.koBannerTimer = 2.4
        world.playSfx('doubleJump')
      }
    }
  } else if (smash.eventTimer > 0) {
    smash.eventTimer = Math.max(0, smash.eventTimer - dt)
    if (smash.eventTimer <= 0) {
      smash.eventKind = ''
      smash.eventCdTimer = SMASH_MATCH.WEATHER_INTERVAL_SEC
    }
  } else {
    smash.eventCdTimer -= dt
    if (smash.eventCdTimer <= 0) {
      const r = Math.random()
      smash.eventKind = r < 0.35 ? 'wind_left' : r < 0.7 ? 'wind_right' : 'island_drop'
      smash.eventWarnTimer = SMASH_MATCH.WEATHER_WARN_SEC
      smash.koBannerText =
        smash.eventKind === 'island_drop'
          ? '★ 预警：左右副岛即将降临高能秘宝!'
          : smash.eventKind === 'wind_left'
            ? '★ 预警：强东风即将刮起 (向左强击飞)!'
            : '★ 预警：强西风即将刮起 (向右强击飞)!'
      smash.koBannerTimer = 2.8
      world.playSfx('uiClick')
    }
  }

  let redStocks = 0
  let blueStocks = 0
  for (let i = 0; i < smash.fighters.length; i++) {
    const f = smash.fighters[i]
    if (f.team === 'red') redStocks += f.stocks
    else if (f.team === 'blue') blueStocks += f.stocks
  }
  if (redStocks === blueStocks) {
    smash.leadSlot = -1
    return
  }
  const leadTeam = redStocks > blueStocks ? 'red' : 'blue'
  let bestSlot = -1
  let bestStocks = -1
  let bestKnock = 999
  for (let i = 0; i < smash.fighters.length; i++) {
    const f = smash.fighters[i]
    if (!f.alive || f.team !== leadTeam) continue
    if (f.stocks > bestStocks || (f.stocks === bestStocks && f.knockPct < bestKnock)) {
      bestStocks = f.stocks
      bestKnock = f.knockPct
      bestSlot = f.slot
    }
  }
  smash.leadSlot = bestSlot
}

function syncSmashPaceStageTransition(ctx: WorldContext, isKoth: boolean, isAuth: boolean): void {
  const { world } = ctx
  const smash = world.smash
  const nextStage = getMatchPaceStage(smash.matchTimer)
  if (nextStage <= smash.paceStage) return
  smash.paceStage = nextStage
  if (nextStage === 1) {
    smash.phaseBannerTitle = isKoth ? '★ 矿脉狂暴 ×1.5' : '★ 狂暴加速 ×1.5'
    smash.phaseBannerSub = isKoth
      ? '剩余 5:00 · 占点与伤害全面 ×1.5 · 破阵炮奖励提升!'
      : '剩余 5:00 · 伤害、击飞与回能 ×1.5 · 加速清场!'
    smash.phaseBannerTone = 'warn'
    smash.phaseBannerTimer = 4.0
    world.playSfx('stageClear')
  } else if (nextStage === 2) {
    smash.phaseBannerTitle = '★ 终局绝杀 · 一击必杀!'
    smash.phaseBannerSub = isKoth
      ? '任意命中一击即倒(复活8s) · 占点 ×3.0 · 先到100分获胜!'
      : '全员压至 1 命 · 受击 300% · 一击出界即淘汰!'
    smash.phaseBannerTone = 'danger'
    smash.phaseBannerTimer = 4.5
    world.playSfx('stageClear')
    world.shakeTimer = Math.max(world.shakeTimer, 0.3)
    world.shakeAmp = Math.max(world.shakeAmp, 9)
    if (!isKoth && isAuth) {
      for (let i = 0; i < smash.fighters.length; i++) {
        const f = smash.fighters[i]
        if (f.stocks > 0) {
          f.stocks = 1
          f.knockPct = SMASH_MATCH.MAX_KNOCK_PCT
          const actor = getFighterActor(world, f)
          if (f.alive && actor !== undefined) {
            addFloatingText(world, actor.x + actor.w * 0.5, actor.y - 36, '★ 终局1命 300%!', 'crit')
          }
        }
      }
      if (smash.onlineMode && isMultiplayerActive(world)) {
        broadcastSmashState(ctx, true)
      }
    }
  }
}

/** 每帧推进悬崖击飞大乱斗（由 world.ts stepWorld 调用） */
export function stepSmash(ctx: WorldContext, dt: number): void {
  const { world } = ctx
  const smash = world.smash
  const player = world.player
  const isOnline = isMultiplayerActive(world)
  const isAuth = !isOnline || isSmashController(world)

  if (world.currentMap.id === SMASH_PREP_MAP_ID) {
    if (!smash.onlineMode && isOnline) {
      smash.onlineMode = true
      smash.maxStocks = SMASH_MATCH.DEFAULT_STOCKS
      smash.prepSparring = false
      smash.prepCountdownTimer = 0
      smash.aiCount = 0
      syncSmashLobbyMembers(world)
      smash.totalSlots = clamp(smash.lobbyMembers.length, 2, 4) as 2 | 3 | 4
      sendLocalSmashSlot(ctx)
      if (isSmashController(world)) {
        startArenaMapRoll(ctx)
      } else {
        smash.phase = 'map_roll'
        smash.flowTimer = ARENA_MAP_ROLL_SEC
        mpSendPvpPacket(ctx, getEffectiveSmashControllerPid(world), 'sm_req', '1', true)
      }
      world.showToast('检测到其他玩家加入！正在抽取本局对战地图...', 'info', 3.0)
    }

    if (smash.phase === 'map_roll') {
      player.invulnTimer = Math.max(player.invulnTimer, 0.25)
      player.hp = player.maxHp
      smash.flowTimer = Math.max(0, smash.flowTimer - dt)
      if (isAuth && smash.flowTimer <= 0) {
        if (isOnline) {
          startOnlinePrepCountdown(ctx)
        } else {
          launchRolledArena(ctx)
        }
      }
      return
    }
    if (smash.phase === 'hero_pick') {
      player.invulnTimer = Math.max(player.invulnTimer, 0.25)
      player.hp = player.maxHp
      if (isOnline) syncSmashLobbyMembers(world)
      smash.flowTimer = Math.max(0, smash.flowTimer - dt)
      let allLocked = isOnline && smash.lobbyMembers.length >= 2
      if (allLocked) {
        for (let i = 0; i < smash.lobbyMembers.length; i++) {
          if (!smash.lobbyMembers[i].ready) {
            allLocked = false
            break
          }
        }
      }
      if (isAuth && (smash.flowTimer <= 0 || allLocked)) {
        launchRolledArena(ctx)
      }
      return
    }
    if (smash.onlineMode && smash.prepSparring) {
      if (smash.rulesOpen) {
        player.invulnTimer = Math.max(player.invulnTimer, 0.25)
        player.hp = player.maxHp
      }
      syncSmashPrepFighters(ctx)
      const pFighter = getLocalSmashFighter(smash)
      if (pFighter !== undefined) {
        stepLocalPlayerProtection(world, pFighter, dt)
        if (player.y > world.currentMap.height + 60) {
          pFighter.knockPct = 0
        }
      }
      if (isAuth) {
        smash.prepCountdownTimer = Math.max(0, smash.prepCountdownTimer - dt)
        smash.syncAccum += dt
        if (smash.syncAccum >= 0.5) {
          smash.syncAccum = 0
          mpSendPvpPacket(ctx, 0, 'sm_prep', `${Math.round(smash.prepCountdownTimer * 10)}`, false)
        }
        if (smash.prepCountdownTimer <= 0) {
          launchRolledArena(ctx)
          return
        }
      } else {
        smash.prepCountdownTimer = Math.max(0, smash.prepCountdownTimer - dt)
      }
    } else if (smash.phase === 'lobby') {
      player.invulnTimer = Math.max(player.invulnTimer, 0.25)
      player.hp = player.maxHp
    }
    return
  }

  if (!isArenaBattleMapId(world.currentMap.id)) return

  if (smash.phase === 'lobby' || smash.phase === 'match_end' || smash.rulesOpen) {
    player.invulnTimer = Math.max(player.invulnTimer, 0.25)
    player.hp = player.maxHp
    if (smash.phase === 'lobby' && isOnline) {
      const rosterChanged = syncSmashLobbyMembers(world)
      const humans = smash.lobbyMembers.length
      const nextTotal = clamp(humans, 2, 4) as 2 | 3 | 4
      const nextAi = 0 as const
      const changed = rosterChanged || nextTotal !== smash.totalSlots || nextAi !== smash.aiCount
      smash.totalSlots = nextTotal
      smash.aiCount = nextAi
      if (isAuth) {
        smash.syncAccum += dt
        if (changed || smash.syncAccum >= SMASH_CFG_SYNC_PERIOD_SEC) {
          smash.syncAccum = 0
          broadcastSmashConfig(ctx)
        }
        if (getSmashStartBlockReason(world) === '' && smash.lobbyMembers.length >= 2) {
          setupSmashMatch(ctx)
          return
        }
      }
    }
    return
  }

  if (smash.phase === 'countdown') {
    player.invulnTimer = Math.max(player.invulnTimer, 0.25)
    player.hp = player.maxHp
    syncSmashProxies(ctx)
    if (isAuth) {
      smash.countdownTimer = Math.max(0, smash.countdownTimer - dt)
      if (smash.countdownTimer <= 0) {
        smash.phase = 'fighting'
        world.playSfx('uiClick')
        addFloatingText(world, player.x + player.w * 0.5, player.y - 36, '★ 开战!', 'sp')
        broadcastSmashState(ctx, true)
      }
    } else {
      smash.countdownTimer = Math.max(0, smash.countdownTimer - dt)
    }
    return
  }

  if (smash.phase !== 'fighting') return

  smash.matchTimer = Math.max(0, smash.matchTimer - dt)
  if (smash.koBannerTimer > 0) {
    smash.koBannerTimer = Math.max(0, smash.koBannerTimer - dt)
  }
  if (smash.phaseBannerTimer > 0) {
    smash.phaseBannerTimer = Math.max(0, smash.phaseBannerTimer - dt)
  }

  for (let si = 0; si < smash.springs.length; si++) {
    const sp = smash.springs[si]
    sp.cdTimer = Math.max(0, sp.cdTimer - dt)
    sp.flashTimer = Math.max(0, sp.flashTimer - dt)
  }

  const isKoth = smash.arenaMode === 'koth' && world.currentMap.id === KOTH_ARENA_MAP_ID
  syncSmashPaceStageTransition(ctx, isKoth, isAuth)
  if (!isAuth && isKoth) {
    smash.koth.cannonBlastFxTimer = Math.max(0, smash.koth.cannonBlastFxTimer - dt)
  }

  if (isAuth) {
    smash.orbSpawnTimer -= dt
    if (smash.orbSpawnTimer <= 0) {
      smash.orbSpawnTimer = SMASH_MATCH.ORB_SPAWN_INTERVAL_SEC
      spawnSmashOrb(smash)
      broadcastSmashState(ctx, true)
    }
    for (let oi = smash.orbs.length - 1; oi >= 0; oi--) {
      smash.orbs[oi].ttl -= dt
      smash.orbs[oi].bobPhase += dt * 3.2
      if (smash.orbs[oi].ttl <= 0) {
        smash.orbs.splice(oi, 1)
      }
    }
  } else {
    for (let oi = 0; oi < smash.orbs.length; oi++) {
      smash.orbs[oi].bobPhase += dt * 3.2
    }
  }

  const pFighter = getLocalSmashFighter(smash)
  stepLocalPlayerProtection(world, pFighter, dt)

  if (!isAuth) {
    const windDir =
      !isKoth && smash.eventTimer > 0
        ? smash.eventKind === 'wind_left'
          ? -1
          : smash.eventKind === 'wind_right'
            ? 1
            : 0
        : 0
    for (let i = 0; i < smash.fighters.length; i++) {
      const f = smash.fighters[i]
      stepSmashFighterStatusTimers(f, f.isPlayer ? player : f.actor, dt)
      if (!f.alive && f.isPlayer) {
        if (isKoth) {
          const sp = getKothSpawnPos(f.team, 0)
          player.x = sp.x - player.w * 0.5
          player.y = sp.y - player.h
        } else {
          player.x = SMASH_MAIN_ISLAND.CENTER_X - player.w * 0.5
          player.y = f.stocks > 0 ? SMASH_MATCH.RESPAWN_Y - player.h : -300
        }
        player.vx = 0
        player.vy = 0
        player.invulnTimer = 0.25
      } else if (f.alive && f.isPlayer) {
        if (windDir !== 0 && !player.grounded && player.actionState !== 'hurt') {
          player.vx += windDir * SMASH_MATCH.WEATHER_WIND_PUSH_VX * dt
        }
        stepLocalSpringAndOrbs(ctx, f, player, false)
        if (isKoth) {
          if (player.hp <= 0) {
            f.alive = false
            mpSendPvpPacket(
              ctx,
              getEffectiveSmashControllerPid(world),
              'sm_ko',
              `${f.slot},${f.lastAttackerSlot}`,
              true
            )
          }
        } else {
          const cx = player.x + player.w * 0.5
          const cy = player.y + player.h * 0.5
          if (
            cx < SMASH_BLAST.LEFT ||
            cx > SMASH_BLAST.RIGHT ||
            player.y + player.h > SMASH_BLAST.BOTTOM ||
            cy < SMASH_BLAST.TOP
          ) {
            f.alive = false
            addFloatingText(
              world,
              clamp(cx, SMASH_BLAST.LEFT + 40, SMASH_BLAST.RIGHT - 40),
              clamp(cy, 40, SMASH_BLAST.BOTTOM - 40),
              'KO!',
              'crit'
            )
            world.playSfx('hitCrit')
            mpSendPvpPacket(
              ctx,
              getEffectiveSmashControllerPid(world),
              'sm_ko',
              `${f.slot},${f.lastAttackerSlot}`,
              true
            )
          }
        }
      }
    }
    syncSmashProxies(ctx)
    return
  }

  if (!isKoth) {
    stepSmashWeatherAndLead(world, smash, dt)
  }
  const windDir =
    !isKoth && smash.eventTimer > 0
      ? smash.eventKind === 'wind_left'
        ? -1
        : smash.eventKind === 'wind_right'
          ? 1
          : 0
      : 0

  let redRespawnIdx = 0
  let blueRespawnIdx = 0
  for (let i = 0; i < smash.fighters.length; i++) {
    const f = smash.fighters[i]
    const fActor = getFighterActor(world, f)
    stepSmashFighterStatusTimers(f, fActor, dt)
    const teamIdx = f.team === 'red' ? redRespawnIdx++ : f.team === 'blue' ? blueRespawnIdx++ : i

    if (!f.alive) {
      if (isKoth || f.stocks > 0) {
        if (f.isPlayer) {
          if (isKoth) {
            const sp = getKothSpawnPos(f.team, teamIdx)
            player.x = sp.x - player.w * 0.5
            player.y = sp.y - player.h
          } else {
            player.x = SMASH_MAIN_ISLAND.CENTER_X - player.w * 0.5
            player.y = SMASH_MATCH.RESPAWN_Y - player.h
          }
          player.vx = 0
          player.vy = 0
          player.invulnTimer = 0.25
        }
        f.respawnTimer = Math.max(0, f.respawnTimer - dt)
        if (f.respawnTimer <= 0) {
          if (isKoth) respawnKothFighter(world, f, teamIdx)
          else respawnFighter(world, f)
          if (isOnline) broadcastSmashState(ctx, true)
        }
      } else if (f.isPlayer) {
        player.x = SMASH_MAIN_ISLAND.CENTER_X - player.w * 0.5
        player.y = -300
        player.vx = 0
        player.vy = 0
        player.invulnTimer = 0.25
      }
      continue
    }

    if (f.isRemote) {
      continue
    }

    const actor = getFighterActor(world, f)
    if (actor === undefined) continue
    if (f.riptideTimer > 0) f.riptideTimer = Math.max(0, f.riptideTimer - dt)
    actor.riptideTimer = f.riptideTimer

    if (!f.isPlayer) {
      if (f.heldOrb === 'nectar') {
        actor.sp = Math.min(actor.maxSp, actor.sp + SMASH_MATCH.NECTAR_HOLD_SP_PER_SEC * dt)
      }
      stepFighterOutOfCombatHeal(world, f, actor, dt)
      if (actor.dodgeCd > 0) actor.dodgeCd = Math.max(0, actor.dodgeCd - dt)
      if (actor.staminaRegenDelay > 0) {
        actor.staminaRegenDelay = Math.max(0, actor.staminaRegenDelay - dt)
      } else if (actor.stamina < actor.maxStamina) {
        actor.stamina = Math.min(
          actor.maxStamina,
          actor.stamina + STAMINA_CONFIG.REGEN_PER_SEC * dt
        )
      }
      stepSmashAiFighter(
        ctx,
        smash,
        f,
        dt,
        (atkF, rect, hit, moveKey, sourceKind, mult) =>
          resolveSmashAiMeleeHit(ctx, atkF, rect, hit, moveKey, sourceKind, mult),
        (orbUser) => {
          tryUseHeldSmashOrb(ctx, orbUser)
        }
      )
    }

    if (windDir !== 0 && !actor.grounded && actor.actionState !== 'hurt') {
      actor.vx += windDir * SMASH_MATCH.WEATHER_WIND_PUSH_VX * dt
    }

    stepLocalSpringAndOrbs(ctx, f, actor, true)

    if (isKoth) {
      if (actor.hp <= 0) {
        triggerKothDeath(ctx, f)
      }
    } else {
      const centerX = actor.x + actor.w * 0.5
      const centerY = actor.y + actor.h * 0.5
      if (
        centerX < SMASH_BLAST.LEFT ||
        centerX > SMASH_BLAST.RIGHT ||
        actor.y + actor.h > SMASH_BLAST.BOTTOM ||
        centerY < SMASH_BLAST.TOP
      ) {
        triggerFighterKo(ctx, f)
      }
    }
  }

  syncSmashProxies(ctx)

  if (isKoth) {
    const kothDone = stepKothZonesAndScore(
      world,
      smash,
      dt,
      (f) => getFighterHitBox(world, f),
      (f) => getFighterActor(world, f),
      (f) => triggerKothDeath(ctx, f)
    )
    if (kothDone) {
      finishKothMatch(ctx)
      return
    }
  } else if (isSmashMatchFinished(smash, true)) {
    finishSmashMatch(ctx)
    return
  }

  if (isOnline) {
    smash.syncAccum += dt
    if (smash.syncAccum >= SMASH_STATE_SYNC_PERIOD_SEC) {
      smash.syncAccum = 0
      broadcastSmashState(ctx, false)
    }
  }
}

function toSmashPhase(raw: string | undefined): SmashPhase {
  if (
    raw === 'lobby' ||
    raw === 'map_roll' ||
    raw === 'hero_pick' ||
    raw === 'countdown' ||
    raw === 'fighting' ||
    raw === 'match_end'
  ) {
    return raw
  }
  return 'lobby'
}

function toSmashDifficulty(raw: string | undefined): SmashDifficulty {
  return raw === 'master' ? 'master' : 'entry'
}

function toSmashOrbKind(raw: string | undefined): SmashOrbKind {
  if (raw === 'bomb' || raw === 'lance' || raw === 'gale' || raw === 'crystal') return raw
  return 'nectar'
}

function toHeldSmashOrb(raw: string | undefined): SmashOrbKind | '' {
  if (raw === 'bomb' || raw === 'lance' || raw === 'gale' || raw === 'nectar') return raw
  return ''
}

/** 处理悬崖击飞大乱斗联机协议 `sm_*` */
export function handleIncomingSmashPacket(
  ctx: WorldContext,
  fromPid: number,
  kind: string,
  data: string
): void {
  const { world } = ctx
  const smash = world.smash
  if (!isArenaBattleMapId(world.currentMap.id) && world.currentMap.id !== SMASH_PREP_MAP_ID) {
    return
  }

  if (kind === 'sm_prep') {
    if (!isSmashController(world) && world.currentMap.id === SMASH_PREP_MAP_ID) {
      const rem = clamp(toNum(data, 300) / 10, 0, SMASH_PREP_COUNTDOWN_SEC)
      smash.prepCountdownTimer = rem
      if (rem > 0 && smash.phase !== 'none') {
        smash.phase = 'none'
        smash.prepSparring = true
        syncSmashPrepFighters(ctx)
      }
    }
    return
  }

  if (kind === 'sm_flow') {
    if (isSmashController(world) || world.currentMap.id !== SMASH_PREP_MAP_ID) return
    const segs = splitParts(data, '|')
    if (segs.length < 5) return
    smash.phase = toSmashPhase(segs[0])
    smash.selectedMapId = isArenaBattleMapId(segs[1]) ? segs[1] : SMASH_ARENA_MAP_ID
    smash.arenaMode = segs[2] === 'koth' ? 'koth' : 'smash'
    smash.matchType = segs[3] === 'team' || segs[3] === 'ffa' ? 'team' : 'team'
    smash.flowTimer = Math.max(0, toNum(segs[4], 0) / 100)
    smash.prepSparring = smash.phase === 'none'
    if (smash.prepSparring) {
      syncSmashPrepFighters(ctx)
    }
    const rawMembers = (segs[5] ?? '') !== '' ? splitParts(segs[5], ';') : []
    if (rawMembers.length > 0) {
      const parsed: SmashLobbyMember[] = []
      for (let i = 0; i < rawMembers.length; i++) {
        const mf = splitParts(rawMembers[i], ',')
        const pid = Math.round(toNum(mf[0], 0))
        if (pid <= 0) continue
        parsed.push({
          pid,
          name: getArenaPeerDisplayName(world, pid),
          heroId: isHeroId(mf[3]) ? mf[3] : 'tartaglia',
          slot: normalizeArenaTeamSlot(mf[1], smash.matchType, false),
          ready: toNum(mf[2], 0) > 0
        })
      }
      if (parsed.length > 0) smash.lobbyMembers = parsed
    }
    return
  }

  if (kind === 'sm_go') {
    if (world.currentMap.id === SMASH_PREP_MAP_ID) {
      const parts = splitParts(data, ',')
      const instId = Math.round(toNum(parts[0], world.mp.instanceId))
      const targetMap = isArenaBattleMapId(parts[1]) ? parts[1] : SMASH_ARENA_MAP_ID
      const resolvedInstId = instId > 0 ? instId : world.mp.instanceId
      for (let i = 0; i < world.mp.remotes.length; i++) {
        const r = world.mp.remotes[i]
        if (
          r.pid === fromPid ||
          findSmashLobbyMember(smash, r.pid) !== undefined ||
          r.mapId === SMASH_PREP_MAP_ID
        ) {
          r.mapId = targetMap
          r.instanceId = resolvedInstId
        }
      }
      smash.onlineMode = true
      smash.prepSparring = true
      smash.selectedMapId = targetMap
      smash.arenaMode = targetMap === KOTH_ARENA_MAP_ID ? 'koth' : 'smash'
      const sx = targetMap === KOTH_ARENA_MAP_ID ? 1200 : SMASH_MAIN_ISLAND.CENTER_X
      const sy = targetMap === KOTH_ARENA_MAP_ID ? KOTH_MATCH.SPAWN_Y : SMASH_MAIN_ISLAND.Y
      ctx.requestMapLoad?.(targetMap, sx, sy, instId > 0 ? instId : undefined)
    }
    return
  }

  if (kind === 'sm_ret_prep') {
    if (isArenaBattleMapId(world.currentMap.id)) {
      ctx.requestMapLoad?.(SMASH_PREP_MAP_ID, 800, 560)
    }
    return
  }

  if (kind === 'sm_req') {
    if (!isSmashController(world)) return
    if (world.currentMap.id === SMASH_PREP_MAP_ID) {
      if (smash.phase === 'map_roll' || smash.phase === 'hero_pick') {
        broadcastSmashFlow(ctx)
      } else if (smash.prepSparring) {
        syncSmashLobbyMembers(world)
        broadcastSmashConfig(ctx)
        mpSendPvpPacket(ctx, fromPid, 'sm_prep', `${Math.round(smash.prepCountdownTimer * 10)}`, true)
      } else {
        syncSmashLobbyMembers(world)
        broadcastSmashConfig(ctx)
      }
      return
    }
    if (smash.phase === 'lobby') {
      syncSmashLobbyMembers(world)
      broadcastSmashConfig(ctx)
    } else {
      broadcastSmashState(ctx, true)
    }
    return
  }

  if (kind === 'sm_slot') {
    const f = splitParts(data, ',')
    const hid: HeroId = isHeroId(f[2]) ? f[2] : 'tartaglia'
    const slot = normalizeArenaTeamSlot(f[0], smash.matchType, false)
    const ready = toNum(f[1], 0) > 0
    syncSmashLobbyMembers(world)
    let m = findSmashLobbyMember(smash, fromPid)
    if (m === undefined) {
      let safeSlot = slot
      if (smash.matchType === 'team') {
        let sameCount = 0
        for (let i = 0; i < smash.lobbyMembers.length; i++) {
          if (smash.lobbyMembers[i].slot === safeSlot) sameCount += 1
        }
        if (sameCount >= MAX_ARENA_TEAM_MEMBERS) {
          safeSlot = safeSlot === 'red' ? 'blue' : 'red'
        }
      }
      m = {
        pid: fromPid,
        name: getArenaPeerDisplayName(world, fromPid),
        heroId: hid,
        slot: safeSlot,
        ready
      }
      smash.lobbyMembers.push(m)
      smash.lobbyMembers.sort((a, b) => a.pid - b.pid)
    } else {
      m.heroId = hid
      if (smash.phase === 'lobby' || smash.phase === 'hero_pick') {
        let canSwitchSlot = true
        if (smash.matchType === 'team' && m.slot !== slot) {
          let otherCount = 0
          for (let i = 0; i < smash.lobbyMembers.length; i++) {
            const lm = smash.lobbyMembers[i]
            if (lm.pid !== fromPid && lm.slot === slot) otherCount += 1
          }
          if (otherCount >= MAX_ARENA_TEAM_MEMBERS) {
            canSwitchSlot = false
          }
        }
        if (canSwitchSlot) {
          m.slot = slot
        }
        m.ready = ready
      }
    }
    if (isSmashController(world)) {
      if (smash.phase === 'lobby') broadcastSmashConfig(ctx)
      else if (smash.phase === 'hero_pick') broadcastSmashFlow(ctx)
    }
    return
  }

  if (kind === 'sm_cfg') {
    if (isSmashController(world) || smash.phase !== 'lobby') return
    const segs = splitParts(data, '|')
    if (segs.length >= 5) {
      const stocks = toNum(segs[1], 3) === 5 ? 5 : 3
      const diff = toSmashDifficulty(segs[2])
      const invPid = Math.round(toNum(segs[3], smash.inviterPid))
      const nextType: PvpMatchType = segs[4] === 'team' || segs[4] === 'ffa' ? 'team' : 'team'
      smash.maxStocks = stocks
      smash.difficulty = diff
      if (invPid > 0) smash.inviterPid = invPid
      smash.matchType = nextType
      const rawMembers = (segs[5] ?? '') !== '' ? splitParts(segs[5], ';') : []
      const parsed: SmashLobbyMember[] = []
      for (let i = 0; i < rawMembers.length; i++) {
        const mf = splitParts(rawMembers[i], ',')
        const pid = Math.round(toNum(mf[0], 0))
        if (pid <= 0) continue
        const hid: HeroId = isHeroId(mf[3]) ? mf[3] : 'tartaglia'
        parsed.push({
          pid,
          name: getArenaPeerDisplayName(world, pid),
          heroId: hid,
          slot: normalizeArenaTeamSlot(mf[1], nextType, false),
          ready: toNum(mf[2], 0) > 0
        })
      }
      if (parsed.length > 0) {
        smash.lobbyMembers = parsed
      } else {
        syncSmashLobbyMembers(world)
      }
      const humans =
        smash.lobbyMembers.length > 0 ? smash.lobbyMembers.length : getSmashHumanPids(world).length
      smash.totalSlots = clamp(humans, 2, 4) as 2 | 3 | 4
      smash.aiCount = 0
    } else {
      const f = splitParts(data, ',')
      const stocks = toNum(f[1], 3) === 5 ? 5 : 3
      const diff = toSmashDifficulty(f[2])
      const invPid = Math.round(toNum(f[3], smash.inviterPid))
      const humans = getSmashHumanPids(world).length
      smash.totalSlots = clamp(humans, 2, 4) as 2 | 3 | 4
      smash.aiCount = 0
      smash.maxStocks = stocks
      smash.difficulty = diff
      if (invPid > 0) smash.inviterPid = invPid
    }
    return
  }

  if (kind === 'sm_ret') {
    if (isSmashController(world) && smash.phase === 'match_end') {
      returnToSmashLobby(ctx)
    }
    return
  }

  if (kind === 'sm_st') {
    if (isSmashController(world)) return
    const segs = splitParts(data, '|')
    if (segs.length < 11) return
    const nextPhase = toSmashPhase(segs[0])
    const prevPhase = smash.phase
    const prevLocalAlive = getLocalSmashFighter(smash)?.alive ?? false
    const prevBanner = smash.koBannerText

    const timerVal = Math.max(0, toNum(segs[1], 0) / 100)
    if (nextPhase === 'match_end') {
      smash.returnLobbyTimer = timerVal
    } else {
      smash.countdownTimer = timerVal
    }
    smash.matchTimer = Math.max(0, toNum(segs[2], 12000) / 100)
    smash.winnerSlot = Math.round(toNum(segs[3], -1))
    smash.totalSlots = clamp(Math.round(toNum(segs[4], smash.totalSlots)), 2, 4) as 2 | 3 | 4
    smash.maxStocks = toNum(segs[5], 3) === 5 ? 5 : 3
    smash.difficulty = toSmashDifficulty(segs[6])
    const invPid = Math.round(toNum(segs[7], smash.inviterPid))
    if (invPid > 0) smash.inviterPid = invPid
    const nextBanner = segs[8] ?? ''
    if (nextBanner !== '' && nextBanner !== prevBanner) {
      smash.koBannerText = nextBanner
      smash.koBannerTimer = 2.6
    }
    if (segs.length >= 12) {
      smash.matchType = segs[11] === 'team' || segs[11] === 'ffa' ? 'team' : 'team'
    }
    if (segs.length >= 13) {
      smash.winnerTeam = segs[12] === 'red' || segs[12] === 'blue' ? segs[12] : ''
    } else if (nextPhase !== 'match_end') {
      smash.winnerTeam = ''
    }
    if (segs.length >= 16) {
      smash.arenaMode = segs[13] === 'koth' ? 'koth' : 'smash'
      smash.selectedMapId = isArenaBattleMapId(segs[14]) ? segs[14] : smash.selectedMapId
      const kf = splitParts(segs[15] ?? '', ',')
      if (kf.length >= 8) {
        smash.koth.redScore = clamp(toNum(kf[0], 0) / 10, 0, KOTH_MATCH.TARGET_SCORE)
        smash.koth.blueScore = clamp(toNum(kf[1], 0) / 10, 0, KOTH_MATCH.TARGET_SCORE)
        smash.koth.activeZoneIdx = clamp(Math.round(toNum(kf[2], 1)), 0, 2) as 0 | 1 | 2
        smash.koth.nextZoneIdx = clamp(Math.round(toNum(kf[3], 0)), 0, 2) as 0 | 1 | 2
        smash.koth.zoneTimer = Math.max(0, toNum(kf[4], 0) / 100)
        const zs = kf[5]
        smash.koth.zoneState = zs === 'red' || zs === 'blue' || zs === 'contested' ? zs : 'idle'
        smash.koth.overtime = toNum(kf[6], 0) > 0
        smash.koth.overtimeTimer = Math.max(0, toNum(kf[7], 0) / 100)
        if (kf.length >= 15) {
          smash.koth.pillarActive = toNum(kf[8], 0) > 0
          smash.koth.pillarZoneIdx = clamp(Math.round(toNum(kf[9], 0)), 0, 2) as 0 | 1 | 2
          const pz = KOTH_ZONES[smash.koth.pillarZoneIdx]
          smash.koth.pillarX = pz.x + pz.w * 0.5
          smash.koth.pillarY = pz.y + pz.h
          smash.koth.pillarProgress = clamp(toNum(kf[10], 0), 0, 100)
          smash.koth.pillarCapTeam = kf[11] === 'red' || kf[11] === 'blue' ? kf[11] : ''
          smash.koth.redBoostTimer = Math.max(0, toNum(kf[12], 0) / 10)
          smash.koth.blueBoostTimer = Math.max(0, toNum(kf[13], 0) / 10)
          smash.koth.contestLeader = kf[14] === 'red' || kf[14] === 'blue' ? kf[14] : ''
        }
        if (kf.length >= 19) {
          const prevCannon = smash.koth.cannonActive
          smash.koth.cannonActive = toNum(kf[15], 0) > 0
          smash.koth.cannonTeam = kf[16] === 'red' || kf[16] === 'blue' ? kf[16] : ''
          smash.koth.cannonTargetZoneIdx = clamp(Math.round(toNum(kf[17], 1)), 0, 2) as 0 | 1 | 2
          smash.koth.cannonTimer = Math.max(0, toNum(kf[18], 0) / 100)
          if (!prevCannon && smash.koth.cannonActive) {
            const tz = KOTH_ZONES[smash.koth.cannonTargetZoneIdx]
            smash.phaseBannerTitle = '▲ 破阵震荡炮锁定!'
            smash.phaseBannerSub = `${smash.koth.cannonTeam === 'red' ? '红队' : '蓝队'}锁定 ${tz.label} · ${smash.koth.cannonTimer.toFixed(1)}s 后轰击清圈!`
            smash.phaseBannerTone = 'warn'
            smash.phaseBannerTimer = 2.0
          } else if (prevCannon && !smash.koth.cannonActive) {
            smash.koth.cannonBlastFxTimer = 0.6
          }
        }
      }
    }
    if (smash.phase === 'fighting') {
      syncSmashPaceStageTransition(ctx, smash.arenaMode === 'koth', false)
    }
    if (segs.length >= 17) {
      const ef = splitParts(segs[16] ?? '', ',')
      if (ef.length >= 4) {
        const ek = ef[0]
        smash.eventKind =
          ek === 'wind_left' || ek === 'wind_right' || ek === 'island_drop' ? ek : ''
        smash.eventTimer = Math.max(0, toNum(ef[1], 0) / 10)
        smash.eventWarnTimer = Math.max(0, toNum(ef[2], 0) / 10)
        smash.leadSlot = Math.round(toNum(ef[3], -1))
      }
    }

    const rawFighters = segs[9] !== '' ? splitParts(segs[9], ';') : []
    const nextFighters: SmashFighterState[] = []
    let humanCount = 0
    for (let i = 0; i < rawFighters.length; i++) {
      const mf = splitParts(rawFighters[i], ',')
      if (mf.length < 16) continue
      const slot = Math.round(toNum(mf[0], i))
      const pid = Math.round(toNum(mf[1], 0))
      const hid: HeroId = isHeroId(mf[2]) ? mf[2] : 'tartaglia'
      const name = mf[3] ?? `P${slot}`
      const stocks = Math.max(0, Math.round(toNum(mf[4], smash.maxStocks)))
      const maxStocks = toNum(mf[5], 3) === 5 ? 5 : 3
      const knockPct = clamp(toNum(mf[6], 0), 0, SMASH_MATCH.MAX_KNOCK_PCT)
      const maxKnockPct = Math.max(knockPct, toNum(mf[7], knockPct))
      const kos = Math.max(0, Math.round(toNum(mf[8], 0)))
      const deaths = Math.max(0, Math.round(toNum(mf[9], 0)))
      const alive = toNum(mf[10], 1) > 0
      const respawnTimer = Math.max(0, toNum(mf[11], 0) / 100)
      const respawnInvulnTimer = Math.max(0, toNum(mf[12], 0) / 100)
      const galeBuffTimer = Math.max(0, toNum(mf[13], 0) / 100)
      const lastAttackerSlot = Math.round(toNum(mf[14], -1))
      const eliminatedOrder = Math.max(0, Math.round(toNum(mf[15], 0)))
      const team: SmashTeam = mf[16] === 'red' || mf[16] === 'blue' ? mf[16] : 'ffa'

      const isLocal = pid > 0 && pid === world.mp.localPid
      const isRemote = pid > 0 && !isLocal
      if (pid > 0) humanCount += 1

      const prevF = getFighterBySlot(smash, slot)
      let actor = prevF?.actor
      if (pid <= 0 && actor === undefined && nextPhase !== 'lobby') {
        const sp = SMASH_SPAWN_POSITIONS[slot % SMASH_SPAWN_POSITIONS.length]
        actor = createSmashAiActor(hid, sp.x, sp.y, sp.facing)
      }
      const entry = createSmashFighterEntry(
        slot,
        isLocal,
        hid,
        name,
        maxStocks,
        actor,
        prevF?.proxyUid,
        pid > 0 ? pid : undefined,
        isRemote,
        team
      )
      entry.stocks = stocks
      entry.knockPct = knockPct
      entry.maxKnockPct = maxKnockPct
      entry.kos = kos
      entry.deaths = deaths
      entry.alive = alive
      entry.respawnTimer = respawnTimer
      entry.respawnInvulnTimer = respawnInvulnTimer
      entry.galeBuffTimer = galeBuffTimer
      entry.lastAttackerSlot = lastAttackerSlot
      entry.eliminatedOrder = eliminatedOrder
      if (mf.length >= 19) {
        entry.kills = Math.max(0, Math.round(toNum(mf[17], 0)))
        entry.capPoints = Math.max(0, toNum(mf[18], 0))
      }
      if (mf.length >= 22) {
        entry.heldOrb = toHeldSmashOrb(mf[20])
        entry.nectarBuffTimer = Math.max(0, toNum(mf[21], 0) / 100)
      }
      if (mf.length >= 24) {
        entry.elemAura = mf[22] === 'hydro' || mf[22] === 'pyro' ? mf[22] : ''
        entry.crystalShield = toNum(mf[23], 0) > 0 ? 1 : 0
        entry.crystalShieldTimer = entry.crystalShield > 0 ? SMASH_MATCH.CRYSTAL_SHIELD_SEC : 0
      }
      if (isLocal && prevF !== undefined) {
        entry.guardStamina = prevF.guardStamina
        entry.guardRegenDelay = prevF.guardRegenDelay
        entry.guardBrokenTimer = prevF.guardBrokenTimer
        entry.dodgeChainCount = prevF.dodgeChainCount
        entry.dodgeChainResetTimer = prevF.dodgeChainResetTimer
        entry.allyGuardTimer = prevF.allyGuardTimer
        entry.suctionHoldTimer = prevF.suctionHoldTimer
        entry.suctionOwnerSlot = prevF.suctionOwnerSlot
        entry.justDodgeCounterTimer = prevF.justDodgeCounterTimer
        entry.justDodgeTriggered = prevF.justDodgeTriggered
        entry.clashCdTimer = prevF.clashCdTimer
        entry.comboHitsTaken = prevF.comboHitsTaken
        entry.comboResetTimer = prevF.comboResetTimer
        entry.comboProtectTimer = prevF.comboProtectTimer
        entry.airRecoverCdTimer = prevF.airRecoverCdTimer
      }
      nextFighters.push(entry)
    }
    if (nextFighters.length > 0) {
      smash.fighters = nextFighters
      smash.aiCount = Math.max(0, smash.totalSlots - humanCount) as 0 | 1 | 2 | 3
    }

    const rawOrbs = segs[10] !== '' ? splitParts(segs[10], ';') : []
    const nextOrbs: typeof smash.orbs = []
    for (let i = 0; i < rawOrbs.length; i++) {
      const of = splitParts(rawOrbs[i], ',')
      if (of.length < 5) continue
      const oid = Math.round(toNum(of[0], 0))
      if (oid <= 0) continue
      nextOrbs.push({
        id: oid,
        kind: toSmashOrbKind(of[1]),
        x: toNum(of[2], 960),
        y: toNum(of[3], 525),
        radius: SMASH_MATCH.ORB_RADIUS,
        ttl: Math.max(0, toNum(of[4], 1000) / 100),
        bobPhase: (oid * 1.1) % (Math.PI * 2)
      })
    }
    smash.orbs = nextOrbs
    smash.phase = nextPhase

    if (nextPhase === 'lobby' && prevPhase !== 'lobby') {
      clearSmashArenaEntities(world)
      smash.rulesOpen = false
      smash.lobbyTab = 'config'
      smash.winnerTeam = ''
      for (let i = 0; i < smash.lobbyMembers.length; i++) {
        smash.lobbyMembers[i].ready = false
      }
      syncSmashLobbyMembers(world)
      resetPlayerForSmash(world, SMASH_MAIN_ISLAND.CENTER_X, SMASH_MAIN_ISLAND.Y)
      sendLocalSmashSlot(ctx)
      return
    }

    if (nextPhase === 'countdown' && prevPhase !== 'countdown') {
      clearSmashArenaEntities(world)
      claimedOrbIds = {}
      smash.rulesOpen = false
      const local = getLocalSmashFighter(smash)
      const slotIdx = local?.slot ?? 0
      const localTeam: SmashTeam = local?.team ?? 'ffa'
      let teamOrderIdx = 0
      if (local !== undefined) {
        for (let i = 0; i < smash.fighters.length; i++) {
          const f = smash.fighters[i]
          if (f.slot === local.slot) break
          if (f.team === localTeam) teamOrderIdx += 1
        }
      }
      const sp = getSmashSpawnByRole(
        smash.arenaMode,
        smash.matchType,
        smash.totalSlots,
        slotIdx,
        localTeam,
        teamOrderIdx
      )
      resetPlayerForSmash(world, sp.x, sp.y, sp.facing)
      syncSmashProxies(ctx)
      mpBroadcastPlayerState(ctx, 'p', true)
      world.playSfx('uiClick')
      return
    }

    if (nextPhase === 'fighting' && prevPhase === 'countdown') {
      syncSmashProxies(ctx)
      world.playSfx('uiClick')
      addFloatingText(
        world,
        world.player.x + world.player.w * 0.5,
        world.player.y - 36,
        '★ 开战!',
        'sp'
      )
      return
    }

    if (nextPhase === 'fighting') {
      const localNow = getLocalSmashFighter(smash)
      if (
        localNow !== undefined &&
        !prevLocalAlive &&
        localNow.alive &&
        (smash.arenaMode === 'koth' || localNow.stocks > 0)
      ) {
        if (smash.arenaMode === 'koth') respawnKothFighter(world, localNow, 0)
        else respawnFighter(world, localNow)
      }
      syncSmashProxies(ctx)
      return
    }

    if (nextPhase === 'match_end' && prevPhase !== 'match_end') {
      smash.rulesOpen = false
      const local = getLocalSmashFighter(smash)
      const won =
        local !== undefined &&
        (smash.matchType === 'team'
          ? smash.winnerTeam !== '' && local.team === smash.winnerTeam
          : smash.winnerSlot === local.slot)
      world.playSfx(won ? 'stageClear' : 'uiClick')
    }
    return
  }

  if (kind === 'sm_hit') {
    if (smash.phase !== 'fighting' && !smash.prepSparring) return
    const local = getLocalSmashFighter(smash)
    if (local === undefined || !local.alive) return
    const f = splitParts(data, ',')
    if (f.length < 14) return
    const attackerSlot = Math.round(toNum(f[0], -1))
    const moveKey = f[1] ?? 'a1'
    let effectiveMult = toNum(f[2], 100) / 100
    const knockX = toNum(f[3], 20)
    const knockDir: 1 | -1 = toNum(f[4], 1) >= 0 ? 1 : -1
    const launchY = toNum(f[5], 0)
    const sourceKind = f[6] ?? 'attack'
    const forceCrit = toNum(f[7], 0) > 0
    const isMultiHit = toNum(f[8], 0) > 0
    const atk = toNum(f[9], 100)
    const crit = toNum(f[10], 100) / 1000
    const critMult = toNum(f[11], 160) / 100
    const atkCapBonus = toNum(f[12], 0)
    const atkHeroId: HeroId = isHeroId(f[13]) ? f[13] : 'tartaglia'
    const hitSeq = Math.round(toNum(f[14], 0))
    const atkIsAirSpike = toNum(f[15], 0) > 0
    const atkDodgeHeavy = toNum(f[16], 0) > 0

    const attacker = getFighterBySlot(smash, attackerSlot)
    const atkBox = attacker !== undefined ? getFighterHitBox(world, attacker) : undefined
    const atkCx =
      atkBox !== undefined ? atkBox.x + atkBox.w * 0.5 : world.player.x + world.player.w * 0.5
    const hasGale = attacker?.galeBuffTimer !== undefined && attacker.galeBuffTimer > 0

    // 联机近战拼刀裁决（以受击方本地出招阶段为准，并放宽网络往返延迟窗口）
    if (
      !isMultiHit &&
      !isSmashProjectileMove(moveKey) &&
      sourceKind !== 'ult' &&
      local.clashCdTimer <= 0 &&
      (attacker === undefined || attacker.clashCdTimer <= 0) &&
      isMeleeClashMove(world.player.actionState, world.player.heroId)
    ) {
      const defMove = getMoveDef(world.player.actionState, world.player.heroId)
      const defU = defMove.duration > 0 ? world.player.actionTime / defMove.duration : 1
      const defCx = world.player.x + world.player.w * 0.5
      const atkFootY = atkBox !== undefined ? atkBox.y + atkBox.h : world.player.y + world.player.h
      const defFootY = world.player.y + world.player.h
      if (
        defU >= 0.05 &&
        defU <= 0.72 &&
        Math.abs(atkCx - defCx) <= 185 &&
        Math.abs(atkFootY - defFootY) <= 105
      ) {
        local.clashCdTimer = SMASH_MATCH.CLASH_CD_SEC
        if (attacker !== undefined) attacker.clashCdTimer = SMASH_MATCH.CLASH_CD_SEC
        const pushDir: 1 | -1 = atkCx <= defCx ? -1 : 1
        const midX = (atkCx + defCx) * 0.5
        const midY = (atkFootY + defFootY) * 0.5 - world.player.h * 0.5
        const atkHeavy = isHeavyBreakerMove(moveKey, sourceKind, atkIsAirSpike, atkDodgeHeavy)
        const defSourceKind = defMove.category === 'skill' ? 'skill' : 'attack'
        const defDodgeHeavy = world.player.dodgeHeavySwing === true
        const defHeavy = isHeavyBreakerMove(
          world.player.actionState,
          defSourceKind,
          world.player.isAirSpike === true,
          defDodgeHeavy
        )

        if ((atkHeavy && !defHeavy) || (atkDodgeHeavy && !defDodgeHeavy)) {
          effectiveMult *= atkDodgeHeavy
            ? SMASH_MATCH.DODGE_HEAVY_CLASH_MULT
            : SMASH_MATCH.CLASH_HEAVY_WIN_MULT
          emitClashSparkFx(
            world,
            midX,
            midY,
            82,
            0.36,
            0.075,
            4.8,
            0.13,
            atkDodgeHeavy ? '★ 闪避重击压刀!' : '★ 重击压刀!',
            'crit'
          )
          mpSendPvpPacket(
            ctx,
            0,
            'sm_clash',
            `atk_win,${attackerSlot},${local.slot},${Math.round(midX)},${Math.round(midY)},${pushDir},${atkDodgeHeavy ? 1 : 0}`,
            true
          )
        } else if ((!atkHeavy && defHeavy) || (!atkDodgeHeavy && defDodgeHeavy)) {
          world.player.sp = Math.min(
            world.player.maxSp,
            world.player.sp + SMASH_MATCH.CLASH_SP_REWARD
          )
          emitClashSparkFx(world, midX, midY, 86, 0.38, 0.08, 4.8, 0.14, '★ 重击弹刀!', 'crit')
          mpSendPvpPacket(
            ctx,
            0,
            'sm_clash',
            `def_win,${attackerSlot},${local.slot},${Math.round(midX)},${Math.round(midY)},${pushDir},0`,
            true
          )
          emitLocalSmashDmgAck(
            ctx,
            attacker?.pid ?? fromPid,
            local.slot,
            attackerSlot,
            local,
            { hitResult: 0, delta: 0, blocked: false, guardBreak: false },
            world.player,
            hitSeq
          )
          return
        } else {
          applyClashRecoilState(
            world.player,
            -pushDir * SMASH_MATCH.CLASH_PUSH_VX,
            SMASH_MATCH.CLASH_PUSH_VY,
            SMASH_MATCH.CLASH_RECOIL_SEC,
            SMASH_MATCH.CLASH_INVULN_SEC
          )
          world.player.sp = Math.min(
            world.player.maxSp,
            world.player.sp + SMASH_MATCH.CLASH_SP_REWARD
          )
          world.player.stamina = Math.min(
            world.player.maxStamina,
            world.player.stamina + SMASH_MATCH.CLASH_STAMINA_REWARD
          )
          emitClashSparkFx(world, midX, midY, 96, 0.42, 0.1, 5.5, 0.16, '★ 拼刀震开!', 'sp')
          mpBroadcastPlayerState(ctx, 'p', true)
          mpSendPvpPacket(
            ctx,
            0,
            'sm_clash',
            `even,${attackerSlot},${local.slot},${Math.round(midX)},${Math.round(midY)},${pushDir},0,${Math.round(world.player.x)},${Math.round(world.player.y)},${world.mp.localPSeq},${hitSeq}`,
            true
          )
          return
        }
      }
    }

    const res = resolveIncomingHitOnActor(
      ctx,
      attackerSlot,
      atkHeroId,
      { atk, crit, critMult, atkCapBonus },
      atkCx,
      undefined,
      hasGale,
      local,
      world.player,
      moveKey,
      effectiveMult,
      knockX,
      knockDir,
      launchY,
      sourceKind,
      forceCrit,
      isMultiHit,
      atkIsAirSpike,
      atkDodgeHeavy
    )
    if (res.hitResult > 0) {
      emitLocalSmashDmgAck(
        ctx,
        attacker?.pid ?? fromPid,
        local.slot,
        attackerSlot,
        local,
        res,
        world.player,
        hitSeq
      )
    } else if (attacker?.pid !== undefined) {
      emitLocalSmashDmgAck(
        ctx,
        attacker.pid,
        local.slot,
        attackerSlot,
        local,
        { hitResult: 0, delta: 0, blocked: false, guardBreak: false },
        world.player,
        hitSeq
      )
    }
    return
  }

  if (kind === 'sm_clash') {
    if (smash.phase !== 'fighting' && !smash.prepSparring) return
    const f = splitParts(data, ',')
    if (f.length < 6) return
    const outcome = f[0] ?? 'even'
    const attackerSlot = Math.round(toNum(f[1], -1))
    const defenderSlot = Math.round(toNum(f[2], -1))
    const midX = toNum(f[3], world.player.x + world.player.w * 0.5)
    const midY = toNum(f[4], world.player.y + world.player.h * 0.5)
    const pushDir: 1 | -1 = toNum(f[5], 1) >= 0 ? 1 : -1
    const isDodgeHeavy = toNum(f[6], 0) > 0
    const defX = f.length >= 9 ? toNum(f[7], Number.NaN) : Number.NaN
    const defY = f.length >= 9 ? toNum(f[8], Number.NaN) : Number.NaN
    const defAckPSeq = f.length >= 10 ? Math.round(toNum(f[9], 0)) : 0
    const clashHitSeq = f.length >= 11 ? Math.round(toNum(f[10], 0)) : 0

    const local = getLocalSmashFighter(smash)
    const atkFighter = getFighterBySlot(smash, attackerSlot)
    const defFighter = getFighterBySlot(smash, defenderSlot)

    if (
      outcome === 'even' &&
      defFighter !== undefined &&
      defFighter.isRemote &&
      defFighter.pid !== undefined &&
      defX === defX &&
      defY === defY
    ) {
      const remoteDef = findRemoteByPid(world, defFighter.pid)
      if (remoteDef !== undefined) {
        applyRemotePvpHitImpulse(
          world,
          remoteDef,
          defX,
          defY,
          -pushDir * SMASH_MATCH.CLASH_PUSH_VX,
          SMASH_MATCH.CLASH_PUSH_VY,
          false,
          'idle',
          false,
          remoteDef.hp,
          local !== undefined && local.slot === attackerSlot,
          false,
          SMASH_MATCH.CLASH_RECOIL_SEC,
          defAckPSeq,
          clashHitSeq
        )
      }
    }

    if (local !== undefined && local.slot === attackerSlot) {
      if (local.clashCdTimer > 0) return
      local.clashCdTimer = SMASH_MATCH.CLASH_CD_SEC
      if (defFighter !== undefined) defFighter.clashCdTimer = SMASH_MATCH.CLASH_CD_SEC
      if (outcome === 'atk_win') {
        emitClashSparkFx(
          world,
          midX,
          midY,
          82,
          0.36,
          0.075,
          4.8,
          0.13,
          isDodgeHeavy ? '★ 闪避重击压刀!' : '★ 重击压刀!',
          'crit'
        )
      } else if (outcome === 'def_win') {
        const recoilDur = SMASH_MATCH.CLASH_RECOIL_SEC + 0.06
        applyClashRecoilState(
          world.player,
          pushDir * (SMASH_MATCH.CLASH_PUSH_VX + 40),
          SMASH_MATCH.CLASH_PUSH_VY - 15,
          recoilDur,
          0.12
        )
        emitClashSparkFx(world, midX, midY, 86, 0.38, 0.08, 4.8, 0.14, '✕ 弹刀震退!', 'playerHit')
        mpBroadcastPlayerState(ctx, 'p', true)
      } else {
        applyClashRecoilState(
          world.player,
          pushDir * SMASH_MATCH.CLASH_PUSH_VX,
          SMASH_MATCH.CLASH_PUSH_VY,
          SMASH_MATCH.CLASH_RECOIL_SEC,
          SMASH_MATCH.CLASH_INVULN_SEC
        )
        world.player.sp = Math.min(
          world.player.maxSp,
          world.player.sp + SMASH_MATCH.CLASH_SP_REWARD
        )
        world.player.stamina = Math.min(
          world.player.maxStamina,
          world.player.stamina + SMASH_MATCH.CLASH_STAMINA_REWARD
        )
        emitClashSparkFx(world, midX, midY, 96, 0.42, 0.1, 5.5, 0.16, '★ 拼刀震开!', 'sp')
        mpBroadcastPlayerState(ctx, 'p', true)
      }
    } else if (local === undefined || local.slot !== defenderSlot) {
      if (atkFighter !== undefined) atkFighter.clashCdTimer = SMASH_MATCH.CLASH_CD_SEC
      if (defFighter !== undefined) defFighter.clashCdTimer = SMASH_MATCH.CLASH_CD_SEC
      const label =
        outcome === 'atk_win'
          ? isDodgeHeavy
            ? '★ 闪避重击压刀!'
            : '★ 重击压刀!'
          : outcome === 'def_win'
            ? '✕ 弹刀震退!'
            : '★ 拼刀震开!'
      const tone = outcome === 'atk_win' ? 'crit' : outcome === 'def_win' ? 'playerHit' : 'sp'
      emitClashSparkFx(world, midX, midY, 90, 0.38, 0, 3.2, 0.1, label, tone)
    }
    return
  }

  if (kind === 'sm_dmg') {
    if (smash.phase !== 'fighting' && !smash.prepSparring) return
    const f = splitParts(data, ',')
    if (f.length < 8) return
    const dmgSeq = Math.round(toNum(f[17], 0))
    if (dmgSeq > 0 && !markPacketSeqSeen(seenSmashDmgSeqs, fromPid, dmgSeq)) {
      return
    }
    const victimSlot = Math.round(toNum(f[0], -1))
    const attackerSlot = Math.round(toNum(f[1], -1))
    const nextPct = clamp(toNum(f[2], 0), 0, SMASH_MATCH.MAX_KNOCK_PCT)
    const nextMaxPct = Math.max(nextPct, toNum(f[3], nextPct))
    const delta = Math.max(0, Math.round(toNum(f[4], 0)))
    const isCrit = toNum(f[5], 0) > 0
    const blocked = toNum(f[6], 0) > 0
    const guardBreak = toNum(f[7], 0) > 0

    const victim = getFighterBySlot(smash, victimSlot)
    if (victim !== undefined) {
      victim.knockPct = nextPct
      victim.maxKnockPct = nextMaxPct
      if (!blocked && attackerSlot >= 0) {
        victim.lastAttackerSlot = attackerSlot
        victim.lastHitTime = world.worldTime
      }
      const vbox = getFighterHitBox(world, victim)
      const local = getLocalSmashFighter(smash)
      const isLocalAttacker = local !== undefined && local.slot === attackerSlot
      if (victim.isRemote && victim.pid !== undefined && f.length >= 14) {
        const nx = toNum(f[8], vbox?.x ?? 960)
        const ny = toNum(f[9], vbox?.y ?? 560)
        const nvx = toNum(f[10], 0)
        const nvy = toNum(f[11], 0)
        const ngrounded = toNum(f[12], 1) > 0
        const rawAct = f[13] ?? 'idle'
        const rackStun = toNum(f[14], 34) / 100
        const rackPSeq = Math.round(toNum(f[15], 0))
        const rhitSeq = Math.round(toNum(f[16], 0))
        const remote = findRemoteByPid(world, victim.pid)
        if (remote !== undefined) {
          const syncedHp = f.length >= 19 ? Math.max(0, toNum(f[18], remote.hp)) : remote.hp
          if (delta === 0 && !blocked) {
            rollbackRemoteOptimisticPvpHit(
              world,
              remote,
              nx,
              ny,
              nvx,
              nvy,
              ngrounded,
              rawAct,
              syncedHp,
              rackPSeq,
              rhitSeq
            )
          } else {
            applyRemotePvpHitImpulse(
              world,
              remote,
              nx,
              ny,
              nvx,
              nvy,
              ngrounded,
              rawAct,
              false,
              syncedHp,
              isLocalAttacker,
              blocked,
              rackStun,
              rackPSeq,
              rhitSeq
            )
          }
          syncSmashProxies(ctx)
        }
      }
      if (isLocalAttacker && delta > 0) {
        world.playSfx(isCrit ? 'hitCrit' : 'hitNormal')
        if (!blocked) {
          world.shakeAmp = Math.max(world.shakeAmp, nextPct >= 120 ? 5.2 : 2.6)
          world.shakeTimer = Math.max(world.shakeTimer, 0.1)
        }
        if (vbox !== undefined) {
          const vcx = vbox.x + vbox.w * 0.5
          const isKothMode = smash.arenaMode === 'koth'
          const txt = isKothMode
            ? isCrit
              ? `暴击 -${delta}!`
              : `-${delta}`
            : blocked
              ? `格挡 +${delta}%`
              : isCrit
                ? `暴击 +${delta}%!`
                : `+${delta}%`
          addFloatingText(
            world,
            vcx,
            vbox.y - 16,
            txt,
            blocked ? 'info' : isCrit ? 'crit' : 'playerHit'
          )
          if (guardBreak && !isKothMode) {
            addFloatingText(world, vcx, vbox.y - 36, '✕ 血量击溃 +40%!', 'playerHit')
          }
        }
      }
    }
    if (isSmashController(world)) {
      smash.syncAccum = 99
    }
    return
  }

  if (kind === 'sm_ko') {
    if (!isSmashController(world) || smash.phase !== 'fighting') return
    const victim = findFighterByPid(smash, fromPid)
    if (victim === undefined || !victim.alive) return
    const f = splitParts(data, ',')
    const attackerSlot = Math.round(toNum(f[1], victim.lastAttackerSlot))
    if (attackerSlot >= 0 && attackerSlot !== victim.slot) {
      victim.lastAttackerSlot = attackerSlot
      victim.lastHitTime = world.worldTime
    }
    if (smash.arenaMode === 'koth') {
      triggerKothDeath(ctx, victim)
    } else {
      triggerFighterKo(ctx, victim)
      if (isSmashMatchFinished(smash, false)) {
        finishSmashMatch(ctx)
      }
    }
    return
  }

  if (kind === 'sm_orb') {
    if (!isSmashController(world) || smash.phase !== 'fighting') return
    const f = splitParts(data, ',')
    const orbId = Math.round(toNum(f[0], 0))
    const claimer = findFighterByPid(smash, fromPid)
    if (claimer === undefined || !claimer.alive) return
    for (let i = 0; i < smash.orbs.length; i++) {
      if (smash.orbs[i].id === orbId) {
        applyOrbPickupToFighter(ctx, i, claimer)
        break
      }
    }
    return
  }

  if (kind === 'sm_use') {
    if (smash.phase !== 'fighting' && !smash.prepSparring) return
    const f = splitParts(data, ',')
    const useKind = toHeldSmashOrb(f[1])
    if (useKind === '') return
    const user = findFighterByPid(smash, fromPid)
    if (user === undefined || !user.alive) return
    const fx = toNum(f[2], world.player.x)
    const fy = toNum(f[3], world.player.y)
    const facing: 1 | -1 = toNum(f[4], 1) >= 0 ? 1 : -1
    if (isSmashController(world)) {
      if (user.heldOrb !== useKind) return
      user.heldOrb = ''
      executeHeldOrbActivation(ctx, user, useKind, fx, fy, facing, false)
      broadcastSmashState(ctx, true)
    } else {
      user.heldOrb = ''
      executeHeldOrbActivation(ctx, user, useKind, fx, fy, facing, true)
    }
  }
}
