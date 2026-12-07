/**
 * 单人 PVP 训练场（木桩训练 + 1v1 AI 对练 + DPS 统计）
 */

import {
  getDefaultWeaponForHero,
  getHeroKit,
  getHeroProto,
  PLAYABLE_HERO_IDS,
  SP_CONFIG,
  type HeroId,
  type MonsterProto,
  type SpritePart
} from '../characters/index'
import { CONFIG } from '../config'
import { computeHeroStats, recalcPlayerStats } from './progression'
import {
  computePvpDamage,
  computePvpGuardDrain,
  computePvpHitstun,
  computePvpKnockSpeed,
  computePvpLaunchVy,
  computePvpVerticalHit,
  getPvpDummyBehaviorLabel,
  getPvpStatModeLabel,
  isPvpAiBehavior,
  PVP_ARENA_MAP_ID,
  PVP_DUMMY_PROTO_ID,
  PVP_GLOBAL,
  PVP_MATCH,
  PVP_TEMPLATE
} from './pvp_rules'
import type {
  MapleWorld,
  MonsterEntity,
  PlayerState,
  PvpDummyBehavior,
  PvpMoveStat,
  PvpPanelAction,
  PvpState,
  PvpStatsState,
  PvpVictimState,
  WorldContext
} from './types'
import { addFloatingText, clamp, findLandingPlatform } from './utils'

const STATS_RECENT_WINDOW_SEC = 5
const STATS_PEAK_WINDOW_SEC = 3
const STAND_COMBO_GAP_SEC = 1.0
const DUMMY_EDGE_PAD = 12
const BEHAVIOR_ORDER: readonly PvpDummyBehavior[] = [
  'stand',
  'react',
  'guard',
  'ai_entry',
  'ai_master'
]

let returnTarget = { mapId: 'smash_prep', x: 800, groundY: 560 }
let pvpClock = 0

export function setPvpReturnTarget(mapId: string, x: number, groundY: number): void {
  returnTarget = { mapId, x, groundY }
}

const DUMMY_PARTS: readonly SpritePart[] = [
  { dx: 5, dy: 62, w: 34, h: 6, color: [84, 56, 34, 255], role: 'body' },
  { dx: 19, dy: 44, w: 6, h: 20, color: [116, 78, 44, 255], role: 'body' },
  { dx: 1, dy: 26, w: 42, h: 6, color: [136, 92, 52, 255], role: 'body' },
  { dx: 9, dy: 20, w: 26, h: 30, color: [214, 178, 96, 255], role: 'body' },
  { dx: 9, dy: 34, w: 26, h: 4, color: [150, 104, 52, 255], role: 'accent' },
  { dx: 11, dy: 2, w: 22, h: 20, color: [228, 194, 114, 255], role: 'head' },
  { dx: 14, dy: 6, w: 16, h: 12, color: [218, 68, 62, 255], role: 'accent' },
  { dx: 18, dy: 10, w: 8, h: 5, color: [248, 244, 232, 255], role: 'accent' }
]

export function createEmptyVictimState(): PvpVictimState {
  return {
    comboDmg: 0,
    comboStun: 0,
    comboHitsTaken: 0,
    juggleHits: 0,
    juggleActive: false,
    comboGraceTimer: 0,
    protectTimer: 0,
    escapeCdTimer: 0,
    guardStamina: PVP_GLOBAL.GUARD.MAX_STAMINA,
    guardRegenDelay: 0,
    guardBrokenTimer: 0,
    guardPerfectLatch: false,
    dodgeChainCount: 0,
    dodgeChainResetTimer: 0,
    suppressAttackerPid: 0,
    suppressDmgAccum: 0,
    suppressResetTimer: 0
  }
}

export function createEmptyStatsState(): PvpStatsState {
  return {
    moves: [],
    totalDmg: 0,
    hitCount: 0,
    critCount: 0,
    firstHitAt: -1,
    lastHitAt: -1,
    recent: [],
    peakDps3: 0,
    comboDmg: 0,
    comboHits: 0,
    maxComboDmg: 0,
    maxComboHits: 0,
    kills: 0,
    lastKillSec: -1,
    bestKillSec: -1,
    blockedHits: 0,
    protectedHits: 0,
    protectTriggers: 0,
    guardBreaks: 0
  }
}

