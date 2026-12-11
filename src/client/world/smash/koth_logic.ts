/**
 * 矿脉抢点（KOTH）- 规则步进、占点积分、血量击杀结算与 AI 目标决策
 */

import { getHeroKit, STAMINA_CONFIG, type HeroId } from '../../characters/index'
import { CONFIG } from '../../config'
import { enterFighterHurtState, isFighterCounterHitWindow } from '../fighter_shared'
import {
  computePvpDamage,
  computePvpHitstun,
  computePvpKnockSpeed,
  computePvpLaunchVy
} from '../pvp_rules'
import type { MapleWorld, PlayerState, WorldContext } from '../types'
import { addFloatingText, clamp, isLocalSmashSlot, pushCombatVfx, setCombatCallout } from '../utils'
import { KOTH_MATCH, KOTH_ZONES, type KothZoneDef } from './koth_rules'
import {
  applyHeavyShieldBreakIfNoelle,
  applySmashComboProtectEscape,
  evaluateMultiAttackerReduction,
  evaluateSmashComboProtection,
  isHeavyBreakerMove,
  resolveSmashElementalReaction,
  tryGrantDodgeHeavyOnInvulnHit,
  tryJustDodgeOnHit
} from './smash_interactions'
import { getMatchPaceStage, KOTH_ARENA_MAP_ID, SMASH_MATCH } from './smash_rules'
import type { KothZoneOwner, SmashFighterState, SmashState } from './smash_types'

export function getKothSpawnPos(
  team: 'red' | 'blue' | 'ffa',
  teamIdx: number
): { readonly x: number; readonly y: number; readonly facing: 1 | -1 } {
  const offset = (teamIdx % 2) * 56
  if (team === 'blue') {
    return { x: KOTH_MATCH.BLUE_SPAWN_X - offset, y: KOTH_MATCH.SPAWN_Y, facing: -1 }
  }
  return { x: KOTH_MATCH.RED_SPAWN_X + offset, y: KOTH_MATCH.SPAWN_Y, facing: 1 }
}

export function isBoxInsideKothZone(
  box: { readonly x: number; readonly y: number; readonly w: number; readonly h: number },
  zone: KothZoneDef
): boolean {
  const cx = box.x + box.w * 0.5
  const footY = box.y + box.h
  return (
    cx >= zone.x && cx <= zone.x + zone.w && footY >= zone.y - 24 && footY <= zone.y + zone.h + 12
  )
}

export function pickNextKothZoneIdx(curIdx: 0 | 1 | 2): 0 | 1 | 2 {
  const roll = Math.random() < 0.5 ? 1 : 2
  return ((curIdx + roll) % 3) as 0 | 1 | 2
}

