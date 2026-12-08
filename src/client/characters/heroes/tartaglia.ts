/**
 * 达达利亚 (Tartaglia / 公子) - 水系双形态 HeroKit（1:1 还原 previews/q (1).html）
 */

import {
  HERO_HUD_ICON_IDS,
  SP_CONFIG,
  type ActionInputKind,
  type ActionStateId,
  type HeroCombatBehavior,
  type HeroCombatHooks,
  type HeroHookContext,
  type HeroKit,
  type MoveBalanceDef
} from '../combat_types'
import { renderTartagliaRig } from '../rigs/tartaglia_rig'
import type { HeroProto, WeaponProto } from '../types'

const SWITCH_CD_SEC = 2.2

export const TARTAGLIA_PROTO: HeroProto = {
  id: 'tartaglia',
  name: '达达利亚',
  title: '愚人众执行官末席「公子」',
  roleTag: '水系 · 双形态切换',
  weaponName: '冬极白星 / 纯水双刃',
  weaponIconId: 102012,
  armorName: '至冬冬装大衣',
  badgeText: '水',
  themeColor: [56, 189, 248, 255],
  summary: 'E技能自由切换水弓与纯水双刃，断流印记引爆范围水爆！',
  skillHints: [
    '普攻：弓态3连甩断流箭 / 近战双刃接纯水长枪',
    'E：魔王武装·狂澜（切换远程水弓 ↔ 近战双刃）',
    'Q：弓态魔弹一闪(返还35能) / 近战尽灭水光',
    '闪避：激流闪步（消耗体力，无敌帧与空中返场）'
  ],
  moveGuide: [
    '远程水弓 B1→B2→B3：中距离压制，第3段徒手甩箭必挂6秒【断流】',
    '战技 E（CD 2.2s）：周身水浪震退周围敌人，并在水弓与纯水双刃间切换',
    '近战双刃 M1→M2→M3：高速连斩接双刃合体纯水长枪横扫，命中【断流】触发水爆',
    '爆发 Q（100能量）：弓态【魔弹一闪】返还35能量；近战【尽灭水光】全场强推 KO',
    '闪避 / 下落：无敌闪避躲过攻击后2.2s内下次普攻变为重击（拼刀压制）；空中 ↓+普攻 发动陨击下砸（重击破盾）'
  ],
  portraitKind: 'tartaglia',
  w: 44,
  h: 70,
  baseHp: 510,
  baseAtk: 108,
  baseDef: 22,
  baseCrit: 0.2,
  moveSpeed: 310,
  jumpVel: -520,
  doubleJumpVel: -460,
  attackW: 90,
  maxTargets: 4,
  parts: []
}

export const TARTAGLIA_WEAPONS: readonly WeaponProto[] = [
  {
    id: 'tartaglia_polar_star',
    heroId: 'tartaglia',
    slotIndex: 0,
    name: '冬极白星',
    iconId: 102012,
    bossTier: 0,
    sourceLabel: '愚人众制式神装',
    rarity: 'starter',
    bonusAtk: 0,
    bonusCrit: 0,
    bonusCritMult: 0,
    bonusAtkSpeed: 0,
    bonusHp: 0,
    bonusDef: 0,
    accentColor: [56, 189, 248, 255],
    summary: '以纯净纯水凝形的冬极水弓与魔王武装双刃。'
  }
]