export function createAiActorPlaceholder(heroId: HeroId): PlayerState {
  const hero = getHeroProto(heroId)
  const starter = getDefaultWeaponForHero(heroId)
  const stats = computeHeroStats(heroId, PVP_TEMPLATE.LEVEL, PVP_TEMPLATE.WEAPON_LV, PVP_TEMPLATE.ARMOR_LV, starter.id)
  return {
    heroId,
    heroName: hero.name,
    x: 980,
    y: 600 - hero.h,
    w: hero.w,
    h: hero.h,
    vx: 0,
    vy: 0,
    facing: -1,
    grounded: true,
    jumpsLeft: 2,
    actionState: 'idle',
    actionTime: 0,
    bufferedInput: '',
    bufferTimer: 0,
    firedHitMask: {},
    invulnTimer: 0,
    hurtBlinkTimer: 0,
    knockbackTimer: 0,
    guardBlockCd: 0,
    guardHitTimer: 0,
    attackCd: 0,
    comboChainContext: 0,
    postLightWindow: 0,
    standingOneWay: false,
    dropThroughTimer: 0,
    dodgeCd: 0,
    riptideTimer: 0,
    suppressCdTimer: 0,
    ultBaseFacing: -1,
    ultDirs: [1, 1, 1],
    trailSamples: [],
    trailAccum: 0,
    sp: 60,
    maxSp: SP_CONFIG.MAX_SP,
    stamina: 100,
    maxStamina: 100,
    staminaRegenDelay: 0,
    hp: stats.maxHp,
    maxHp: stats.maxHp,
    level: PVP_TEMPLATE.LEVEL,
    combatLevel: PVP_TEMPLATE.LEVEL,
    exp: 0,
    nextExp: 100,
    atk: stats.atk,
    def: stats.def,
    crit: stats.crit,
    critResist: stats.critResist,
    critMult: stats.critMult,
    atkCapBonus: stats.atkCapBonus,
    atkSpeed: stats.atkSpeed,
    moveSpeed: stats.moveSpeed,
    attackW: hero.attackW,
    maxTargets: hero.maxTargets,
    equippedWeaponId: starter.id,
    equippedWeaponUid: 0,
    weaponLv: PVP_TEMPLATE.WEAPON_LV,
    armorLv: PVP_TEMPLATE.ARMOR_LV,
    heroRuntime: getHeroKit(heroId).hooks.createRuntimeState()
  }
}

export function createInitialPvpState(): PvpState {
  const aiHero = PLAYABLE_HERO_IDS.length > 1 ? PLAYABLE_HERO_IDS[1] : PLAYABLE_HERO_IDS[0]
  return {
    phase: 'none',
    statMode: 'balanced',
    detailOpen: false,
    savedSp: -1,
    dummy: {
      uid: 0,
      heroId: aiHero,
      behavior: 'ai_entry',
      def: 60,
      critResist: 0.1,
      maxHp: 20000,
      homeX: 980,
      comboDmg: 0,
      comboStun: 0,
      comboHitsTaken: 0,
      juggleHits: 0,
      juggleActive: false,
      comboGraceTimer: 0,
      protectTimer: 0,
      escapeCdTimer: 0,
      downed: false,
      lifeStartAt: -1,
      idleTimer: 0,
      guardStamina: PVP_GLOBAL.GUARD.MAX_STAMINA,
      guardRegenDelay: 0,
      guardBrokenTimer: 0,
      guardPerfectLatch: false,
      suppressDmgAccum: 0,
      suppressResetTimer: 0
    },
    stats: createEmptyStatsState(),
    victim: createEmptyVictimState(),
    match: {
      matchType: 'ffa',
      round: 1,
      maxRounds: PVP_MATCH.TEAM_WINS_NEEDED,
      redWins: 0,
      blueWins: 0,
      timer: PVP_MATCH.ROUND_DURATION_SEC,
      bannerText: '',
      bannerSubText: '',
      winnerText: '',
      shrinkInset: 0,
      shrinkTickAccum: 0,
      members: [],
      proxyUids: {},
      syncAccum: 0,
      returnLobbyTimer: 0,
      dmgSeq: 0,
      seenDmgSeqs: {}
    },
    ai: {
      active: false,
      difficulty: 'entry',
      heroId: aiHero,
      actor: createAiActorPlaceholder(aiHero),
      lastDummyBehavior: 'stand',
      thinkTimer: 0,
      atkCdTimer: 0,
      guardHoldTimer: 0,
      chantHoldTimer: 0,
      chantTargetStage: 0,
      strafeDir: 0,
      strafeTimer: 0,
      jumpCdTimer: 0,
      dropPlatTimer: 0,
      pendingCombo: [],
      aiWins: 0,
      playerKoTimer: 0,
      dodgeChainCount: 0,
      dodgeChainResetTimer: 0,
      evadeCdTimer: 0
    }
  }
}