export function resolveKothHitOnActor(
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
  defender: SmashFighterState,
  defActor: PlayerState,
  moveKey: string,
  mult: number,
  knockX: number,
  knockDir: 1 | -1,
  launchY: number,
  sourceKind: string,
  forceCrit = false,
  hasGale = false,
  overrideIsAirSpike = false,
  overrideDodgeHeavy = false
): { readonly hitResult: 0 | 1 | 2; readonly dmg: number; readonly killed: boolean } {
  const { world } = ctx
  if (!defender.alive || defender.respawnInvulnTimer > 0) {
    return { hitResult: 0, dmg: 0, killed: false }
  }
  if (tryJustDodgeOnHit(world, defender, defActor)) {
    return { hitResult: 0, dmg: 0, killed: false }
  }
  if (defActor.invulnTimer > 0) {
    tryGrantDodgeHeavyOnInvulnHit(world, defActor)
    return { hitResult: 0, dmg: 0, killed: false }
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
      floatText: (t, k, oy = -26) =>
        addFloatingText(world, defActor.x + defActor.w * 0.5, defActor.y + oy, t, k),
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
    isHeavy,
    attackerSlot
  )

  let crystalDmgMult = 1
  let crystalKnockMult = 1
  if (defender.crystalShield > 0 && defender.crystalShieldTimer > 0) {
    defender.crystalShield = 0
    defender.crystalShieldTimer = 0
    crystalDmgMult = SMASH_MATCH.CRYSTAL_DMG_REDUCE
    crystalKnockMult = SMASH_MATCH.CRYSTAL_KNOCK_REDUCE
  }
  const allyGuardDmgMult = defender.allyGuardTimer > 0 ? SMASH_MATCH.ALLY_GUARD_DMG_REDUCE : 1
  const allyGuardKnockMult = defender.allyGuardTimer > 0 ? SMASH_MATCH.ALLY_GUARD_KNOCK_REDUCE : 1

  const counterHit = isFighterCounterHitWindow(
    defActor.heroId,
    defActor.actionState,
    defActor.actionTime
  )
  const galeMult = hasGale ? SMASH_MATCH.GALE_DMG_MULT : 1
  const defReduce = defender.nectarBuffTimer > 0 ? SMASH_MATCH.NECTAR_DMG_REDUCE : 1
  const paceStage =
    world.currentMap.id === KOTH_ARENA_MAP_ID && world.smash.phase === 'fighting'
      ? getMatchPaceStage(world.smash.matchTimer)
      : 0
  const multiAtkMult = evaluateMultiAttackerReduction(world, defender, attackerSlot)
  const paceDmgMult = paceStage === 1 ? CONFIG.SMASH.ACCEL_MULT : 1
  const paceKnockMult = (paceStage === 2 ? 1.45 : paceStage === 1 ? 1.18 : 1) * (multiAtkMult < 1 ? 0.78 : 1)
  const rawFinalDmg = Math.max(
    1,
    Math.round(
      dmgRes.dmg *
        (counterHit ? 1.12 : 1) *
        galeMult *
        defReduce *
        crystalDmgMult *
        allyGuardDmgMult *
        comboRes.dmgMult *
        multiAtkMult *
        paceDmgMult
    )
  )
  const finalDmg = paceStage === 2 ? Math.max(defActor.hp, defActor.maxHp) : rawFinalDmg
  defActor.hp = Math.max(0, defActor.hp - finalDmg)
  if (paceStage === 2) {
    addFloatingText(world, defActor.x + defActor.w * 0.5, defActor.y - 40, '一击必杀!', 'crit')
  } else if (counterHit) {
    const atkIsLocal = isLocalSmashSlot(world, attackerSlot)
    if (defender.isPlayer || atkIsLocal) {
      world.hitstopTimer = Math.max(world.hitstopTimer, 0.085)
      world.shakeTimer = Math.max(world.shakeTimer, 0.12)
      world.shakeAmp = Math.max(world.shakeAmp, 4.4)
      pushCombatVfx(
        world,
        'counter_flash',
        defActor.x + defActor.w * 0.5,
        defActor.y + defActor.h * 0.5,
        36,
        0.22,
        'pyro'
      )
      if (atkIsLocal) {
        setCombatCallout(world, '★ 破招!', '打断对手 · 增伤', 'crimson')
      } else {
        setCombatCallout(world, '✕ 被破招!', '出招被打断', 'red')
      }
    }
  }
  defender.lastAttackerSlot = attackerSlot
  defender.lastHitTime = world.worldTime

  let suctionActor: PlayerState | undefined
  if (inSuctionCoop) {
    for (let si = 0; si < world.smash.fighters.length; si++) {
      const sf = world.smash.fighters[si]
      if (sf.slot === defender.suctionOwnerSlot) {
        suctionActor = sf.isPlayer ? world.player : sf.actor
        break
      }
    }
  }
  const keepInVortex = inSuctionCoop && suctionActor?.actionState === 'skill_hold'

  const knockMult =
    (defHooks.getIncomingKnockMult?.(defActor) ?? 1) *
    crystalKnockMult *
    allyGuardKnockMult *
    (keepInVortex ? 0.25 : 1)
  const hasSuperArmor = !heavyBrokeShield && defHooks.isHurtSuperArmor?.(defActor) === true
  const kSpeed =
    computePvpKnockSpeed(
      atkHeroId,
      moveKey,
      knockX * elemMult,
      sourceKind,
      launchY,
      !defActor.grounded
    ) * paceKnockMult
  const lVy = computePvpLaunchVy(atkHeroId, moveKey, launchY)
  const rawHitstun = heavyBrokeShield
    ? Math.max(computePvpHitstun(atkHeroId, moveKey, 0.24), 1.0)
    : computePvpHitstun(atkHeroId, moveKey, 0.24)
  const hitstun = Math.max(0.12, rawHitstun * comboRes.stunMult)

  defActor.hurtBlinkTimer = CONFIG.PLAYER.HURT_BLINK_SEC
  if (comboRes.triggeredProtect) {
    applySmashComboProtectEscape(world, defActor, knockDir)
  } else {
    if (isAirSpike && !defActor.grounded) {
      defActor.vx = knockDir * Math.min(kSpeed * knockMult, 220)
      defActor.vy = SMASH_MATCH.AIR_SPIKE_VY
      if (defender.isPlayer || isLocalSmashSlot(world, attackerSlot)) {
        pushCombatVfx(
          world,
          'spike_impact',
          defActor.x + defActor.w * 0.5,
          defActor.y + defActor.h * 0.5,
          36,
          0.22
        )
      }
    } else {
      defActor.vx = knockDir * kSpeed * knockMult
      if (lVy < 0 || (isAirSpike && defActor.grounded)) {
        defActor.vy =
          isAirSpike && defActor.grounded ? -240 : lVy * knockMult * comboRes.launchVyMult
        defActor.grounded = false
      }
    }
    if (!hasSuperArmor) {
      enterFighterHurtState(defActor, hitstun, heavyBrokeShield)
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
        defActor.hp <= 0
      )
    }
  }

  const defCx = defActor.x + defActor.w * 0.5
  world.playSfx(dmgRes.isCrit || counterHit || heavyBrokeShield ? 'hitCrit' : 'hitNormal')
  addFloatingText(
    world,
    defCx,
    defActor.y - 16,
    dmgRes.isCrit ? `-${finalDmg}!` : `-${finalDmg}`,
    dmgRes.isCrit ? 'crit' : 'playerHit'
  )

  return { hitResult: dmgRes.isCrit ? 2 : 1, dmg: finalDmg, killed: defActor.hp <= 0 }
}

