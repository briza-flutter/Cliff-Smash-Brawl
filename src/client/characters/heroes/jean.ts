/**
 * 琴 (Jean) - 风系长按吸附吹飞 HeroKit（1:1 还原 previews/q (4).html）
 */

import {
  HERO_HUD_ICON_IDS,
  SP_CONFIG,
  type ActionInputKind,
  type HeroCombatBehavior,
  type HeroCombatHooks,
  type HeroHookContext,
  type HeroKit,
  type MoveBalanceDef
} from '../combat_types'
import { renderJeanRig } from '../rigs/jean_rig'
import type { HeroProto, WeaponProto } from '../types'

const SKILL_CD_SEC = 4.8
const HOLD_MAX_SEC = 1.2

export const JEAN_PROTO: HeroProto = {
  id: 'jean',
  name: '琴',
  title: '蒲公英骑士 · 代理团长',
  roleTag: '风系 · 吸附地形杀',
  weaponName: '风鹰剑',
  weaponIconId: 102012,
  armorName: '西风骑士团礼装',
  badgeText: '风',
  themeColor: [52, 211, 153, 255],
  summary: 'E风压剑可长按持续吸附敌人至剑尖并蓄力吹飞，Q展开6秒蒲公英之风领域！',
  skillHints: [
    '普攻：西风剑术3连（第3段风涡将敌人挑起浮空）',
    'E：风压剑（长按吸人蓄力，松开或蓄满轰出风压炮）',
    'Q：蒲公英之风（震飞周身 + 6秒蒲公英领域弹退敌方）',
    '闪避：疾风迅步（消耗体力，无敌帧取消后摇）'
  ],
  moveGuide: [
    '普攻 A1→A2→A3：快斩→反手上撩→前刺风涡挑飞，极易衔接 E 吹飞（+10/+12/+14能量）',
    '战技 E（CD 3.8s）：按住 E 持续吸附前方敌人，松开（或蓄满1.2s）放出强力风压炮（+22能量）',
    '爆发 Q（100能量）：高举风鹰剑震飞周围敌人，展开6s蒲公英领域弹退来敌并降低自身击飞值',
    '闪避：疾风迅步自带无敌帧与体力脱离受击，无敌闪避躲过攻击后2.2s内下次普攻为重击（可破盾拼刀）',
    '下落攻击（空中 ↓+普攻）：陨击下砸，附带重击破盾与拼刀压制'
  ],
  portraitKind: 'jean',
  w: 44,
  h: 70,
  baseHp: 560,
  baseAtk: 104,
  baseDef: 28,
  baseCrit: 0.16,
  moveSpeed: 315,
  jumpVel: -520,
  doubleJumpVel: -460,
  attackW: 96,
  maxTargets: 4,
  parts: []
}

export const JEAN_WEAPONS: readonly WeaponProto[] = [
  {
    id: 'jean_aquila_favonia',
    heroId: 'jean',
    slotIndex: 0,
    name: '风鹰剑',
    iconId: 102012,
    bossTier: 0,
    sourceLabel: '西风初代骑士圣剑',
    rarity: 'starter',
    bonusAtk: 0,
    bonusCrit: 0,
    bonusCritMult: 0,
    bonusAtkSpeed: 0,
    bonusHp: 0,
    bonusDef: 0,
    accentColor: [52, 211, 153, 255],
    summary: '寄宿西风加护的银白单手直剑。'
  }
]

