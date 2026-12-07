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
import { addFloatingText, clamp } from '../utils'
import { KOTH_MATCH, KOTH_ZONES, type KothZoneDef } from './koth_rules'
import { SMASH_MATCH } from './smash_rules'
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
  atkActorForSp: PlayerState | undefined,
  defender: SmashFighterState,
  defActor: PlayerState,
  moveKey: string,
  mult: number,
  knockX: number,
  knockDir: 1 | -1,
  launchY: number,
  sourceKind: string,
  forceCrit = false,
  hasGale = false
): { readonly hitResult: 0 | 1 | 2; readonly dmg: number; readonly killed: boolean } {
  const { world } = ctx
  if (!defender.alive || defender.respawnInvulnTimer > 0 || defActor.invulnTimer > 0) {
    return { hitResult: 0, dmg: 0, killed: false }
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
    mult,
    moveKey,
    forceCrit
  )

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

  const counterHit = isFighterCounterHitWindow(
    defActor.heroId,
    defActor.actionState,
    defActor.actionTime
  )
  const galeMult = hasGale ? SMASH_MATCH.GALE_DMG_MULT : 1
  const defReduce = defender.nectarBuffTimer > 0 ? SMASH_MATCH.NECTAR_DMG_REDUCE : 1
  const finalDmg = Math.max(
    1,
    Math.round(dmgRes.dmg * (counterHit ? 1.12 : 1) * galeMult * defReduce)
  )
  defActor.hp = Math.max(0, defActor.hp - finalDmg)
  defender.lastAttackerSlot = attackerSlot
  defender.lastHitTime = world.worldTime

  const knockMult = defHooks.getIncomingKnockMult?.(defActor) ?? 1
  const hasSuperArmor = defHooks.isHurtSuperArmor?.(defActor) === true
  const kSpeed = computePvpKnockSpeed(
    atkHeroId,
    moveKey,
    knockX,
    sourceKind,
    launchY,
    !defActor.grounded
  )
  const lVy = computePvpLaunchVy(atkHeroId, moveKey, launchY)
  const hitstun = computePvpHitstun(atkHeroId, moveKey, 0.24)

  defActor.vx = knockDir * kSpeed * knockMult
  if (lVy < 0) {
    defActor.vy = lVy * knockMult
    defActor.grounded = false
  }
  defActor.hurtBlinkTimer = CONFIG.PLAYER.HURT_BLINK_SEC
  if (!hasSuperArmor) {
    enterFighterHurtState(defActor, hitstun)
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

  if (atkActorForSp !== undefined) {
    atkActorForSp.sp = Math.min(atkActorForSp.maxSp, atkActorForSp.sp + 10)
  }

  const defCx = defActor.x + defActor.w * 0.5
  world.playSfx(dmgRes.isCrit || counterHit ? 'hitCrit' : 'hitNormal')
  addFloatingText(
    world,
    defCx,
    defActor.y - 16,
    dmgRes.isCrit ? `暴击 -${finalDmg}!` : `-${finalDmg}`,
    dmgRes.isCrit ? 'crit' : 'playerHit'
  )

  return { hitResult: dmgRes.isCrit ? 2 : 1, dmg: finalDmg, killed: defActor.hp <= 0 }
}

export function respawnKothFighter(world: MapleWorld, f: SmashFighterState, teamIdx: number): void {
  f.alive = true
  f.lastAttackerSlot = -1
  f.galeBuffTimer = 0
  f.nectarBuffTimer = 0
  f.heldOrb = ''
  f.guardStamina = 100
  f.guardBrokenTimer = 0
  f.dodgeChainCount = 0
  f.dodgeChainResetTimer = 0
  f.riptideTimer = 0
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
  addFloatingText(world, actor.x + actor.w * 0.5, actor.y - 20, '★ 复活出击', 'sp')
}

export function stepKothZonesAndScore(
  world: MapleWorld,
  smash: SmashState,
  dt: number,
  getHitBox: (
    f: SmashFighterState
  ) =>
    { readonly x: number; readonly y: number; readonly w: number; readonly h: number } | undefined
): boolean {
  const koth = smash.koth
  koth.zoneTimer -= dt
  if (koth.zoneTimer <= 0) {
    koth.activeZoneIdx = koth.nextZoneIdx
    koth.nextZoneIdx = pickNextKothZoneIdx(koth.activeZoneIdx)
    koth.zoneTimer = KOTH_MATCH.ZONE_ROTATE_SEC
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
    if (!f.alive) continue
    const box = getHitBox(f)
    if (box === undefined) continue
    if (isBoxInsideKothZone(box, activeZone)) {
      if (f.team === 'red') redInZone += 1
      else if (f.team === 'blue') blueInZone += 1
    }
  }

  let owner: KothZoneOwner = 'idle'
  if (redInZone > 0 && blueInZone > 0) {
    owner = 'contested'
  } else if (redInZone > 0) {
    owner = 'red'
    const gain = KOTH_MATCH.CAP_RATE_PER_SEC * dt
    koth.redScore = clamp(koth.redScore + gain, 0, KOTH_MATCH.TARGET_SCORE)
    for (let i = 0; i < smash.fighters.length; i++) {
      const f = smash.fighters[i]
      if (f.alive && f.team === 'red') {
        const box = getHitBox(f)
        if (box !== undefined && isBoxInsideKothZone(box, activeZone)) f.capPoints += gain
      }
    }
  } else if (blueInZone > 0) {
    owner = 'blue'
    const gain = KOTH_MATCH.CAP_RATE_PER_SEC * dt
    koth.blueScore = clamp(koth.blueScore + gain, 0, KOTH_MATCH.TARGET_SCORE)
    for (let i = 0; i < smash.fighters.length; i++) {
      const f = smash.fighters[i]
      if (f.alive && f.team === 'blue') {
        const box = getHitBox(f)
        if (box !== undefined && isBoxInsideKothZone(box, activeZone)) f.capPoints += gain
      }
    }
  }
  koth.zoneState = owner

  if (koth.redScore >= KOTH_MATCH.TARGET_SCORE || koth.blueScore >= KOTH_MATCH.TARGET_SCORE) {
    return true
  }
  if (smash.matchTimer <= 0) {
    if (!koth.overtime && Math.abs(koth.redScore - koth.blueScore) < 0.5) {
      koth.overtime = true
      koth.overtimeTimer = KOTH_MATCH.OVERTIME_SEC
      smash.koBannerText = '★ 加时绝杀! 率先领先获胜!'
      smash.koBannerTimer = 2.6
      return false
    }
    if (koth.overtime) {
      koth.overtimeTimer = Math.max(0, koth.overtimeTimer - dt)
      if (Math.abs(koth.redScore - koth.blueScore) >= 1 || koth.overtimeTimer <= 0) {
        return true
      }
      return false
    }
    return true
  }
  return false
}

export function getKothAiObjectivePoint(
  smash: SmashState,
  fighter: SmashFighterState
): { readonly x: number; readonly y: number; readonly activeZone: KothZoneDef } {
  const koth = smash.koth
  const activeZone = KOTH_ZONES[koth.activeZoneIdx]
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