const BASE_MOVES: Record<string, MoveBalanceDef> = {
  idle: { label: '待机', duration: 2.4, cancelAt: 0, spCost: 0, category: 'idle', hits: [] },
  run: { label: '奔跑', duration: 0.5, cancelAt: 0, spCost: 0, category: 'idle', hits: [] },
  jump: { label: '跳跃', duration: 0.68, cancelAt: 0, spCost: 0, category: 'idle', hits: [] },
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
    label: '激流闪步',
    duration: 0.34,
    cancelAt: 0.65,
    spCost: 0,
    category: 'dodge',
    sfx: 'dodgeDash',
    allowTurn: false,
    playbackScale: 'fixed',
    invulnEndU: 0.72,
    trailRange: [0.06, 0.72],
    motion: { startU: 0.0, endU: 0.72, speed: 560, easeOutFromU: 0.48 },
    hits: []
  },
  b1: {
    label: '断雨·挺身速射',
    duration: 0.36,
    cancelAt: 0.48,
    spCost: 0,
    category: 'attack',
    sfx: 'swordLight',
    allowTurn: true,
    endWindow: 'postAttack',
    motion: { startU: 0, endU: 0.3, speed: 70 },
    hits: []
  },
  b2: {
    label: '断雨·低姿垫步射',
    duration: 0.4,
    cancelAt: 0.48,
    spCost: 0,
    category: 'attack',
    sfx: 'swordLight',
    allowTurn: true,
    endWindow: 'postAttack',
    motion: { startU: 0, endU: 0.4, speed: 170 },
    hits: []
  },
  b3: {
    label: '断雨·徒手甩断流箭',
    duration: 0.52,
    cancelAt: 0.52,
    spCost: 0,
    category: 'attack',
    sfx: 'swordHeavy',
    allowTurn: true,
    endWindow: 'postAttack',
    motion: { startU: 0.1, endU: 0.45, speed: 95 },
    hits: []
  },
  m1: {
    label: '魔王武装·右刃斜斩',
    duration: 0.34,
    cancelAt: 0.48,
    spCost: 0,
    category: 'attack',
    sfx: 'swordLight',
    allowTurn: true,
    endWindow: 'postAttack',
    motion: { startU: 0.05, endU: 0.45, speed: 150 },
    hits: [
      {
        at: 0.24,
        mult: 0.9,
        sp: 10,
        area: 'front',
        rangeW: 110,
        rangeH: 84,
        maxTargets: 4,
        knockX: 160,
        launchY: -180,
        hitstun: 0.24,
        triggerRiptide: true
      }
    ]
  },
  m2: {
    label: '魔王武装·左刃反撩',
    duration: 0.36,
    cancelAt: 0.48,
    spCost: 0,
    category: 'attack',
    sfx: 'swordLight',
    allowTurn: true,
    endWindow: 'postAttack',
    motion: { startU: 0.05, endU: 0.45, speed: 150 },
    hits: [
      {
        at: 0.24,
        mult: 1.0,
        sp: 12,
        area: 'front',
        rangeW: 112,
        rangeH: 88,
        maxTargets: 4,
        knockX: 175,
        launchY: -290,
        hitstun: 0.28,
        triggerRiptide: true
      }
    ]
  },
  m3: {
    label: '魔王武装·纯水长枪横扫',
    duration: 0.52,
    cancelAt: 0.54,
    spCost: 0,
    category: 'attack',
    sfx: 'swordHeavy',
    hitstop: 0.04,
    shake: 4,
    allowTurn: true,
    endWindow: 'postAttack',
    motion: { startU: 0.05, endU: 0.5, speed: 220 },
    hits: [
      {
        at: 0.32,
        mult: 1.45,
        sp: 14,
        area: 'front',
        rangeW: 165,
        rangeH: 94,
        maxTargets: 4,
        knockX: 340,
        launchY: -360,
        hitstun: 0.36,
        applyRiptide: true,
        triggerRiptide: true
      }
    ]
  },
  stance_switch: {
    label: '魔王武装·狂澜',
    duration: 0.42,
    cancelAt: 0.65,
    spCost: 0,
    category: 'skill',
    sfx: 'waveCast',
    hitstop: 0.035,
    shake: 4,
    allowTurn: false,
    motion: { startU: 0, endU: 0.35, speed: 60 },
    hits: [
      {
        at: 0.22,
        mult: 1.15,
        sp: 8,
        area: 'both',
        rangeW: 190,
        rangeH: 96,
        maxTargets: 4,
        knockX: 280,
        launchY: -280,
        hitstun: 0.32
      }
    ]
  },
  burst_bow: {
    label: '极恶技·魔弹一闪',
    duration: 0.78,
    cancelAt: 0.85,
    spCost: SP_CONFIG.ULT_COST,
    category: 'ult',
    sfx: 'lannUlt',
    invulnEndU: 0.68,
    hoverRange: [0.1, 0.65],
    hits: []
  },
  burst_melee: {
    label: '极恶技·尽灭水光',
    duration: 0.86,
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
        mult: 2.35,
        sp: 0,
        area: 'both',
        rangeW: 320,
        rangeH: 130,
        maxTargets: 6,
        knockX: 490,
        launchY: -420,
        hitstun: 0.48,
        triggerRiptide: true,
        consumeRiptide: true
      }
    ]
  }
}
export const TARTAGLIA_MOVES: HeroKit['moves'] = {
  idle: BASE_MOVES.idle,
  run: BASE_MOVES.run,
  jump: BASE_MOVES.jump,
  hurt: BASE_MOVES.hurt,
  defeat: BASE_MOVES.defeat,
  dodge: BASE_MOVES.dodge,
  a1: BASE_MOVES.b1,
  a2: BASE_MOVES.b2,
  a3: BASE_MOVES.b3,
  skill: BASE_MOVES.stance_switch,
  ult: BASE_MOVES.burst_bow,
  ...BASE_MOVES
}