const BASE_MOVES: Record<string, MoveBalanceDef> = {
  idle: { label: '待机', duration: 2.6, cancelAt: 0, spCost: 0, category: 'idle', hits: [] },
  run: { label: '奔跑', duration: 0.52, cancelAt: 0, spCost: 0, category: 'idle', hits: [] },
  jump: { label: '跳跃', duration: 0.7, cancelAt: 0, spCost: 0, category: 'idle', hits: [] },
  hurt: {
    label: '受击',
    duration: 0.46,
    cancelAt: 1,
    spCost: 0,
    category: 'hurt',
    lockFacingOnEnter: true,
    playbackScale: 'fixed',
    hits: []
  },
  defeat: {
    label: '倒地',
    duration: 0.9,
    cancelAt: 1,
    spCost: 0,
    category: 'hurt',
    lockFacingOnEnter: true,
    playbackScale: 'fixed',
    hits: []
  },
  dodge: {
    label: '疾风迅步',
    duration: 0.34,
    cancelAt: 0.65,
    spCost: 0,
    category: 'dodge',
    sfx: 'dodgeDash',
    allowTurn: false,
    playbackScale: 'fixed',
    invulnEndU: 0.72,
    trailRange: [0.06, 0.72],
    motion: { startU: 0, endU: 0.72, speed: 560, easeOutFromU: 0.48 },
    hits: []
  },
  a1: {
    label: '骑士横斩',
    duration: 0.36,
    cancelAt: 0.48,
    spCost: 0,
    category: 'attack',
    sfx: 'swordLight',
    allowTurn: true,
    endWindow: 'postAttack',
    motion: { startU: 0.05, endU: 0.42, speed: 120 },
    hits: [
      {
        at: 0.24,
        mult: 0.9,
        sp: 10,
        area: 'front',
        rangeW: 112,
        rangeH: 86,
        maxTargets: 4,
        knockX: 150,
        launchY: -170,
        hitstun: 0.24
      }
    ]
  },
  a2: {
    label: '反手上撩',
    duration: 0.38,
    cancelAt: 0.48,
    spCost: 0,
    category: 'attack',
    sfx: 'swordLight',
    allowTurn: true,
    endWindow: 'postAttack',
    motion: { startU: 0.05, endU: 0.42, speed: 125 },
    hits: [
      {
        at: 0.24,
        mult: 1.0,
        sp: 12,
        area: 'front',
        rangeW: 114,
        rangeH: 90,
        maxTargets: 4,
        knockX: 165,
        launchY: -285,
        hitstun: 0.28
      }
    ]
  },
  a3: {
    label: '风涡挑飞',
    duration: 0.5,
    cancelAt: 0.52,
    spCost: 0,
    category: 'attack',
    sfx: 'swordHeavy',
    hitstop: 0.04,
    shake: 4,
    allowTurn: true,
    endWindow: 'postAttack',
    motion: { startU: 0.06, endU: 0.48, speed: 240 },
    hits: [
      {
        at: 0.3,
        mult: 1.28,
        sp: 14,
        area: 'front',
        rangeW: 132,
        rangeH: 100,
        maxTargets: 4,
        knockX: 180,
        launchY: -420,
        hitstun: 0.36
      }
    ]
  },
  skill_hold: {
    label: '风压剑蓄力',
    duration: HOLD_MAX_SEC,
    cancelAt: 0.0,
    spCost: 0,
    category: 'skill',
    sfx: 'waveCast',
    allowTurn: true,
    playbackScale: 'fixed',
    hits: []
  },
  skill_blast: {
    label: '风压炮',
    duration: 0.44,
    cancelAt: 0.62,
    spCost: 0,
    category: 'skill',
    sfx: 'swordHeavy',
    hitstop: 0.055,
    shake: 7,
    allowTurn: false,
    motion: { startU: 0, endU: 0.3, speed: -90 },
    hits: [
      {
        at: 0.08,
        mult: 1.55,
        sp: 22,
        area: 'front',
        rangeW: 210,
        rangeH: 112,
        maxTargets: 5,
        knockX: 360,
        launchY: -310,
        hitstun: 0.44
      }
    ]
  },
  ult: {
    label: '蒲公英之风',
    duration: 0.84,
    cancelAt: 0.85,
    spCost: SP_CONFIG.ULT_COST,
    category: 'ult',
    sfx: 'amberNova',
    hitstop: 0.055,
    shake: 8,
    invulnEndU: 0.72,
    hoverRange: [0.1, 0.7],
    hits: [
      {
        at: 0.34,
        mult: 2.0,
        sp: 0,
        area: 'both',
        rangeW: 280,
        rangeH: 130,
        maxTargets: 6,
        knockX: 460,
        launchY: -410,
        hitstun: 0.45
      }
    ]
  }
}
export const JEAN_MOVES: HeroKit['moves'] = {
  idle: BASE_MOVES.idle,
  run: BASE_MOVES.run,
  jump: BASE_MOVES.jump,
  hurt: BASE_MOVES.hurt,
  defeat: BASE_MOVES.defeat,
  dodge: BASE_MOVES.dodge,
  a1: BASE_MOVES.a1,
  a2: BASE_MOVES.a2,
  a3: BASE_MOVES.a3,
  skill: BASE_MOVES.skill_blast,
  ult: BASE_MOVES.ult,
  ...BASE_MOVES
}

