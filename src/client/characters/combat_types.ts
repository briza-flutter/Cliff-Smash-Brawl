/**
 * 原神风悬崖大乱斗 - 英雄战斗配置与生命周期钩子核心类型定义
 * 公共战斗/输入/HUD 系统仅依赖本文件声明的契约，不直接耦合具体英雄。
 * 已去除轻重击与快捷栏 1~4，统一对齐原神本体：普攻(A) / 元素战技(E) / 元素爆发(Q) / 闪避(D) + 体力条。
 */

import type { SfxKey } from '../audio_config'
import type {
  FloatingTextKind,
  HeroFieldKind,
  HeroProjectileKind,
  InputSnapshot,
  MapleWorld,
  PlayerState
} from '../world/types'
import type { RigBox } from './rig_common'
import type { HeroId, HeroPortraitSpec, HeroProto, HeroRigKind, WeaponProto } from './types'

export interface EndlessBonusSummary {
  readonly extraFuryChains: number
  readonly furyWindowBonusSec: number
  readonly trinityResonanceStacks: number
  readonly aegisRiposteStacks: number
  readonly dodgeSynergyTier: 0 | 2 | 4
  readonly heavySynergyTier: 0 | 2 | 4
  readonly ultSpSynergyTier: 0 | 2 | 4
  readonly bastionSynergyTier: 0 | 2 | 4
}

/** 所有英雄必须具备的通用基础动作状态 ID */
export type CommonActionStateId =
  'idle' | 'run' | 'jump' | 'a1' | 'a2' | 'a3' | 'skill' | 'dodge' | 'ult' | 'hurt' | 'defeat'

/** 角色战斗动作状态 ID（通用状态 + 各英雄自由扩展状态） */
export type ActionStateId = CommonActionStateId | (string & {})

/** 攻击判定区域空间类型（`front` 角色前方 / `both` 自身周围双侧 / `ult` 贴身或大范围） */
export type HitWindowArea = 'front' | 'both' | 'ult'

/** 招式分类（对齐原神：普攻 / 元素战技 / 闪避 / 元素爆发 / 受击） */
export type MoveCategory = 'idle' | 'attack' | 'skill' | 'dodge' | 'ult' | 'hurt'

/** 动作播放速率随攻速缩放的模式 */
export type MovePlaybackScaleMode = 'atk_speed' | 'half_atk_speed' | 'fixed'

/** 动作期间位移驱动参数 */
export interface MoveMotionDef {
  readonly startU: number
  readonly endU: number
  readonly speed: number
  readonly easeOutFromU?: number
  readonly dirMode?: 'facing' | 'backstep'
  readonly scaleWithAtkSpeed?: boolean
  readonly counterInputFactor?: number
  readonly groundedOnly?: boolean
  readonly fallbackToMoveControl?: boolean
}

/** 动作期间允许玩家方向键微调走位的速度系数 */
export interface MoveAirControlDef {
  readonly groundedFactor: number
  readonly airFactor: number
}

/** 单段攻击判定的配置 */
export interface HitWindowDef {
  readonly at: number
  readonly mult: number
  readonly sp: number
  readonly area: HitWindowArea
  readonly rangeW: number
  readonly rangeH: number
  readonly maxTargets: number
  readonly knockX: number
  readonly launchY: number
  readonly hitstun: number
  readonly offsetX?: number
  /** 命中时是否附加 6 秒断流印记 */
  readonly applyRiptide?: boolean
  /** 命中带有断流印记的目标时是否引爆断流（产生额外击退与水爆） */
  readonly triggerRiptide?: boolean
  /** 命中引爆断流后是否消耗掉该印记 */
  readonly consumeRiptide?: boolean
}

/** 单个招式/动作的状态机、物理运动与数值平衡配置 */
export interface MoveBalanceDef {
  readonly label: string
  readonly duration: number
  /** 允许取消进入闪避或后续动作的最早进度（0~1） */
  readonly cancelAt: number
  /** 允许衔接下一段普攻的最早进度（0~1，缺省沿用 cancelAt） */
  readonly lightCancelAt?: number
  readonly hitstop?: number
  readonly shake?: number
  readonly spCost: number
  readonly hits: readonly HitWindowDef[]
  readonly category?: MoveCategory
  readonly sfx?: SfxKey
  readonly lockFacingOnEnter?: boolean
  readonly allowTurn?: boolean
  readonly playbackScale?: MovePlaybackScaleMode
  readonly enterHopVy?: number
  readonly enterHopGroundedOnly?: boolean
  readonly motion?: MoveMotionDef
  readonly moveControl?: MoveAirControlDef
  readonly trailRange?: readonly [number, number]
  readonly invulnEndU?: number
  readonly hoverRange?: readonly [number, number]
  readonly endWindow?: 'postAttack'
}

