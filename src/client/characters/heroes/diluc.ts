/**
 * 迪卢克 (Diluc) - 火系三段逆焰大剑 HeroKit（1:1 还原 previews/q (3).html）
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
import { renderDilucRig } from '../rigs/diluc_rig'
import type { HeroProto, WeaponProto } from '../types'

const SKILL_CD_SEC = 4.8

export const DILUC_PROTO: HeroProto = {
  id: 'diluc',
  name: '迪卢克',
  title: '暗夜英雄 · 晨曦骑士',
  roleTag: '火系 · 三段突进压制',
  weaponName: '狼的末路',
  weaponIconId: 102051,
  armorName: '暗夜黑金风衣',
  badgeText: '火',
  themeColor: [249, 115, 22, 255],
  summary: 'E逆焰之刃可连放3段强力推人，Q黎明释放不死鸟横穿全场并火附魔！',
  skillHints: [
    '普攻：淬炼之剑3连重斩（Q后6秒烈焰附魔增伤）',
    'E：逆焰之刃3连（E1突进横斩 → E2腾空挑飞 → E3重砸爆推）',
    'Q：黎明（放全图火凤多段推进 + 6秒火附魔）',
    '闪避：暗夜突步（消耗体力，无敌帧取消重剑后摇）'
  ],
  moveGuide: [
    '普攻 A1→A2→A3：厚重大剑斜斩→反手重撩→过顶重砸（+12/+14/+16能量）',
    '战技 E（3段，CD 4.2s）：2.4s窗口内可连按3次：横斩突进→腾空挑飞→跃起爆推',
    '爆发 Q（100能量）：放出横向穿越全场的黎明不死鸟多段推进，并获6s火附魔',
    '闪避：暗夜突步可消耗体力脱离受击，无敌闪避躲过攻击后2.2s内下次普攻为重击（可破盾拼刀）',
    '下落攻击（空中 ↓+普攻）：陨击下砸，附带重击破盾与拼刀压制'
  ],
  portraitKind: 'diluc',
  w: 44,
  h: 70,
  baseHp: 590,
  baseAtk: 116,
  baseDef: 26,
  baseCrit: 0.18,
  moveSpeed: 300,
  jumpVel: -515,
  doubleJumpVel: -455,
  attackW: 112,
  maxTargets: 4,
  parts: []
}

export const DILUC_WEAPONS: readonly WeaponProto[] = [
  {
    id: 'diluc_wolfs_gravestone',
    heroId: 'diluc',
    slotIndex: 0,
    name: '狼的末路',
    iconId: 102051,
    bossTier: 0,
    sourceLabel: '北风狼之重剑',
    rarity: 'starter',
    bonusAtk: 0,
    bonusCrit: 0,
    bonusCritMult: 0,
    bonusAtkSpeed: 0,
    bonusHp: 0,
    bonusDef: 0,
    accentColor: [249, 115, 22, 255],
    summary: '染尽赤炎血纹的漆黑双手巨剑。'
  }
]

const BASE_MOVES: Record<string, MoveBalanceDef> = {
  idle: { label: '待机', duration: 2.6, cancelAt: 0, spCost: 0, category: 'idle', hits: [] },
  run: { label: '奔跑', duration: 0.56, cancelAt: 0, spCost: 0, category: 'idle', hits: [] },
  jump: { label: '跳跃', duration: 0.72, cancelAt: 0, spCost: 0, category: 'idle', hits: [] },
  hurt: {
    label: '受击',
    duration: 0.48,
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
    label: '暗夜突步',
    duration: 0.36,
    cancelAt: 0.65,
    spCost: 0,
    category: 'dodge',
    sfx: 'dodgeDash',
    allowTurn: false,
    playbackScale: 'fixed',
    invulnEndU: 0.72,
    trailRange: [0.06, 0.72],
    motion: { startU: 0, endU: 0.72, speed: 565, easeOutFromU: 0.48 },
    hits: []
  },
  a1: {
    label: '淬炼重斩',
    duration: 0.46,
    cancelAt: 0.48,
    spCost: 0,
    category: 'attack',
    sfx: 'swordLight',
    allowTurn: true,
    endWindow: 'postAttack',
    motion: { startU: 0.05, endU: 0.4, speed: 120 },
    hits: [
      {
        at: 0.28,
        mult: 1.0,
        sp: 12,
        area: 'front',
        rangeW: 120,
        rangeH: 90,
        maxTargets: 4,
        knockX: 185,
        launchY: -200,
        hitstun: 0.26
      }
    ]
  },
  a2: {
    label: '反手重撩',
    duration: 0.5,
    cancelAt: 0.48,
    spCost: 0,
    category: 'attack',
    sfx: 'swordLight',
    allowTurn: true,
    endWindow: 'postAttack',
    motion: { startU: 0.05, endU: 0.4, speed: 125 },
    hits: [
      {
        at: 0.28,
        mult: 1.15,
        sp: 14,
        area: 'front',
        rangeW: 122,
        rangeH: 94,
        maxTargets: 4,
        knockX: 205,
        launchY: -325,
        hitstun: 0.3
      }
    ]
  },
  a3: {
    label: '过顶重砸',
    duration: 0.58,
    cancelAt: 0.54,
    spCost: 0,
    category: 'attack',
    sfx: 'swordHeavy',
    hitstop: 0.045,
    shake: 5,
    allowTurn: true,
    endWindow: 'postAttack',
    motion: { startU: 0.08, endU: 0.46, speed: 140 },
    hits: [
      {
        at: 0.36,
        mult: 1.4,
        sp: 16,
        area: 'front',
        rangeW: 136,
        rangeH: 96,
        maxTargets: 4,
        knockX: 345,
        launchY: -360,
        hitstun: 0.36
      }
    ]
  },
  e1: {
    label: '逆焰之刃·一段',
    duration: 0.46,
    cancelAt: 0.42,
    spCost: 0,
    category: 'skill',
    sfx: 'waveCast',
    hitstop: 0.035,
    shake: 4,
    allowTurn: true,
    motion: { startU: 0.04, endU: 0.55, speed: 340 },
    hits: [
      {
        at: 0.24,
        mult: 1.25,
        sp: 6,
        area: 'front',
        rangeW: 130,
        rangeH: 94,
        maxTargets: 4,
        knockX: 255,
        launchY: -240,
        hitstun: 0.3
      }
    ]
  },
  e2: {
    label: '逆焰之刃·二段挑飞',
    duration: 0.5,
    cancelAt: 0.42,
    spCost: 0,
    category: 'skill',
    sfx: 'waveCast',
    hitstop: 0.04,
    shake: 5,
    allowTurn: true,
    enterHopVy: -295,
    enterHopGroundedOnly: false,
    motion: { startU: 0.04, endU: 0.55, speed: 300 },
    hits: [
      {
        at: 0.26,
        mult: 1.38,
        sp: 7,
        area: 'front',
        rangeW: 132,
        rangeH: 102,
        maxTargets: 4,
        knockX: 260,
        launchY: -395,
        hitstun: 0.36
      }
    ]
  },
  e3: {
    label: '逆焰之刃·三段爆推',
    duration: 0.58,
    cancelAt: 0.62,
    spCost: 0,
    category: 'skill',
    sfx: 'swordHeavy',
    hitstop: 0.055,
    shake: 7,
    allowTurn: true,
    enterHopVy: -330,
    enterHopGroundedOnly: false,
    motion: { startU: 0.04, endU: 0.55, speed: 320 },
    hits: [
      {
        at: 0.36,
        mult: 1.55,
        sp: 9,
        area: 'front',
        rangeW: 158,
        rangeH: 108,
        maxTargets: 5,
        knockX: 375,
        launchY: -380,
        hitstun: 0.42
      }
    ]
  },
  ult: {
    label: '黎明',
    duration: 0.92,
    cancelAt: 0.86,
    spCost: SP_CONFIG.ULT_COST,
    category: 'ult',
    sfx: 'castFire',
    hitstop: 0.06,
    shake: 8,
    invulnEndU: 0.72,
    hoverRange: [0.1, 0.7],
    hits: [
      {
        at: 0.4,
        mult: 1.4,
        sp: 0,
        area: 'front',
        rangeW: 150,
        rangeH: 110,
        maxTargets: 6,
        knockX: 330,
        launchY: -310,
        hitstun: 0.36
      }
    ]
  }
}
export const DILUC_MOVES: HeroKit['moves'] = {
  idle: BASE_MOVES.idle,
  run: BASE_MOVES.run,
  jump: BASE_MOVES.jump,
  hurt: BASE_MOVES.hurt,
  defeat: BASE_MOVES.defeat,
  dodge: BASE_MOVES.dodge,
  a1: BASE_MOVES.a1,
  a2: BASE_MOVES.a2,
  a3: BASE_MOVES.a3,
  skill: BASE_MOVES.e1,
  ult: BASE_MOVES.ult,
  ...BASE_MOVES
}

export const DILUC_BEHAVIOR: HeroCombatBehavior = {
  rigKind: 'diluc',
  skillCdSec: SKILL_CD_SEC,
  dodge: {
    mode: 'dash',
    initInvulnSec: 0.28,
    invulnEndU: 0.72,
    chainCancelAt: 0.65,
    allowTurn: false,
    leaveTrail: true,
    dashSpeed: 565,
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
  hud: { attack: '淬炼之剑', skill: '逆焰之刃', ult: '黎明', dodge: '暗夜突步' },
  upgradeMessages: { weaponTier1: '狼的末路锋芒强化！', weaponTier2: '晨曦烈焰共鸣觉醒！' }
}

interface DilucRt {
  skillCd: number
  skillStage: 0 | 1 | 2
  skillChainWindow: number
  pyroInfuseTimer: number
  weaponTimer: number
  weaponAlpha: number
  phoenixFired: boolean
}

function getRt(p: HeroHookContext['player']): DilucRt {
  let rt = p.heroRuntime as unknown as DilucRt | undefined
  if (rt === undefined) {
    rt = {
      skillCd: 0,
      skillStage: 0,
      skillChainWindow: 0,
      pyroInfuseTimer: 0,
      weaponTimer: 0,
      weaponAlpha: 0,
      phoenixFired: false
    }
    p.heroRuntime = rt as unknown as Record<string, unknown>
  }
  return rt
}

const DILUC_HOOKS: HeroCombatHooks = {
  createRuntimeState() {
    return {
      skillCd: 0,
      skillStage: 0,
      skillChainWindow: 0,
      pyroInfuseTimer: 0,
      weaponTimer: 0,
      weaponAlpha: 0,
      phoenixFired: false
    }
  },
  resetForMap(runtime) {
    const rt = runtime as unknown as DilucRt
    rt.skillCd = 0
    rt.skillStage = 0
    rt.skillChainWindow = 0
    rt.pyroInfuseTimer = 0
    rt.weaponTimer = 0
    rt.weaponAlpha = 0
    rt.phoenixFired = false
  },
  onUpdate(ctx, dt) {
    const rt = getRt(ctx.player)
    if (rt.skillCd > 0) rt.skillCd = Math.max(0, rt.skillCd - dt)
    if (rt.pyroInfuseTimer > 0) rt.pyroInfuseTimer = Math.max(0, rt.pyroInfuseTimer - dt)
    if (rt.skillChainWindow > 0) {
      rt.skillChainWindow = Math.max(0, rt.skillChainWindow - dt)
      if (rt.skillChainWindow === 0 && rt.skillStage > 0) {
        rt.skillStage = 0
        rt.skillCd = SKILL_CD_SEC * 0.7
      }
    }
    const st = ctx.player.actionState
    const inCombat =
      st === 'a1' ||
      st === 'a2' ||
      st === 'a3' ||
      st === 'e1' ||
      st === 'e2' ||
      st === 'e3' ||
      st === 'ult'
    if (inCombat || rt.pyroInfuseTimer > 0) rt.weaponTimer = Math.max(rt.weaponTimer, 2.2)
    else if (rt.weaponTimer > 0) rt.weaponTimer = Math.max(0, rt.weaponTimer - dt)
    rt.weaponAlpha =
      rt.weaponTimer > 0
        ? Math.min(1, rt.weaponAlpha + dt * 10)
        : Math.max(0, rt.weaponAlpha - dt * 2.2)
  },
  onEnterAction(ctx, state) {
    const rt = getRt(ctx.player)
    rt.phoenixFired = false
    if (
      state === 'a1' ||
      state === 'a2' ||
      state === 'a3' ||
      state === 'e1' ||
      state === 'e2' ||
      state === 'e3'
    ) {
      rt.weaponTimer = 2.2
      rt.weaponAlpha = 1
    } else if (state === 'ult') {
      rt.weaponTimer = 6.0
      rt.weaponAlpha = 1
      rt.pyroInfuseTimer = 6.0
    }
  },
  onTryInput(ctx, kind: ActionInputKind, input) {
    const rt = getRt(ctx.player)
    if (kind === 'E') {
      const st = ctx.player.actionState
      if (st === 'ult' || st === 'dodge') return true
      if (rt.skillCd > 0 && rt.skillStage === 0) {
        ctx.floatText(`E 冷却 ${rt.skillCd.toFixed(1)}s`, 'info', -36)
        ctx.playSfx('uiError')
        return true
      }
      if (st === 'e1' || st === 'e2' || st === 'e3') {
        const move = DILUC_MOVES[st]
        if (move !== undefined && ctx.player.actionTime < move.duration * 0.42) return true
      }
      if (rt.skillStage === 0) {
        rt.skillStage = 1
        rt.skillChainWindow = 2.4
        ctx.floatText('逆焰之刃 · 1段', 'sp', -38)
        ctx.enterAction('e1', input)
      } else if (rt.skillStage === 1) {
        rt.skillStage = 2
        rt.skillChainWindow = 2.4
        ctx.floatText('逆焰之刃 · 2段挑飞', 'sp', -38)
        ctx.enterAction('e2', input)
      } else {
        rt.skillStage = 0
        rt.skillChainWindow = 0
        rt.skillCd = SKILL_CD_SEC
        ctx.floatText('逆焰之刃 · 3段重砸!', 'sp', -42)
        ctx.enterAction('e3', input)
      }
      return true
    }
    if (kind === 'Q') {
      if (ctx.player.sp < SP_CONFIG.ULT_COST) {
        ctx.playSfx('uiError')
        ctx.floatText(`能量不足 (${Math.floor(ctx.player.sp)}/100)`, 'info', -36)
        return true
      }
      ctx.player.sp = 0
      ctx.floatText('黎明 · 不死鸟出击！(6s火附魔)', 'sp', -44)
      ctx.enterAction('ult', input)
      return true
    }
    return false
  },
  canCancel(ctx, kind) {
    if (kind === 'E' && (ctx.player.actionState === 'e1' || ctx.player.actionState === 'e2')) {
      const move = DILUC_MOVES[ctx.player.actionState]
      return move !== undefined && ctx.player.actionTime >= move.duration * 0.42
    }
    return undefined
  },
  onStepActiveMove(ctx) {
    const p = ctx.player
    const rt = getRt(p)
    if (p.actionState === 'ult' && !rt.phoenixFired) {
      const dur = DILUC_MOVES.ult.duration
      if (dur > 0 && p.actionTime / dur >= 0.4) {
        rt.phoenixFired = true
        const pw = 96
        const ph = 76
        const centerX = p.x + p.w * 0.5 + p.facing * 26
        const centerY = p.y + p.h - 36
        ctx.spawnHeroProjectile({
          kind: 'dawn_phoenix',
          x: centerX - pw * 0.5,
          y: centerY - ph * 0.5,
          vx: p.facing * 420,
          vy: 0,
          gravity: 0,
          w: pw,
          h: ph,
          facing: p.facing,
          maxAge: 1.35,
          mult: 0.85,
          spGain: 0,
          knockX: 310,
          launchY: -240,
          hitstun: 0.22,
          multiHitInterval: 0.22
        })
      }
    }
    return undefined
  },
  getOutgoingDamageMult(player, actionState) {
    if (actionState === 'a1' || actionState === 'a2' || actionState === 'a3') {
      return getRt(player).pyroInfuseTimer > 0 ? 1.15 : 1.0
    }
    return 1.0
  },
  buildHudView(ctx) {
    const p = ctx.player
    const rt = getRt(p)
    const st = p.actionState
    const statusTiles = []
    if (rt.pyroInfuseTimer > 0) {
      statusTiles.push({
        iconId: HERO_HUD_ICON_IDS.FLAME,
        fallback: '火',
        label: `火附魔 ${rt.pyroInfuseTimer.toFixed(1)}s`,
        theme: 'red' as const,
        iconTint: 'red' as const,
        textTint: 'red' as const,
        detailTitle: '黎明 · 火元素附魔',
        detailMeta: `剩余时长：${rt.pyroInfuseTimer.toFixed(1)}s`,
        detailDesc:
          '烈焰大剑附魔期间，普通攻击均转化为火元素伤害并附着火元素，可与水附着触发 1.35× 蒸发反应或被琴 Q 领域染色。'
      })
    }
    const baseView = {
      inAttack: st === 'a1' || st === 'a2' || st === 'a3',
      inSkill: st === 'e1' || st === 'e2' || st === 'e3',
      inDodge: st === 'dodge',
      attackTitle: rt.pyroInfuseTimer > 0 ? '烈焰重剑' : '淬炼之剑',
      skillTitle: '逆焰之刃',
      skillCd: rt.skillStage > 0 ? 0 : rt.skillCd,
      skillMaxCd: SKILL_CD_SEC,
      skillHighlighted: rt.skillStage > 0,
      ultTitle: '黎明',
      dodgeTitle: '暗夜突步',
      dodgeCd: p.dodgeCd,
      statusTiles
    }
    if (rt.skillStage > 0) {
      return { ...baseView, skillBadge: `${rt.skillStage + 1}/3` }
    }
    return baseView
  }
}

export const DILUC_HERO_KIT: HeroKit = {
  id: 'diluc',
  proto: DILUC_PROTO,
  behavior: DILUC_BEHAVIOR,
  moves: DILUC_MOVES,
  weapons: DILUC_WEAPONS,
  renderRig: renderDilucRig,
  hooks: DILUC_HOOKS
}