export const JEAN_BEHAVIOR: HeroCombatBehavior = {
  rigKind: 'jean',
  skillCdSec: SKILL_CD_SEC,
  dodge: {
    mode: 'dash',
    initInvulnSec: 0.28,
    invulnEndU: 0.72,
    chainCancelAt: 0.65,
    allowTurn: false,
    leaveTrail: true,
    dashSpeed: 560,
    dashEndU: 0.72
  },
  ult: {
    mode: 'stationary_cast',
    interruptBoss: true,
    bossControl: 'full',
    allowTurnDuringUlt: false,
    hoverRange: [0.1, 0.7],
    leaveTrail: false
  },
  hud: { attack: '西风剑术', skill: '风压剑', ult: '蒲公英之风', dodge: '疾风迅步' },
  upgradeMessages: { weaponTier1: '风鹰剑风压强化！', weaponTier2: '蒲公英护佑共鸣觉醒！' }
}

interface JeanRt {
  skillCd: number
  eHoldActive: boolean
  eChargeRatio: number
  weaponTimer: number
  weaponAlpha: number
  fieldSpawned: boolean
}

function getRt(p: HeroHookContext['player']): JeanRt {
  let rt = p.heroRuntime as unknown as JeanRt | undefined
  if (rt === undefined) {
    rt = {
      skillCd: 0,
      eHoldActive: false,
      eChargeRatio: 0,
      weaponTimer: 0,
      weaponAlpha: 0,
      fieldSpawned: false
    }
    p.heroRuntime = rt as unknown as Record<string, unknown>
  }
  return rt
}