export const TARTAGLIA_BEHAVIOR: HeroCombatBehavior = {
  rigKind: 'tartaglia',
  skillCdSec: SWITCH_CD_SEC,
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
  hud: { attack: '断雨 / 双刃', skill: '切换形态', ult: '极恶技', dodge: '激流闪步' },
  upgradeMessages: { weaponTier1: '冬极白星威力提升！', weaponTier2: '魔王武装水刃共鸣强化！' }
}

interface TartagliaRt {
  stance: 'bow' | 'melee'
  switchCd: number
  comboStep: number
  comboWindow: number
  weaponTimer: number
  weaponAlpha: number
  projFired: boolean
}

function getRt(p: HeroHookContext['player']): TartagliaRt {
  let rt = p.heroRuntime as unknown as TartagliaRt | undefined
  if (rt === undefined) {
    rt = {
      stance: 'bow',
      switchCd: 0,
      comboStep: 0,
      comboWindow: 0,
      weaponTimer: 0,
      weaponAlpha: 0,
      projFired: false
    }
    p.heroRuntime = rt as unknown as Record<string, unknown>
  }
  return rt
}

const TARTAGLIA_HOOKS: HeroCombatHooks = {
  createRuntimeState() {
    return {
      stance: 'bow',
      switchCd: 0,
      comboStep: 0,
      comboWindow: 0,
      weaponTimer: 0,
      weaponAlpha: 0,
      projFired: false
    }
  },
  resetForMap(runtime) {
    const rt = runtime as unknown as TartagliaRt
    rt.stance = 'bow'
    rt.switchCd = 0
    rt.comboStep = 0
    rt.comboWindow = 0
    rt.weaponTimer = 0
    rt.weaponAlpha = 0
    rt.projFired = false
  },
  onUpdate(ctx, dt) {
    const rt = getRt(ctx.player)
    if (rt.switchCd > 0) rt.switchCd = Math.max(0, rt.switchCd - dt)
    if (rt.comboWindow > 0) rt.comboWindow = Math.max(0, rt.comboWindow - dt)
    const st = ctx.player.actionState
    const inCombat =
      st === 'b1' ||
      st === 'b2' ||
      st === 'b3' ||
      st === 'm1' ||
      st === 'm2' ||
      st === 'm3' ||
      st === 'stance_switch' ||
      st === 'burst_bow' ||
      st === 'burst_melee'
    if (inCombat) {
      rt.weaponTimer = Math.max(rt.weaponTimer, 2.2)
    } else if (rt.weaponTimer > 0) {
      rt.weaponTimer = Math.max(0, rt.weaponTimer - dt)
    }
    rt.weaponAlpha =
      rt.weaponTimer > 0
        ? Math.min(1, rt.weaponAlpha + dt * 10)
        : Math.max(0, rt.weaponAlpha - dt * 2.2)
  },
  onEnterAction(ctx, state) {
    const rt = getRt(ctx.player)
    rt.projFired = false
    if (
      state === 'b1' ||
      state === 'b2' ||
      state === 'b3' ||
      state === 'm1' ||
      state === 'm2' ||
      state === 'm3'
    ) {
      rt.weaponTimer = 2.2
      rt.weaponAlpha = 1
    } else if (state === 'stance_switch') {
      rt.weaponTimer = 2.2
      rt.weaponAlpha = 1
      rt.switchCd = SWITCH_CD_SEC
    } else if (state === 'burst_bow' || state === 'burst_melee') {
      rt.weaponTimer = 2.6
      rt.weaponAlpha = 1
    }
  },
  onTryInput(ctx, kind: ActionInputKind, input) {
    const rt = getRt(ctx.player)
    if (kind === 'E') {
      if (
        ctx.player.actionState === 'burst_bow' ||
        ctx.player.actionState === 'burst_melee' ||
        ctx.player.actionState === 'dodge'
      )
        return true
      if (rt.switchCd > 0) {
        ctx.floatText(`切换冷却 ${rt.switchCd.toFixed(1)}s`, 'info', -36)
        ctx.playSfx('uiError')
        return true
      }
      rt.stance = rt.stance === 'bow' ? 'melee' : 'bow'
      rt.comboStep = 0
      rt.comboWindow = 0
      ctx.floatText(rt.stance === 'melee' ? '魔王武装 · 双刃' : '冬极白星 · 水弓', 'sp', -40)
      ctx.enterAction('stance_switch', input)
      return true
    }
    if (kind === 'Q') {
      if (ctx.player.sp < SP_CONFIG.ULT_COST) {
        ctx.playSfx('uiError')
        ctx.floatText(`能量不足 (${Math.floor(ctx.player.sp)}/100)`, 'info', -36)
        return true
      }
      if (rt.stance === 'melee') {
        ctx.player.sp = 0
        ctx.floatText('极恶技 · 尽灭水光！', 'sp', -44)
        ctx.enterAction('burst_melee', input)
      } else {
        ctx.player.sp = 35
        ctx.floatText('魔弹一闪！(返还35能量)', 'sp', -44)
        ctx.enterAction('burst_bow', input)
      }
      return true
    }
    return false
  },
  onDispatchAction(ctx, _kind, input) {
    const rt = getRt(ctx.player)
    const prefix = rt.stance === 'melee' ? 'm' : 'b'
    const st = ctx.player.actionState
    const inChain = rt.comboWindow > 0 || st === `${prefix}1` || st === `${prefix}2`
    const nextStep = inChain ? (rt.comboStep % 3) + 1 : 1
    rt.comboStep = nextStep
    rt.comboWindow = 0.65
    ctx.enterAction(`${prefix}${nextStep}` as ActionStateId, input)
    return true
  },
  onStepActiveMove(ctx) {
    const p = ctx.player
    const rt = getRt(p)
    const st = p.actionState
    if (rt.projFired) return undefined
    const move = TARTAGLIA_MOVES[st]
    if (move === undefined || move.duration <= 0) return undefined
    const u = p.actionTime / move.duration
    const fireAt = st === 'b3' || st === 'burst_bow' ? 0.36 : 0.26
    if ((st === 'b1' || st === 'b2' || st === 'b3' || st === 'burst_bow') && u >= fireAt) {
      rt.projFired = true
      const cx = p.x + p.w * 0.5 + p.facing * 24
      const footY = p.y + p.h
      if (st === 'b1') {
        ctx.spawnHeroProjectile({
          kind: 'hydro_arrow',
          x: cx,
          y: footY - 44,
          vx: p.facing * 540,
          vy: 0,
          gravity: 0,
          w: 28,
          h: 16,
          facing: p.facing,
          maxAge: 0.62,
          mult: 0.82,
          spGain: 8,
          knockX: 95,
          launchY: -95,
          hitstun: 0.16
        })
      } else if (st === 'b2') {
        ctx.spawnHeroProjectile({
          kind: 'hydro_arrow',
          x: cx,
          y: footY - 37,
          vx: p.facing * 560,
          vy: 0,
          gravity: 0,
          w: 28,
          h: 16,
          facing: p.facing,
          maxAge: 0.6,
          mult: 0.88,
          spGain: 10,
          knockX: 110,
          launchY: -105,
          hitstun: 0.16
        })
      } else if (st === 'b3') {
        ctx.spawnHeroProjectile({
          kind: 'riptide_arrow',
          x: cx,
          y: footY - 49,
          vx: p.facing * 580,
          vy: -95,
          gravity: 400,
          w: 32,
          h: 20,
          facing: p.facing,
          maxAge: 0.68,
          mult: 1.1,
          spGain: 12,
          knockX: 185,
          launchY: -195,
          hitstun: 0.24,
          applyRiptide: true
        })
      } else {
        ctx.spawnHeroProjectile({
          kind: 'burst_arrow',
          x: cx,
          y: footY - 48,
          vx: p.facing * 660,
          vy: 0,
          gravity: 0,
          w: 48,
          h: 36,
          facing: p.facing,
          maxAge: 1.05,
          mult: 1.95,
          spGain: 0,
          knockX: 340,
          launchY: -310,
          hitstun: 0.36,
          applyRiptide: true,
          triggerRiptide: true
        })
      }
    }
    return undefined
  },
  buildHudView(ctx) {
    const p = ctx.player
    const rt = getRt(p)
    const st = p.actionState
    const isMelee = rt.stance === 'melee'
    return {
      inAttack:
        st === 'b1' || st === 'b2' || st === 'b3' || st === 'm1' || st === 'm2' || st === 'm3',
      inSkill: st === 'stance_switch',
      inDodge: st === 'dodge',
      attackTitle: isMelee ? '双刃连斩' : '断雨水弓',
      skillTitle: isMelee ? '切回水弓' : '魔王武装',
      skillCd: rt.switchCd,
      skillMaxCd: SWITCH_CD_SEC,
      skillBadge: isMelee ? '近战' : '弓',
      skillHighlighted: isMelee,
      ultTitle: isMelee ? '尽灭水光' : '魔弹一闪',
      dodgeTitle: '激流闪步',
      dodgeCd: p.dodgeCd,
      statusTiles: [
        {
          iconId: isMelee ? HERO_HUD_ICON_IDS.SWORD : HERO_HUD_ICON_IDS.BOLT,
          fallback: isMelee ? '刃' : '弓',
          label: isMelee ? '双刃态' : '水弓态',
          theme: 'cyan',
          iconTint: 'cyan',
          textTint: 'cyan',
          detailTitle: isMelee ? '魔王武装 · 双刃态' : '流矢连射 · 水弓态',
          detailMeta: isMelee ? '当前形态：近战水刃 · 攻击附着水元素' : '当前形态：远程水箭 · 按 E 切双刃态',
          detailDesc: isMelee
            ? '高速水元素双刃近身压制，命中可引爆断流并挂水（可与火蒸发、风扩散、岩结晶）；再次按 E 或持续结束恢复水弓态。'
            : '远程水箭持续牵制与挂水附着，保持中远距离消耗并伺机切入双刃连段。'
        }
      ]
    }
  }
}

export const TARTAGLIA_HERO_KIT: HeroKit = {
  id: 'tartaglia',
  proto: TARTAGLIA_PROTO,
  behavior: TARTAGLIA_BEHAVIOR,
  moves: TARTAGLIA_MOVES,
  weapons: TARTAGLIA_WEAPONS,
  renderRig: renderTartagliaRig,
  hooks: TARTAGLIA_HOOKS
}