export function findDummyEntity(world: MapleWorld): MonsterEntity | undefined {
  const uid = world.pvp.dummy.uid
  if (uid <= 0) return undefined
  for (let i = 0; i < world.monsters.length; i++) {
    const m = world.monsters[i]
    if (m.uid === uid && m.proto.pvpTarget === true) return m
  }
  return undefined
}

function createDummyProto(world: MapleWorld): MonsterProto {
  const behavior = world.pvp.dummy.behavior
  const isAi = isPvpAiBehavior(behavior)
  const targetHero = isAi ? world.pvp.ai.heroId : world.pvp.dummy.heroId
  const hero = getHeroProto(targetHero)
  const stats = computeHeroStats(
    hero.id,
    PVP_TEMPLATE.LEVEL,
    PVP_TEMPLATE.WEAPON_LV,
    PVP_TEMPLATE.ARMOR_LV,
    getDefaultWeaponForHero(hero.id).id
  )
  const hp = Math.round(stats.maxHp)
  world.pvp.dummy.def = Math.round(stats.def)
  world.pvp.dummy.critResist = stats.critResist
  world.pvp.dummy.maxHp = hp
  return {
    id: PVP_DUMMY_PROTO_ID,
    name: isAi ? `${hero.name} · AI` : `${hero.name}木桩`,
    w: isAi ? hero.w : 44,
    h: isAi ? hero.h : 68,
    hp,
    atk: 0,
    def: world.pvp.dummy.def,
    critResist: world.pvp.dummy.critResist,
    speed: 0,
    pvpTarget: true,
    fallbackColor: [214, 178, 96, 255],
    parts: DUMMY_PARTS
  }
}

export function resetDummyComboState(world: MapleWorld): void {
  const d = world.pvp.dummy
  d.comboDmg = 0
  d.comboStun = 0
  d.comboHitsTaken = 0
  d.juggleHits = 0
  d.juggleActive = false
  d.comboGraceTimer = 0
  d.protectTimer = 0
  d.downed = false
  d.idleTimer = 0
  d.guardStamina = PVP_GLOBAL.GUARD.MAX_STAMINA
  d.guardRegenDelay = 0
  d.guardBrokenTimer = 0
  d.guardPerfectLatch = false
  d.suppressDmgAccum = 0
  d.suppressResetTimer = 0
}

export function spawnTrainingDummy(ctx: WorldContext): void {
  const { world } = ctx
  for (let i = world.monsters.length - 1; i >= 0; i--) {
    if (world.monsters[i].proto.pvpTarget === true) {
      world.monsters.splice(i, 1)
    }
  }
  const proto = createDummyProto(world)
  const homeX = world.pvp.dummy.homeX
  const plat = world.currentMap.platforms[0]
  const uid = ctx.allocUid()
  const ent: MonsterEntity = {
    uid,
    proto,
    plat,
    x: homeX - proto.w * 0.5,
    y: plat.y - proto.h,
    w: proto.w,
    h: proto.h,
    vx: 0,
    vy: 0,
    knockVx: 0,
    grounded: true,
    dir: -1,
    hp: proto.hp,
    maxHp: proto.hp,
    hitstunTimer: 0,
    hurtFlashTimer: 0
  }
  world.monsters.push(ent)
  world.pvp.dummy.uid = uid
  world.pvp.dummy.lifeStartAt = -1
  resetDummyComboState(world)
  ctx.pvpAiHooks?.syncFromDummy(ctx)
}

export function resetStatsInArena(world: MapleWorld): void {
  const s = world.pvp.stats
  s.moves = []
  s.totalDmg = 0
  s.hitCount = 0
  s.critCount = 0
  s.firstHitAt = -1
  s.lastHitAt = -1
  s.recent = []
  s.peakDps3 = 0
  s.comboDmg = 0
  s.comboHits = 0
  s.maxComboDmg = 0
  s.maxComboHits = 0
  s.kills = 0
  s.lastKillSec = -1
  s.bestKillSec = -1
  s.blockedHits = 0
  s.protectedHits = 0
  s.protectTriggers = 0
  s.guardBreaks = 0
}