const JEAN_HOOKS: HeroCombatHooks = {
  createRuntimeState() {
    return {
      skillCd: 0,
      eHoldActive: false,
      eChargeRatio: 0,
      weaponTimer: 0,
      weaponAlpha: 0,
      fieldSpawned: false
    }
  },
  resetForMap(runtime) {
    const rt = runtime as unknown as JeanRt
    rt.skillCd = 0
    rt.eHoldActive = false
    rt.eChargeRatio = 0
    rt.weaponTimer = 0
    rt.weaponAlpha = 0
    rt.fieldSpawned = false
  },
  onHurtInterrupt(ctx) {
    const rt = getRt(ctx.player)
    rt.eHoldActive = false
    rt.eChargeRatio = 0
  },
  onUpdate(ctx, dt) {
    const rt = getRt(ctx.player)
    if (rt.skillCd > 0) rt.skillCd = Math.max(0, rt.skillCd - dt)
    const st = ctx.player.actionState
    const inCombat =
      st === 'a1' ||
      st === 'a2' ||
      st === 'a3' ||
      st === 'skill_hold' ||
      st === 'skill_blast' ||
      st === 'ult'
    if (inCombat) rt.weaponTimer = Math.max(rt.weaponTimer, 2.2)
    else if (rt.weaponTimer > 0) rt.weaponTimer = Math.max(0, rt.weaponTimer - dt)
    rt.weaponAlpha =
      rt.weaponTimer > 0
        ? Math.min(1, rt.weaponAlpha + dt * 10)
        : Math.max(0, rt.weaponAlpha - dt * 2.2)
  },
  onEnterAction(ctx, state) {
    const rt = getRt(ctx.player)
    rt.fieldSpawned = false
    if (state === 'a1' || state === 'a2' || state === 'a3') {
      rt.weaponTimer = 2.2
      rt.weaponAlpha = 1
    } else if (state === 'skill_hold') {
      rt.weaponTimer = 2.2
      rt.weaponAlpha = 1
      rt.eChargeRatio = 0
    } else if (state === 'skill_blast') {
      rt.weaponTimer = 2.2
      rt.weaponAlpha = 1
      rt.skillCd = SKILL_CD_SEC
    } else if (state === 'ult') {
      rt.weaponTimer = 2.6
      rt.weaponAlpha = 1
      rt.eHoldActive = false
    }
  },
  onTryInput(ctx, kind: ActionInputKind, input) {
    const rt = getRt(ctx.player)
    if (kind === 'E') {
      const st = ctx.player.actionState
      if (st === 'ult' || st === 'dodge' || st === 'skill_blast' || rt.eHoldActive) return true
      if (rt.skillCd > 0) {
        ctx.floatText(`E 冷却 ${rt.skillCd.toFixed(1)}s`, 'info', -36)
        ctx.playSfx('uiError')
        return true
      }
      rt.eHoldActive = true
      ctx.enterAction('skill_hold', input)
      return true
    }
    if (kind === 'Q') {
      if (ctx.player.sp < SP_CONFIG.ULT_COST) {
        ctx.playSfx('uiError')
        ctx.floatText(`能量不足 (${Math.floor(ctx.player.sp)}/100)`, 'info', -36)
        return true
      }
      rt.eHoldActive = false
      ctx.player.sp = 0
      ctx.floatText('蒲公英之风！(5.5s 阵地领域)', 'sp', -44)
      ctx.enterAction('ult', input)
      return true
    }
    return false
  },
  onStepActiveMove(ctx, dt, _actionDt, input) {
    const p = ctx.player
    const rt = getRt(p)
    if (p.actionState === 'skill_hold') {
      rt.eChargeRatio = Math.min(1, p.actionTime / HOLD_MAX_SEC)
      ctx.applyGaleSuction(dt)
      if ((!input.skillHeld && p.actionTime >= 0.14) || p.actionTime >= HOLD_MAX_SEC) {
        rt.eHoldActive = false
        ctx.enterAction('skill_blast', input)
        return 'ended_early'
      }
      return 'hold'
    }
    if (p.actionState === 'ult' && !rt.fieldSpawned) {
      const dur = JEAN_MOVES.ult.duration
      if (dur > 0 && p.actionTime / dur >= 0.34) {
        rt.fieldSpawned = true
        ctx.spawnHeroField({
          kind: 'dandelion_field',
          x: p.x + p.w * 0.5,
          y: p.y + p.h,
          radius: 155,
          maxAge: 5.5
        })
      }
    }
    return undefined
  },
  getOutgoingDamageMult(player, actionState) {
    if (actionState === 'skill_blast') {
      return 0.85 + getRt(player).eChargeRatio * 0.55
    }
    return 1.0
  },
  buildHudView(ctx) {
    const p = ctx.player
    const rt = getRt(p)
    const st = p.actionState
    const statusTiles = []
    if (rt.eHoldActive) {
      const pct = Math.round(rt.eChargeRatio * 100)
      statusTiles.push({
        iconId: HERO_HUD_ICON_IDS.WAVE,
        fallback: '吸',
        label: `蓄力 ${pct}%`,
        theme: 'emerald' as const,
        iconTint: 'emerald' as const,
        textTint: 'emerald' as const,
        detailTitle: '风压剑 · 蓄力牵引',
        detailMeta: `当前蓄力：${pct}%`,
        detailDesc:
          '持续牵引前方敌方单位并反射敌方飞行道具；队友命中被牵引目标可触发 1.22× 合击增伤。松开按键强力吹飞并触发风元素扩散。'
      })
    }
    const baseView = {
      inAttack: st === 'a1' || st === 'a2' || st === 'a3',
      inSkill: st === 'skill_hold' || st === 'skill_blast',
      inDodge: st === 'dodge',
      attackTitle: '西风剑术',
      skillTitle: rt.eHoldActive ? '松开吹飞' : '风压剑',
      skillCd: rt.skillCd,
      skillMaxCd: SKILL_CD_SEC,
      skillHighlighted: rt.eHoldActive,
      ultTitle: '蒲公英之风',
      dodgeTitle: '疾风迅步',
      dodgeCd: p.dodgeCd,
      statusTiles
    }
    if (rt.eHoldActive) {
      return { ...baseView, skillBadge: `${Math.round(rt.eChargeRatio * 100)}%` }
    }
    return baseView
  }
}

export const JEAN_HERO_KIT: HeroKit = {
  id: 'jean',
  proto: JEAN_PROTO,
  behavior: JEAN_BEHAVIOR,
  moves: JEAN_MOVES,
  weapons: JEAN_WEAPONS,
  renderRig: renderJeanRig,
  hooks: JEAN_HOOKS
}