export function respawnKothFighter(world: MapleWorld, f: SmashFighterState, teamIdx: number): void {
  f.alive = true
  f.lastAttackerSlot = -1
  f.lastHitTime = -100
  f.lastCombatTime = -100
  f.outOfCombatHealAccum = 0
  f.galeBuffTimer = 0
  f.nectarBuffTimer = 0
  f.heldOrb = ''
  f.guardStamina = 100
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
  f.respawnInvulnTimer = KOTH_MATCH.RESPAWN_INVULN_SEC

  const actor = f.isPlayer ? world.player : f.actor
  if (actor === undefined) return
  const sp = getKothSpawnPos(f.team, teamIdx)
  actor.x = sp.x - actor.w * 0.5
  actor.y = sp.y - actor.h
  actor.vx = 0
  actor.vy = 0
  actor.facing = sp.facing
  actor.grounded = true
  actor.jumpsLeft = 2
  actor.knockbackTimer = 0
  actor.hardStun = false
  actor.dodgeHeavyTimer = 0
  actor.dodgeHeavySwing = false
  actor.invulnTimer = KOTH_MATCH.RESPAWN_INVULN_SEC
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
}

function awardKothTeamScore(
  smash: SmashState,
  team: 'red' | 'blue',
  gain: number,
  activeZone: KothZoneDef | undefined,
  getHitBox: (
    f: SmashFighterState
  ) =>
    | { readonly x: number; readonly y: number; readonly w: number; readonly h: number }
    | undefined
): void {
  const koth = smash.koth
  if (team === 'red') {
    koth.redScore = clamp(koth.redScore + gain, 0, KOTH_MATCH.TARGET_SCORE)
  } else {
    koth.blueScore = clamp(koth.blueScore + gain, 0, KOTH_MATCH.TARGET_SCORE)
  }
  if (activeZone === undefined) return
  for (let i = 0; i < smash.fighters.length; i++) {
    const f = smash.fighters[i]
    if (f.alive && f.team === team) {
      const box = getHitBox(f)
      if (box !== undefined && isBoxInsideKothZone(box, activeZone)) f.capPoints += gain
    }
  }
}

function grantTeamSp(world: MapleWorld, team: 'red' | 'blue', spAmt: number): void {
  for (let i = 0; i < world.smash.fighters.length; i++) {
    const f = world.smash.fighters[i]
    if (!f.alive || f.team !== team) continue
    const actor = f.isPlayer ? world.player : f.actor
    if (actor !== undefined) {
      actor.sp = Math.min(actor.maxSp, actor.sp + spAmt)
    }
  }
}