export function closeStatsCombo(world: MapleWorld): void {
  const s = world.pvp.stats
  if (s.comboHits > s.maxComboHits) s.maxComboHits = s.comboHits
  if (s.comboDmg > s.maxComboDmg) s.maxComboDmg = s.comboDmg
  s.comboHits = 0
  s.comboDmg = 0
}

function recordStatsHit(world: MapleWorld, moveKey: string, dmg: number, isCrit: boolean): void {
  const s = world.pvp.stats
  const now = pvpClock
  if (s.firstHitAt < 0) s.firstHitAt = now
  s.lastHitAt = now
  s.totalDmg += dmg
  s.hitCount += 1
  if (isCrit) s.critCount += 1
  s.comboHits += 1
  s.comboDmg += dmg
  if (s.comboHits > s.maxComboHits) s.maxComboHits = s.comboHits
  if (s.comboDmg > s.maxComboDmg) s.maxComboDmg = s.comboDmg
  s.recent.push({ t: now, dmg })

  const key = moveKey !== '' ? moveKey : 'attack'
  let stat: PvpMoveStat | undefined = undefined
  for (let i = 0; i < s.moves.length; i++) {
    if (s.moves[i].key === key) {
      stat = s.moves[i]
      break
    }
  }
  if (stat === undefined) {
    stat = { key, label: key, casts: 1, hits: 0, crits: 0, dmg: 0, maxHit: 0 }
    s.moves.push(stat)
  }
  stat.hits += 1
  if (isCrit) stat.crits += 1
  stat.dmg += dmg
  if (dmg > stat.maxHit) stat.maxHit = dmg
}

export interface PvpStatsSummary {
  readonly totalDmg: number
  readonly totalHits: number
  readonly recentDps: number
  readonly peakDps: number
  readonly avgDps: number
  readonly currentComboHits: number
  readonly maxComboHits: number
  readonly maxSingleHit: number
  readonly critRatePct: number
}

export function getPvpStatsSummary(world: MapleWorld): PvpStatsSummary {
  const s = world.pvp.stats
  const now = pvpClock
  let recentSum = 0
  for (let i = 0; i < s.recent.length; i++) {
    if (now - s.recent[i].t <= STATS_RECENT_WINDOW_SEC) recentSum += s.recent[i].dmg
  }
  let maxSingleHit = 0
  for (let i = 0; i < s.moves.length; i++) {
    if (s.moves[i].maxHit > maxSingleHit) maxSingleHit = s.moves[i].maxHit
  }
  const recentDps = Math.round(recentSum / STATS_RECENT_WINDOW_SEC)
  const elapsed = s.firstHitAt >= 0 && s.lastHitAt > s.firstHitAt ? Math.max(0.5, s.lastHitAt - s.firstHitAt) : 1
  const avgDps = s.totalDmg > 0 ? Math.round(s.totalDmg / elapsed) : 0
  const critRatePct = s.hitCount > 0 ? Math.round((s.critCount / s.hitCount) * 100) : 0
  return {
    totalDmg: Math.round(s.totalDmg),
    totalHits: s.hitCount,
    recentDps,
    peakDps: Math.round(s.peakDps3),
    avgDps,
    currentComboHits: s.comboHits,
    maxComboHits: s.maxComboHits,
    maxSingleHit: Math.round(maxSingleHit),
    critRatePct
  }
}

export function knockDownDummy(world: MapleWorld, m: MonsterEntity): void {
  const d = world.pvp.dummy
  d.protectTimer = Math.max(d.protectTimer, PVP_GLOBAL.PROTECT_INVULN_SEC)
  d.comboHitsTaken = 0
  d.comboDmg = 0
  d.comboStun = 0
  d.comboGraceTimer = 0
  d.juggleActive = false
  d.juggleHits = 0
  m.hitstunTimer = 0
  world.pvp.stats.protectTriggers += 1
  closeStatsCombo(world)
}

