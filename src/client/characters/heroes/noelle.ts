/**
 * 诺艾尔 (Noelle) - 岩系重甲女仆 HeroKit（1:1 还原 previews/q (2).html）
 */

import {
  HERO_HUD_ICON_IDS,
  SP_CONFIG,
  type ActionInputKind,
  type HeroCombatBehavior,
  type HeroCombatHooks,
  type HeroHookContext,
  type HeroKit
} from '../combat_types'
import { renderNoelleRig } from '../rigs/noelle_rig'
import type { HeroProto, WeaponProto } from '../types'
import { pushCombatVfx } from '../../world/utils'

const SKILL_CD_SEC = 8.5

export const NOELLE_PROTO: HeroProto = {
  id: 'noelle',
  name: '诺艾尔',
  title: '未授勋之花 · 骑士女仆',
  roleTag: '岩系 · 护盾清场',
  weaponName: '白影剑',
  weaponIconId: 102051,
  armorName: '西风银甲女仆裙',
  badgeText: '岩',
  themeColor: [250, 204, 21, 255],
  summary: 'E护心铠震退硬直对手并展开4.5秒霸体岩盾，Q大扫除挥舞黄金巨剑横扫全场！',
  skillHints: [
    '普攻：西风剑术3连重剑挥砍（大扫除期间范围翻倍）',
    'E：护心铠（周身震退 + 4.5秒霸体岩盾，防E/Q/下落/闪避重击破盾）',
    'Q：大扫除（全场横扫 + 6秒超长黄金巨剑）',
    '闪避：骑士垫步（消耗体力，无敌闪避躲过攻击后下次普攻变重击）'
  ],
  moveGuide: [
    '普攻 A1→A2→A3：大范围重剑横扫→反手岩挑→过顶重砸（+12/+14/+16能量）',
    '战技 E（CD 4.5s）：周身岩浪震退并造成受击硬直，展开4.5s黄金岩盾（霸体免晕、击飞降至68%，被重击破盾反晕1.0s）',
    '爆发 Q（100能量）：360°大扫除清场并化出8秒黄金巨剑，普攻范围与击退大幅提升',
    '闪避：骑士垫步可消耗体力脱离受击，无敌闪避躲过攻击后2.2s内下次普攻为重击（可破盾拼刀）',
    '下落攻击（空中 ↓+普攻）：陨击下砸，附带重击破盾与拼刀压制'
  ],
  portraitKind: 'noelle',
  w: 44,
  h: 70,
  baseHp: 700,
  baseAtk: 100,
  baseDef: 42,
  baseCrit: 0.14,
  moveSpeed: 285,
  jumpVel: -505,
  doubleJumpVel: -445,
  attackW: 110,
  maxTargets: 5,
  parts: []
}

export const NOELLE_WEAPONS: readonly WeaponProto[] = [
  {
    id: 'noelle_whiteblind',
    heroId: 'noelle',
    slotIndex: 0,
    name: '白影剑',
    iconId: 102051,
    bossTier: 0,
    sourceLabel: '西风骑士团重剑',
    rarity: 'starter',
    bonusAtk: 0,
    bonusCrit: 0,
    bonusCritMult: 0,
    bonusAtkSpeed: 0,
    bonusHp: 0,
    bonusDef: 0,
    accentColor: [250, 204, 21, 255],
    summary: '随防御力与岩元素共鸣的厚重双手大剑。'
  }
]