/** 元素能量配置（对齐预览 HTML 0~100 能量体系） */
export const SP_CONFIG = {
  MAX_SP: 100,
  INITIAL_SP: 100,
  ULT_COST: 100,
  EXTRA_TARGET_SP: 0,
  MAX_EXTRA_SP_TARGETS: 0,
  SP_GAIN_MULT: 1.0
} as const

/** 体力条配置（防止无限闪避） */
export const STAMINA_CONFIG = {
  MAX_STAMINA: 100,
  /** 单次闪避消耗 35 体力：满体力最多连续闪避 2 次，第 3 次必须等待回复 */
  DODGE_COST: 35,
  /** 闪避短防误触冷却（秒） */
  DODGE_CD_SEC: 0.45,
  /** 体力每秒回复量 */
  REGEN_PER_SEC: 28,
  /** 消耗体力后延迟恢复时长（秒） */
  REGEN_DELAY_SEC: 0.75
} as const

export const HERO_HUD_ICON_IDS = {
  BOLT: 110024,
  WAVE: 110029,
  FLAME: 110038,
  SWORD: 102012,
  HEAVY_BLADE: 102051,
  SHIELD: 110021,
  DASH: 102049,
  ULT: 102048
} as const

export interface HeroDodgeBehavior {
  readonly mode: 'dash'
  readonly initInvulnSec: number
  readonly invulnEndU: number
  readonly chainCancelAt?: number
  readonly allowTurn: boolean
  readonly leaveTrail: boolean
  readonly dashSpeed: number
  readonly dashEndU: number
}

export type UltBossControl = 'none' | 'knockback' | 'full'

export interface HeroUltBehavior {
  readonly mode: 'stationary_cast'
  readonly interruptBoss?: boolean
  readonly bossControl?: UltBossControl
  readonly allowTurnDuringUlt: boolean
  readonly hoverRange: readonly [number, number]
  readonly leaveTrail: boolean
}

export interface HeroHudLabels {
  readonly attack: string
  readonly skill: string
  readonly ult: string
  readonly dodge: string
}

export interface HeroUpgradeMessages {
  readonly weaponTier1: string
  readonly weaponTier2: string
}

export interface HeroCombatBehavior {
  readonly rigKind: HeroRigKind
  readonly skillCdSec: number
  readonly dodge: HeroDodgeBehavior
  readonly ult: HeroUltBehavior
  readonly hud: HeroHudLabels
  readonly upgradeMessages: HeroUpgradeMessages
}

/** 玩家输入动作分类（A=普通攻击，E=元素战技，Q=元素爆发，D=闪避） */
export type ActionInputKind = 'A' | 'E' | 'Q' | 'D'

export interface HeroStatBonuses {
  readonly critBonus?: number
  readonly critMultBonus?: number
  readonly critResistBonus?: number
  readonly atkSpeedBonus?: number
  readonly defBonus?: number
  readonly atkCapBonus?: number
}

export interface HeroStatusTileSpec {
  readonly iconId: number
  readonly fallback: string
  readonly label: string
  readonly theme: 'gold' | 'cyan' | 'emerald' | 'red' | 'silver'
  readonly iconTint: 'gold' | 'cyan' | 'emerald' | 'red' | 'silver' | 'white'
  readonly textTint: 'gold' | 'cyan' | 'emerald' | 'red' | 'silver'
  readonly detailTitle?: string
  readonly detailMeta?: string
  readonly detailDesc?: string
}

export interface HeroQuickSlotView {
  readonly iconId: number
  readonly fallbackLabel: string
  readonly highlighted: boolean
  readonly active: boolean
  readonly muted: boolean
  readonly iconTint: 'gold' | 'cyan' | 'white' | 'silver'
  readonly pcBadgeText?: string
  readonly pcBadgeTint?: 'gold' | 'cyan' | 'white' | 'silver'
  readonly mobileLabel?: string
}

/** HUD / 移动端右下角技能区统一视图投影（普攻 / E 战技 / Q 爆发 / 闪避） */
export interface HeroHudView {
  readonly inAttack: boolean
  readonly inSkill: boolean
  readonly inDodge: boolean
  readonly attackTitle: string
  readonly skillTitle: string
  readonly skillCd: number
  readonly skillMaxCd: number
  readonly skillBadge?: string
  readonly skillHighlighted?: boolean
  readonly ultTitle: string
  readonly dodgeTitle: string
  readonly dodgeCd: number
  readonly statusTiles: readonly HeroStatusTileSpec[]
}