export function landDummyDamage(
  ctx: WorldContext,
  m: MonsterEntity,
  dmg: number,
  isCrit: boolean,
  moveKey: string
): boolean {
  const { world } = ctx
  const cx = m.x + m.w * 0.5
  const cy = m.y + 8
  recordStatsHit(world, moveKey, dmg, isCrit)
  addFloatingText(world, cx, cy, isCrit ? `${dmg}!` : `${dmg}`, isCrit ? 'crit' : 'normal')
  m.hurtFlashTimer = 0.14
  if (world.pvp.dummy.lifeStartAt < 0) world.pvp.dummy.lifeStartAt = pvpClock

  m.hp = Math.max(0, m.hp - dmg)
  if (m.hp <= 0) {
    world.pvp.stats.kills += 1
    if (world.pvp.dummy.lifeStartAt >= 0) {
      const killSec = Math.max(0.1, pvpClock - world.pvp.dummy.lifeStartAt)
      world.pvp.stats.lastKillSec = killSec
      if (world.pvp.stats.bestKillSec < 0 || killSec < world.pvp.stats.bestKillSec) {
        world.pvp.stats.bestKillSec = killSec
      }
    }
    m.hp = m.maxHp
    world.pvp.dummy.lifeStartAt = -1
    resetDummyComboState(world)
    return true
  }
  return false
}

export function pvpTriggerRiptideOnAi(
  ctx: WorldContext,
  applyRiptide: boolean,
  triggerRiptide: boolean,
  consumeRiptide: boolean,
  isUlt: boolean
): number {
  const { world } = ctx
  if (world.pvp.phase !== 'training' || !world.pvp.ai.active) return 1
  const actor = world.pvp.ai.actor
  const hadRiptide = actor.riptideTimer > 0
  if (applyRiptide) {
    actor.riptideTimer = 10
    addFloatingText(world, actor.x + actor.w * 0.5, actor.y - 14, '断流', 'sp')
  }
  if (!triggerRiptide || !hadRiptide) return 1
  if (consumeRiptide) {
    actor.riptideTimer = 0
  }
  const cx = actor.x + actor.w * 0.5
  const cy = actor.y + actor.h * 0.5
  world.heroFields.push({
    kind: 'riptide_burst',
    x: cx,
    y: cy,
    radius: 56,
    age: 0,
    maxAge: 0.35,
    ownerSlot: -1,
    healAccum: 0
  })
  return isUlt ? 1.45 : 1.25
}

export function pvpDamageProxy(
  ctx: WorldContext,
  m: MonsterEntity,
  rawDmg: number,
  isCrit: boolean,
  _isWeak: boolean,
  knockDir: 1 | -1,
  knockSpeed: number,
  launchVy: number,
  hitStun: number,
  moveKey: string,
  hit?: { readonly guardBreak?: boolean },
  sourceKind = 'heavy'
): boolean {
  const { world } = ctx
  const d = world.pvp.dummy
  if (d.protectTimer > 0) {
    world.pvp.stats.protectedHits += 1
    return false
  }
  if (isPvpAiBehavior(d.behavior) && ctx.pvpAiHooks !== undefined) {
    return (
      ctx.pvpAiHooks.onProxyHit(
        ctx,
        rawDmg / Math.max(1, world.player.atk),
        knockSpeed,
        knockDir,
        launchVy,
        hitStun,
        sourceKind,
        moveKey,
        isCrit
      ) > 0
    )
  }

  const p = world.player
  const dmgRes = computePvpDamage(
    { atk: p.atk, crit: p.crit, critMult: p.critMult, atkCapBonus: p.atkCapBonus, heroId: p.heroId as HeroId },
    { def: d.def, critResist: d.critResist, heroId: d.heroId },
    rawDmg / Math.max(1, p.atk),
    moveKey,
    isCrit
  )

  if (d.behavior === 'guard' && d.guardBrokenTimer <= 0) {
    const drain = computePvpGuardDrain(rawDmg / Math.max(1, p.atk), sourceKind, moveKey)
    d.guardStamina = Math.max(0, d.guardStamina - drain)
    d.guardRegenDelay = PVP_GLOBAL.GUARD.REGEN_DELAY_SEC
    world.pvp.stats.blockedHits += 1
    addFloatingText(world, m.x + m.w * 0.5, m.y + 8, `${Math.max(1, Math.round(dmgRes.dmg * 0.15))}`, 'info')
    if (d.guardStamina <= 0) {
      d.guardBrokenTimer = PVP_GLOBAL.GUARD.BREAK_STUN_SEC
      world.pvp.stats.guardBreaks += 1
      addFloatingText(world, m.x + m.w * 0.5, m.y - 10, '破防!', 'weakCrit')
    }
    return false
  }

  const killed = landDummyDamage(ctx, m, dmgRes.dmg, dmgRes.isCrit, moveKey)
  if (d.behavior !== 'stand' && !killed) {
    d.comboHitsTaken += 1
    d.comboDmg += dmgRes.dmg
    d.comboGraceTimer = PVP_GLOBAL.COMBO_GRACE_SEC
    const stun = computePvpHitstun(p.heroId, moveKey, hitStun)
    d.comboStun += stun
    const kSpd = computePvpKnockSpeed(p.heroId, moveKey, knockSpeed, sourceKind, launchVy, !m.grounded)
    const lVy = computePvpLaunchVy(p.heroId, moveKey, launchVy)
    if (d.comboDmg >= m.maxHp * PVP_GLOBAL.COMBO_DMG_CAP_RATIO || d.comboStun >= PVP_GLOBAL.COMBO_STUN_CAP_SEC) {
      knockDownDummy(world, m)
    } else {
      m.hitstunTimer = Math.max(m.hitstunTimer, stun)
      m.knockVx = knockDir * kSpd
      const vRes = computePvpVerticalHit(!m.grounded, d.juggleActive, d.juggleHits, lVy, hit?.guardBreak === true)
      if (vRes.applyVy) {
        m.vy = vRes.vy
        m.grounded = false
        d.juggleActive = vRes.juggleActive
        d.juggleHits = vRes.juggleHits
      }
    }
  }
  return killed
}