export function stepKothZonesAndScore(
  world: MapleWorld,
  smash: SmashState,
  dt: number,
  getHitBox: (
    f: SmashFighterState
  ) =>
    { readonly x: number; readonly y: number; readonly w: number; readonly h: number } | undefined,
  getActor?: (f: SmashFighterState) => PlayerState | undefined,
  onFighterKilled?: (f: SmashFighterState) => void
): boolean {
  const koth = smash.koth
  if (koth.pillarHitFlashTimer > 0) {
    koth.pillarHitFlashTimer = Math.max(0, koth.pillarHitFlashTimer - dt)
  }
  const paceStage = getMatchPaceStage(smash.matchTimer)
  const capMult =
    paceStage === 2
      ? CONFIG.SMASH.SUDDEN_DEATH_KOTH_CAP_MULT
      : paceStage === 1
        ? CONFIG.SMASH.ACCEL_MULT
        : 1
  const ejectBonus =
    paceStage === 2 ? 5 : paceStage === 1 ? 3 : KOTH_MATCH.EJECT_BONUS_SCORE

  koth.redBoostTimer = Math.max(0, koth.redBoostTimer - dt)
  koth.blueBoostTimer = Math.max(0, koth.blueBoostTimer - dt)
  koth.cannonBlastFxTimer = Math.max(0, koth.cannonBlastFxTimer - dt)
  koth.zoneTimer -= dt
  if (koth.zoneTimer <= 0) {
    koth.activeZoneIdx = koth.nextZoneIdx
    koth.nextZoneIdx = pickNextKothZoneIdx(koth.activeZoneIdx)
    koth.zoneTimer = KOTH_MATCH.ZONE_ROTATE_SEC
    for (let i = 0; i < smash.fighters.length; i++) {
      smash.fighters[i].wasInKothZone = false
    }
    const z = KOTH_ZONES[koth.activeZoneIdx]
    smash.koBannerText = `◈ 矿点切换 → ${z.label}!`
    smash.koBannerTimer = 2.4
    world.playSfx('uiClick')
  }

  const activeZone = KOTH_ZONES[koth.activeZoneIdx]
  let redInZone = 0
  let blueInZone = 0
  for (let i = 0; i < smash.fighters.length; i++) {
    const f = smash.fighters[i]
    f.kothEjectCdTimer = Math.max(0, f.kothEjectCdTimer - dt)
    if (!f.alive) {
      f.wasInKothZone = false
      continue
    }
    const box = getHitBox(f)
    if (box === undefined) continue
    const inZone = isBoxInsideKothZone(box, activeZone)
    if (
      f.wasInKothZone &&
      !inZone &&
      f.kothEjectCdTimer <= 0 &&
      world.worldTime - f.lastHitTime <= 1.25
    ) {
      let attacker: SmashFighterState | undefined
      for (let ai = 0; ai < smash.fighters.length; ai++) {
        if (smash.fighters[ai].slot === f.lastAttackerSlot) {
          attacker = smash.fighters[ai]
          break
        }
      }
      if (
        attacker !== undefined &&
        (attacker.team === 'red' || attacker.team === 'blue') &&
        attacker.team !== f.team
      ) {
        f.kothEjectCdTimer = KOTH_MATCH.EJECT_CD_SEC
        awardKothTeamScore(smash, attacker.team, ejectBonus, undefined, getHitBox)
        attacker.capPoints += ejectBonus
        if (attacker.isPlayer || f.isPlayer) {
          addFloatingText(world, box.x + box.w * 0.5, box.y - 26, `+${ejectBonus}分`, 'sp')
        }
        world.playSfx('uiClick')
      }
    }
    f.wasInKothZone = inZone
    if (inZone) {
      if (f.team === 'red') redInZone += 1
      else if (f.team === 'blue') blueInZone += 1
    }
  }

  // 纯争夺冻结：只要双方均有人在圈内，占点进度完全冻结
  let owner: KothZoneOwner = 'idle'
  koth.contestLeader = ''
  if (redInZone > 0 && blueInZone > 0) {
    owner = 'contested'
  } else if (redInZone > 0) {
    owner = 'red'
    awardKothTeamScore(
      smash,
      'red',
      KOTH_MATCH.CAP_RATE_PER_SEC * capMult * dt,
      activeZone,
      getHitBox
    )
  } else if (blueInZone > 0) {
    owner = 'blue'
    awardKothTeamScore(
      smash,
      'blue',
      KOTH_MATCH.CAP_RATE_PER_SEC * capMult * dt,
      activeZone,
      getHitBox
    )
  }
  koth.zoneState = owner

  // 侧翼「破阵晶柱」生成、充能与破阵震荡炮轰击
  if (!koth.pillarActive && !koth.cannonActive) {
    koth.pillarSpawnTimer -= dt
    if (koth.pillarSpawnTimer <= 0) {
      const candidates: Array<0 | 1 | 2> = []
      const allZones: readonly (0 | 1 | 2)[] = [0, 1, 2]
      for (let zi = 0; zi < allZones.length; zi++) {
        if (allZones[zi] !== koth.activeZoneIdx) candidates.push(allZones[zi])
      }
      const pIdx = candidates[Math.floor(Math.random() * candidates.length)] ?? 0
      const pz = KOTH_ZONES[pIdx]
      koth.pillarActive = true
      koth.pillarZoneIdx = pIdx
      koth.pillarX = pz.x + pz.w * 0.5
      koth.pillarY = pz.y + pz.h
      koth.pillarProgress = 0
      koth.pillarCapTeam = ''
      smash.koBannerText = `◆ ${pz.label} 刷新破阵晶柱!`
      smash.koBannerTimer = 2.4
      world.playSfx('uiClick')
    }
  } else if (koth.pillarActive) {
    let redNear = 0
    let blueNear = 0
    for (let i = 0; i < smash.fighters.length; i++) {
      const f = smash.fighters[i]
      if (!f.alive) continue
      const box = getHitBox(f)
      if (box === undefined) continue
      const cx = box.x + box.w * 0.5
      const footY = box.y + box.h
      if (
        Math.abs(cx - koth.pillarX) <= KOTH_MATCH.PILLAR_RADIUS &&
        Math.abs(footY - koth.pillarY) <= 95
      ) {
        if (f.team === 'red') redNear += 1
        else if (f.team === 'blue') blueNear += 1
      }
    }
    const soloTeam: '' | 'red' | 'blue' =
      redNear > 0 && blueNear === 0 ? 'red' : blueNear > 0 && redNear === 0 ? 'blue' : ''
    if (soloTeam !== '') {
      if (koth.pillarCapTeam === '' || koth.pillarCapTeam === soloTeam) {
        koth.pillarCapTeam = soloTeam
        koth.pillarProgress = Math.min(
          100,
          koth.pillarProgress + KOTH_MATCH.PILLAR_CAP_RATE_PER_SEC * dt
        )
      } else {
        koth.pillarProgress = Math.max(
          0,
          koth.pillarProgress - KOTH_MATCH.PILLAR_CAP_RATE_PER_SEC * dt
        )
        if (koth.pillarProgress <= 0) koth.pillarCapTeam = soloTeam
      }
    }
    if (
      koth.pillarProgress >= 100 &&
      (koth.pillarCapTeam === 'red' || koth.pillarCapTeam === 'blue')
    ) {
      const capTeam = koth.pillarCapTeam
      koth.pillarActive = false
      koth.pillarSpawnTimer =
        paceStage >= 1 ? KOTH_MATCH.PILLAR_RESPAWN_ACCEL_SEC : KOTH_MATCH.PILLAR_RESPAWN_DELAY_SEC
      koth.pillarProgress = 0
      koth.pillarCapTeam = ''
      grantTeamSp(world, capTeam, KOTH_MATCH.PILLAR_TEAM_SP_GAIN)
      koth.cannonActive = true
      koth.cannonTeam = capTeam
      koth.cannonTargetZoneIdx = koth.activeZoneIdx
      koth.cannonTimer = KOTH_MATCH.CANNON_TELEGRAPH_SEC
      const tz = KOTH_ZONES[koth.cannonTargetZoneIdx]
      smash.phaseBannerTitle = '▲ 破阵震荡炮锁定!'
      smash.phaseBannerSub = `${capTeam === 'red' ? '红队' : '蓝队'}锁定 ${tz.label} · ${KOTH_MATCH.CANNON_TELEGRAPH_SEC.toFixed(1)}s 后轰击清圈!`
      smash.phaseBannerTone = 'warn'
      smash.phaseBannerTimer = 2.0
      smash.koBannerText = `▲ ${capTeam === 'red' ? '红队' : '蓝队'}启动破阵炮!`
      smash.koBannerTimer = 2.0
      world.playSfx('uiClick')
    }
  }

  if (koth.cannonActive) {
    koth.cannonTimer = Math.max(0, koth.cannonTimer - dt)
    if (koth.cannonTimer <= 0) {
      const targetZone = KOTH_ZONES[koth.cannonTargetZoneIdx]
      const cannonTeam = koth.cannonTeam === 'blue' ? 'blue' : 'red'
      koth.cannonActive = false
      koth.cannonBlastFxTimer = 0.6
      const bonus =
        paceStage === 2
          ? KOTH_MATCH.CANNON_BONUS_SCORE_SUDDEN
          : paceStage === 1
            ? KOTH_MATCH.CANNON_BONUS_SCORE_ACCEL
            : KOTH_MATCH.CANNON_BONUS_SCORE_NORMAL
      awardKothTeamScore(smash, cannonTeam, bonus, undefined, getHitBox)
      const zoneCx = targetZone.x + targetZone.w * 0.5
      for (let i = 0; i < smash.fighters.length; i++) {
        const f = smash.fighters[i]
        if (!f.alive || f.team === cannonTeam || f.respawnInvulnTimer > 0) continue
        const box = getHitBox(f)
        if (box === undefined || !isBoxInsideKothZone(box, targetZone)) continue
        const actor = getActor?.(f)
        if (actor === undefined || actor.invulnTimer > 0) continue
        if (actor.heroId === 'noelle' && actor.heroRuntime !== undefined) {
          const rt = actor.heroRuntime as { shieldTimer?: number }
          if ((rt.shieldTimer ?? 0) > 0) rt.shieldTimer = 0
        }
        const dmg =
          paceStage === 2
            ? Math.max(actor.hp, actor.maxHp)
            : Math.max(1, Math.round(actor.maxHp * KOTH_MATCH.CANNON_BLAST_DAMAGE_RATIO))
        actor.hp = Math.max(0, actor.hp - dmg)
        const dir: 1 | -1 = actor.x + actor.w * 0.5 >= zoneCx ? 1 : -1
        actor.vx = dir * KOTH_MATCH.CANNON_BLAST_KNOCK_X
        actor.vy = KOTH_MATCH.CANNON_BLAST_LAUNCH_Y
        actor.grounded = false
        enterFighterHurtState(actor, 0.72, true)
        actor.trailSamples.length = 0
        addFloatingText(world, actor.x + actor.w * 0.5, actor.y - 30, `-${dmg}`, 'crit')
        if (actor.hp <= 0) {
          onFighterKilled?.(f)
        }
      }
      world.shakeTimer = Math.max(world.shakeTimer, 0.28)
      world.shakeAmp = Math.max(world.shakeAmp, 10)
      world.playSfx('stageClear')
      smash.phaseBannerTitle = `★ ${cannonTeam === 'red' ? '红队' : '蓝队'}破阵炮命中!`
      smash.phaseBannerSub = `${targetZone.label} 敌军已被轰飞清圈 · 奖励 +${bonus} 分 & 全队 +${KOTH_MATCH.PILLAR_TEAM_SP_GAIN} 能量!`
      smash.phaseBannerTone = 'warn'
      smash.phaseBannerTimer = 2.0
    }
  }

  return koth.redScore >= KOTH_MATCH.TARGET_SCORE || koth.blueScore >= KOTH_MATCH.TARGET_SCORE
}