export interface SpawnHeroProjectileSpec {
  readonly kind: HeroProjectileKind
  readonly x: number
  readonly y: number
  readonly vx: number
  readonly vy: number
  readonly gravity: number
  readonly w: number
  readonly h: number
  readonly facing: 1 | -1
  readonly maxAge: number
  readonly mult: number
  readonly spGain: number
  readonly knockX: number
  readonly launchY: number
  readonly hitstun: number
  readonly applyRiptide?: boolean
  readonly triggerRiptide?: boolean
  readonly multiHitInterval?: number
}

export interface SpawnHeroFieldSpec {
  readonly kind: HeroFieldKind
  readonly x: number
  readonly y: number
  readonly radius: number
  readonly maxAge: number
}

/** 英雄生命周期钩子可访问的受控世界上下文 */
export interface HeroHookContext {
  readonly world: MapleWorld
  readonly player: PlayerState
  readonly uiBlocking?: boolean
  enterAction(this: void, state: ActionStateId, input: InputSnapshot): void
  canCancel(this: void, kind: ActionInputKind): boolean
  playSfx(this: void, key: SfxKey): void
  floatText(this: void, text: string, kind: FloatingTextKind, offsetY?: number): void
  recalcStats(this: void, refillHp?: boolean): void
  getPlaybackScale(this: void, state: ActionStateId): number
  isCombatBusy(this: void): boolean
  hasSameMapPeers(this: void): boolean
  spawnHeroProjectile(this: void, spec: SpawnHeroProjectileSpec): void
  spawnHeroField(this: void, spec: SpawnHeroFieldSpec): void
  applyGaleSuction(this: void, dt: number): void
}

/** 英雄专属机制钩子契约 */
export interface HeroCombatHooks {
  createRuntimeState(this: void): Record<string, unknown>
  resetForMap?(this: void, runtime: Record<string, unknown>, isSafeZone: boolean): void
  onHurtInterrupt?(this: void, ctx: HeroHookContext, isDead: boolean): void
  onUpdate?(this: void, ctx: HeroHookContext, dt: number, input: InputSnapshot): void
  onTryInput?(
    this: void,
    ctx: HeroHookContext,
    kind: ActionInputKind,
    input: InputSnapshot
  ): boolean
  canCancel?(this: void, ctx: HeroHookContext, kind: ActionInputKind): boolean | undefined
  shouldSuppressBuffer?(this: void, ctx: HeroHookContext, kind: ActionInputKind): boolean
  onDispatchAction?(this: void, ctx: HeroHookContext, kind: 'A', input: InputSnapshot): boolean
  onEnterAction?(this: void, ctx: HeroHookContext, state: ActionStateId, input: InputSnapshot): void
  onStepActiveMove?(
    this: void,
    ctx: HeroHookContext,
    dt: number,
    actionDt: number,
    input: InputSnapshot
  ): 'hold' | 'ended_early' | undefined
  onStepVelocity?(this: void, ctx: HeroHookContext, moveDir: number, u: number): boolean
  shouldFreezeHorizontal?(this: void, player: PlayerState): boolean
  shouldLockActionTime?(this: void, player: PlayerState): boolean
  shouldLockTurn?(this: void, player: PlayerState): boolean
  shouldSampleTrail?(this: void, player: PlayerState, u: number): boolean
  isHurtSuperArmor?(this: void, player: PlayerState): boolean
  onIncomingHit?(
    this: void,
    ctx: HeroHookContext,
    rawDamage: number,
    sourceCenterX: number
  ): boolean
  onAttackHit?(
    this: void,
    ctx: HeroHookContext,
    actionState: ActionStateId,
    hadRealCrit: boolean
  ): void
  getStatBonuses?(this: void, player: PlayerState): HeroStatBonuses | undefined
  getOutgoingDamageMult?(this: void, player: PlayerState, actionState: ActionStateId): number
  getHitRangeScale?(this: void, player: PlayerState, actionState: ActionStateId): number
  getIncomingKnockMult?(this: void, player: PlayerState): number
  buildHudView?(this: void, ctx: HeroHookContext): HeroHudView
}

/** 主角骨骼渲染分发函数签名 */
export type HeroRigRenderer = (
  this: void,
  out: RigBox[],
  startIdx: number,
  p: PlayerState,
  heroProto: HeroProto,
  behavior: HeroCombatBehavior,
  moveDef: MoveBalanceDef,
  effTime: number,
  worldTime: number
) => number

/** 单个可玩英雄的完整自包含定义 */
export interface HeroKit {
  readonly id: HeroId
  readonly proto: HeroProto
  readonly behavior: HeroCombatBehavior
  readonly moves: Record<CommonActionStateId, MoveBalanceDef> &
    Partial<Record<string, MoveBalanceDef>>
  readonly weapons: readonly WeaponProto[]
  readonly portrait?: HeroPortraitSpec
  readonly renderRig?: HeroRigRenderer
  readonly hooks: HeroCombatHooks
}