export function handlePvpPanelAction(ctx: WorldContext, action: PvpPanelAction): void {
  const { world } = ctx
  if (action === 'toggle_mode') {
    world.pvp.statMode = world.pvp.statMode === 'balanced' ? 'real' : 'balanced'
    recalcPlayerStats(world.player, false, world)
    world.showToast(`已切换属性模式：${getPvpStatModeLabel(world.pvp.statMode)}`, 'info', 2.0)
    world.playSfx('uiClick')
    return
  }
  if (action === 'cycle_behavior') {
    let idx = 0
    for (let i = 0; i < BEHAVIOR_ORDER.length; i++) {
      if (BEHAVIOR_ORDER[i] === world.pvp.dummy.behavior) {
        idx = (i + 1) % BEHAVIOR_ORDER.length
        break
      }
    }
    const next = BEHAVIOR_ORDER[idx]
    world.pvp.dummy.behavior = next
    if (next === 'ai_entry') world.pvp.ai.difficulty = 'entry'
    else if (next === 'ai_master') world.pvp.ai.difficulty = 'master'
    spawnTrainingDummy(ctx)
    resetStatsInArena(world)
    world.showToast(`已切换模式：${getPvpDummyBehaviorLabel(next)}`, 'info', 2.0)
    world.playSfx('uiClick')
    return
  }
  if (action === 'cycle_ai' || action === 'cycle_dummy' || action === 'cycle_template') {
    let idx = 0
    for (let i = 0; i < PLAYABLE_HERO_IDS.length; i++) {
      if (PLAYABLE_HERO_IDS[i] === world.pvp.ai.heroId) {
        idx = (i + 1) % PLAYABLE_HERO_IDS.length
        break
      }
    }
    const nextHero = PLAYABLE_HERO_IDS[idx]
    world.pvp.ai.heroId = nextHero
    world.pvp.dummy.heroId = nextHero
    if (!isPvpAiBehavior(world.pvp.dummy.behavior)) {
      world.pvp.dummy.behavior = world.pvp.ai.difficulty === 'master' ? 'ai_master' : 'ai_entry'
    }
    spawnTrainingDummy(ctx)
    resetStatsInArena(world)
    world.playSfx('uiClick')
    return
  }
  if (action === 'refill_sp') {
    world.player.sp = SP_CONFIG.MAX_SP
    world.playSfx('uiClick')
    return
  }
  if (action === 'reset_stats') {
    resetStatsInArena(world)
    world.playSfx('uiClick')
    return
  }
  if (action === 'toggle_detail') {
    world.pvp.detailOpen = !world.pvp.detailOpen
    world.playSfx('uiClick')
    return
  }
  if (action === 'switch_hero') {
    world.switchHero()
    recalcPlayerStats(world.player, false, world)
    world.playSfx('uiClick')
  }
}

export function leavePvpArena(ctx: WorldContext): void {
  const { world } = ctx
  world.playSfx('portalEnter')
  ctx.requestMapLoad?.(returnTarget.mapId, returnTarget.x, returnTarget.groundY)
}