export const NOELLE_MOVES: HeroKit['moves'] = {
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
    label: '骑士垫步',
    duration: 0.36,
    cancelAt: 0.65,
    spCost: 0,
    category: 'dodge',
    sfx: 'dodgeDash',
    allowTurn: false,
    playbackScale: 'fixed',
    invulnEndU: 0.72,
    trailRange: [0.06, 0.72],
    motion: { startU: 0, endU: 0.72, speed: 530, easeOutFromU: 0.48 },
    hits: []
  },
  a1: {
    label: '重剑横扫',
    duration: 0.46,
    cancelAt: 0.48,
    spCost: 0,
    category: 'attack',
    sfx: 'swordLight',
    allowTurn: true,
    endWindow: 'postAttack',
    motion: { startU: 0.06, endU: 0.42, speed: 130 },
    hits: [
      {
        at: 0.28,
        mult: 1.05,
        sp: 12,
        area: 'front',
        rangeW: 118,
        rangeH: 88,
        maxTargets: 5,
        knockX: 200,
        launchY: -200,
        hitstun: 0.28
      }
    ]
  },
  a2: {
    label: '反手岩挑',
    duration: 0.48,
    cancelAt: 0.48,
    spCost: 0,
    category: 'attack',
    sfx: 'swordLight',
    allowTurn: true,
    endWindow: 'postAttack',
    motion: { startU: 0.06, endU: 0.42, speed: 130 },
    hits: [
      {
        at: 0.26,
        mult: 1.15,
        sp: 14,
        area: 'front',
        rangeW: 120,
        rangeH: 94,
        maxTargets: 5,
        knockX: 215,
        launchY: -320,
        hitstun: 0.32
      }
    ]
  },
  a3: {
    label: '过顶重砸',
    duration: 0.56,
    cancelAt: 0.54,
    spCost: 0,
    category: 'attack',
    sfx: 'swordHeavy',
    hitstop: 0.045,
    shake: 5,
    allowTurn: true,
    endWindow: 'postAttack',
    motion: { startU: 0.08, endU: 0.44, speed: 145 },
    hits: [
      {
        at: 0.34,
        mult: 1.45,
        sp: 16,
        area: 'front',
        rangeW: 138,
        rangeH: 96,
        maxTargets: 5,
        knockX: 340,
        launchY: -360,
        hitstun: 0.38
      }
    ]
  },
  skill: {
    label: '护心铠',
    duration: 0.54,
    cancelAt: 0.65,
    spCost: 0,
    category: 'skill',
    sfx: 'waveCast',
    hitstop: 0.04,
    shake: 5,
    allowTurn: false,
    motion: { startU: 0, endU: 0.3, speed: 50 },
    hits: [
      {
        at: 0.26,
        mult: 1.25,
        sp: 28,
        area: 'both',
        rangeW: 210,
        rangeH: 100,
        maxTargets: 5,
        knockX: 355,
        launchY: -310,
        hitstun: 0.34
      }
    ]
  },
  ult: {
    label: '大扫除',
    duration: 0.88,
    cancelAt: 0.85,
    spCost: SP_CONFIG.ULT_COST,
    category: 'ult',
    sfx: 'lannUlt',
    hitstop: 0.06,
    shake: 9,
    invulnEndU: 0.72,
    hoverRange: [0.1, 0.7],
    hits: [
      {
        at: 0.38,
        mult: 2.2,
        sp: 0,
        area: 'both',
        rangeW: 310,
        rangeH: 130,
        maxTargets: 6,
        knockX: 480,
        launchY: -420,
        hitstun: 0.46
      }
    ]
  }
}
export const NOELLE_BEHAVIOR: HeroCombatBehavior = {
  rigKind: 'noelle',
  skillCdSec: SKILL_CD_SEC,
  dodge: {
    mode: 'dash',
    initInvulnSec: 0.28,
    invulnEndU: 0.72,
    chainCancelAt: 0.65,
    allowTurn: false,
    leaveTrail: true,
    dashSpeed: 530,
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
  hud: { attack: '西风剑术', skill: '护心铠', ult: '大扫除', dodge: '骑士垫步' },
  upgradeMessages: { weaponTier1: '白影剑岩能提升！', weaponTier2: '大扫除黄金巨剑共鸣强化！' }
}

interface NoelleRt {
  skillCd: number
  shieldTimer: number
  shieldHp: number
  sweepingTimer: number
  weaponTimer: number
  weaponAlpha: number
}

function getRt(p: HeroHookContext['player']): NoelleRt {
  let rt = p.heroRuntime as unknown as NoelleRt | undefined
  if (rt === undefined) {
    rt = {
      skillCd: 0,
      shieldTimer: 0,
      shieldHp: 0,
      sweepingTimer: 0,
      weaponTimer: 0,
      weaponAlpha: 0
    }
    p.heroRuntime = rt as unknown as Record<string, unknown>
  }
  return rt
}

const NOELLE_HOOKS: HeroCombatHooks = {
  createRuntimeState() {
    return {
      skillCd: 0,
      shieldTimer: 0,
      shieldHp: 0,
      sweepingTimer: 0,
      weaponTimer: 0,
      weaponAlpha: 0
    }
  },
  resetForMap(runtime) {
    const rt = runtime as unknown as NoelleRt
    rt.skillCd = 0
    rt.shieldTimer = 0
    rt.shieldHp = 0
    rt.sweepingTimer = 0
    rt.weaponTimer = 0
    rt.weaponAlpha = 0
  },
  onUpdate(ctx, dt) {
    const rt = getRt(ctx.player)
    if (rt.skillCd > 0) rt.skillCd = Math.max(0, rt.skillCd - dt)
    if (rt.shieldTimer > 0) rt.shieldTimer = Math.max(0, rt.shieldTimer - dt)
    if (rt.sweepingTimer > 0) rt.sweepingTimer = Math.max(0, rt.sweepingTimer - dt)
    const st = ctx.player.actionState
    const inCombat = st === 'a1' || st === 'a2' || st === 'a3' || st === 'skill' || st === 'ult'
    if (inCombat || rt.sweepingTimer > 0) rt.weaponTimer = Math.max(rt.weaponTimer, 2.2)
    else if (rt.weaponTimer > 0) rt.weaponTimer = Math.max(0, rt.weaponTimer - dt)
    rt.weaponAlpha =
      rt.weaponTimer > 0
        ? Math.min(1, rt.weaponAlpha + dt * 10)
        : Math.max(0, rt.weaponAlpha - dt * 2.2)
  },
  onEnterAction(ctx, state) {
    const rt = getRt(ctx.player)
    if (state === 'a1' || state === 'a2' || state === 'a3') {
      rt.weaponTimer = 2.2
      rt.weaponAlpha = 1
    } else if (state === 'skill') {
      rt.weaponTimer = 2.2
      rt.weaponAlpha = 1
      rt.skillCd = SKILL_CD_SEC
      rt.shieldTimer = 4.5
      rt.shieldHp = 220
    } else if (state === 'ult') {
      rt.weaponTimer = 6.0
      rt.weaponAlpha = 1
      rt.sweepingTimer = 6.0
    }
  },
  onTryInput(ctx, kind: ActionInputKind, input) {
    const rt = getRt(ctx.player)
    if (kind === 'E') {
      if (ctx.player.actionState === 'ult' || ctx.player.actionState === 'dodge') return true
      if (rt.skillCd > 0) {
        ctx.floatText(`E 冷却 ${rt.skillCd.toFixed(1)}s`, 'info', -36)
        ctx.playSfx('uiError')
        return true
      }
      ctx.enterAction('skill', input)
      return true
    }
    if (kind === 'Q') {
      if (ctx.player.sp < SP_CONFIG.ULT_COST) {
        ctx.playSfx('uiError')
        ctx.floatText(`能量不足 (${Math.floor(ctx.player.sp)}/100)`, 'info', -36)
        return true
      }
      ctx.player.sp = 0
      ctx.enterAction('ult', input)
      return true
    }
    return false
  },
  isHurtSuperArmor(player) {
    return getRt(player).shieldTimer > 0
  },
  onIncomingHit(ctx, rawDamage) {
    const rt = getRt(ctx.player)
    if (rt.shieldTimer <= 0) return false
    rt.shieldHp -= Math.max(1, rawDamage)
    if (rt.shieldHp <= 0) {
      rt.shieldTimer = 0
      rt.shieldHp = 0
      if (ctx.player === ctx.world.player) {
        pushCombatVfx(
          ctx.world,
          'shield_break',
          ctx.player.x + ctx.player.w * 0.5,
          ctx.player.y + ctx.player.h * 0.5,
          42,
          0.28
        )
      }
    }
    return false
  },
  getOutgoingDamageMult(player, actionState) {
    if (actionState === 'a1' || actionState === 'a2' || actionState === 'a3') {
      return getRt(player).sweepingTimer > 0 ? 1.3 : 1.0
    }
    return 1.0
  },
  getHitRangeScale(player, actionState) {
    if (actionState === 'a1' || actionState === 'a2' || actionState === 'a3') {
      return getRt(player).sweepingTimer > 0 ? 1.45 : 1.0
    }
    return 1.0
  },
  getIncomingKnockMult(player) {
    return getRt(player).shieldTimer > 0 ? 0.68 : 1.0
  },
  buildHudView(ctx) {
    const p = ctx.player
    const rt = getRt(p)
    const st = p.actionState
    const statusTiles = []
    if (rt.shieldTimer > 0) {
      statusTiles.push({
        iconId: HERO_HUD_ICON_IDS.SHIELD,
        fallback: '盾',
        label: `岩盾 ${rt.shieldTimer.toFixed(1)}s`,
        theme: 'gold' as const,
        iconTint: 'gold' as const,
        textTint: 'gold' as const,
        detailTitle: '护心铠 · 黄金岩盾',
        detailMeta: `剩余时长：${rt.shieldTimer.toFixed(1)}s · 护盾残量 ${Math.max(0, Math.round(rt.shieldHp))}`,
        detailDesc:
          '免疫受击打断（霸体）、承受击飞降至 68% 并可格挡敌方飞行道具；同时为周围队友施加 2.5s 护心余晖减伤。注意高重击破盾招式会对护盾造成 2.5 倍削盾。'
      })
    }
    if (rt.sweepingTimer > 0) {
      statusTiles.push({
        iconId: HERO_HUD_ICON_IDS.HEAVY_BLADE,
        fallback: '剑',
        label: `巨剑 ${rt.sweepingTimer.toFixed(1)}s`,
        theme: 'gold' as const,
        iconTint: 'gold' as const,
        textTint: 'gold' as const,
        detailTitle: '大扫除 · 黄金巨剑',
        detailMeta: `剩余时长：${rt.sweepingTimer.toFixed(1)}s · 范围 1.45× / 伤害 1.3×`,
        detailDesc:
          '大扫除爆发期间挥舞超长黄金巨剑，普通攻击范围、伤害与击飞大幅强化，重砸末尾可触发岩结晶反应。'
      })
    }
    return {
      inAttack: st === 'a1' || st === 'a2' || st === 'a3',
      inSkill: st === 'skill',
      inDodge: st === 'dodge',
      attackTitle: rt.sweepingTimer > 0 ? '黄金巨剑' : '西风剑术',
      skillTitle: '护心铠',
      skillCd: rt.skillCd,
      skillMaxCd: SKILL_CD_SEC,
      skillHighlighted: rt.shieldTimer > 0,
      ultTitle: '大扫除',
      dodgeTitle: '骑士垫步',
      dodgeCd: p.dodgeCd,
      statusTiles
    }
  }
}

export const NOELLE_HERO_KIT: HeroKit = {
  id: 'noelle',
  proto: NOELLE_PROTO,
  behavior: NOELLE_BEHAVIOR,
  moves: NOELLE_MOVES,
  weapons: NOELLE_WEAPONS,
  renderRig: renderNoelleRig,
  hooks: NOELLE_HOOKS
}