export function getKothAiObjectivePoint(
  smash: SmashState,
  fighter: SmashFighterState
): { readonly x: number; readonly y: number; readonly activeZone: KothZoneDef } {
  const koth = smash.koth
  const activeZone = KOTH_ZONES[koth.activeZoneIdx]
  if (koth.pillarActive) {
    let allyInMainZone = false
    for (let i = 0; i < smash.fighters.length; i++) {
      const f = smash.fighters[i]
      if (f.slot !== fighter.slot && f.alive && f.team === fighter.team && f.wasInKothZone) {
        allyInMainZone = true
        break
      }
    }
    if (
      fighter.heroId === 'tartaglia' ||
      fighter.heroId === 'diluc' ||
      allyInMainZone ||
      koth.zoneState === 'contested' ||
      (koth.zoneState !== 'idle' && koth.zoneState !== fighter.team)
    ) {
      return { x: koth.pillarX, y: koth.pillarY, activeZone }
    }
  }
  // 切换前 5 秒预判转点（若当前不在争夺或为机动刺客，提前向下一矿点移动）
  const targetZone =
    koth.zoneTimer <= KOTH_MATCH.ZONE_PREVIEW_SEC &&
    (koth.zoneState !== 'contested' || fighter.heroId === 'tartaglia' || fighter.heroId === 'diluc')
      ? KOTH_ZONES[koth.nextZoneIdx]
      : activeZone
  const cx = targetZone.x + targetZone.w * 0.5
  const footY = targetZone.y + targetZone.h
  return { x: cx, y: footY, activeZone }
}