export function pvpOnMapLoaded(ctx: WorldContext): void {
  const { world } = ctx
  if (world.currentMap.id === PVP_ARENA_MAP_ID) {
    pvpClock = 0
    world.pvp.phase = 'training'
    recalcPlayerStats(world.player, false, world)
    world.player.hp = world.player.maxHp
    world.player.sp = 60
    spawnTrainingDummy(ctx)
    resetStatsInArena(world)
    world.showToast('已进入决斗竞技场！可测试木桩输出或切换 AI 对练', 'info', 3.0)
    return
  }
  if (world.pvp.phase !== 'none') {
    world.pvp.phase = 'none'
    world.pvp.dummy.uid = 0
    world.pvp.ai.active = false
    world.waves = world.waves.filter((w) => w.pvpAiOwned !== true)
    world.heroProjectiles = world.heroProjectiles.filter((pr) => pr.pvpAiOwned !== true)
    world.heroFields = world.heroFields.filter((f) => f.ownerSlot <= 0)
    recalcPlayerStats(world.player, world.currentMap.isSafeZone, world)
  }
}

export function pvpStepVictim(world: MapleWorld, dt: number): void {
  if (world.pvp.phase !== 'training') return
  pvpClock += dt
  const s = world.pvp.stats
  const now = pvpClock
  while (s.recent.length > 0 && now - s.recent[0].t > STATS_RECENT_WINDOW_SEC) {
    s.recent.shift()
  }
  let peakSum = 0
  for (let i = 0; i < s.recent.length; i++) {
    if (now - s.recent[i].t <= STATS_PEAK_WINDOW_SEC) peakSum += s.recent[i].dmg
  }
  const curPeak = peakSum / STATS_PEAK_WINDOW_SEC
  if (curPeak > s.peakDps3) s.peakDps3 = curPeak
  if (s.comboHits > 0 && s.lastHitAt >= 0 && now - s.lastHitAt > STAND_COMBO_GAP_SEC) {
    if (world.pvp.dummy.behavior === 'stand') closeStatsCombo(world)
  }

  const m = findDummyEntity(world)
  if (m === undefined) return
  if (m.hurtFlashTimer > 0) m.hurtFlashTimer = Math.max(0, m.hurtFlashTimer - dt)
  if (isPvpAiBehavior(world.pvp.dummy.behavior)) return

  const d = world.pvp.dummy
  if (d.protectTimer > 0) d.protectTimer = Math.max(0, d.protectTimer - dt)
  if (d.guardBrokenTimer > 0) d.guardBrokenTimer = Math.max(0, d.guardBrokenTimer - dt)
  if (d.guardRegenDelay > 0) {
    d.guardRegenDelay = Math.max(0, d.guardRegenDelay - dt)
  } else if (d.guardStamina < PVP_GLOBAL.GUARD.MAX_STAMINA) {
    d.guardStamina = Math.min(PVP_GLOBAL.GUARD.MAX_STAMINA, d.guardStamina + PVP_GLOBAL.GUARD.REGEN_PER_SEC * dt)
  }
  if (d.comboGraceTimer > 0) {
    d.comboGraceTimer = Math.max(0, d.comboGraceTimer - dt)
    if (d.comboGraceTimer <= 0 && m.grounded) {
      d.comboHitsTaken = 0
      d.comboDmg = 0
      d.comboStun = 0
      d.juggleActive = false
      d.juggleHits = 0
      closeStatsCombo(world)
    }
  }
  if (m.hitstunTimer > 0) m.hitstunTimer = Math.max(0, m.hitstunTimer - dt)

  if (!m.grounded || Math.abs(m.knockVx) > 1) {
    const prevBottom = m.y + m.h
    m.x += m.knockVx * dt
    m.knockVx *= Math.pow(0.001, dt)
    if (Math.abs(m.knockVx) < 4) m.knockVx = 0
    m.x = clamp(m.x, DUMMY_EDGE_PAD, world.currentMap.width - m.w - DUMMY_EDGE_PAD)
    if (!m.grounded) {
      m.vy = Math.min(CONFIG.PLAYER.MAX_FALL_SPEED, m.vy + CONFIG.PLAYER.GRAVITY * dt)
      m.y += m.vy * dt
      const plat = findLandingPlatform(world.currentMap.platforms, m.x, m.w, m.vy, prevBottom, m.y + m.h, false)
      if (plat !== undefined) {
        m.y = plat.y - m.h
        m.vy = 0
        m.grounded = true
      }
    }
  }
}
