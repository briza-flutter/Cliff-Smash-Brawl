/**
 * 冒险岛风 2D RPG - 角色 / 怪物 / NPC 原型与像素部件定义
 */

import type { Rgba } from '../maps/types'

export type PartRole = 'body' | 'head' | 'weapon' | 'legL' | 'legR' | 'cape' | 'accent'

export interface SpritePart {
  readonly dx: number
  readonly dy: number
  readonly w: number
  readonly h: number
  readonly color: Rgba
  readonly role?: PartRole
}

/**
 * 已注册的可玩英雄 ID。
 * 新增英雄时先扩展此联合类型，`HEROES` / `HERO_MOVE_BALANCES` / `HERO_COMBAT_BEHAVIORS`
 * 均为 `Record<HeroId, ...>`，漏配任意一张表都会编译报错。
 */
export type HeroId = 'tartaglia' | 'noelle' | 'diluc' | 'jean'

/** 角色世界骨骼/纸娃娃渲染方案（`parts` 为直接使用 HeroProto.parts 的像素块通用方案） */
export type HeroRigKind = 'tartaglia' | 'noelle' | 'diluc' | 'jean' | 'parts'

/** 角色头像展示方案（`badge` 或省略时使用主题色 + 徽章符号兜底） */
export type HeroPortraitKind = 'tartaglia' | 'noelle' | 'diluc' | 'jean' | 'badge'

/** 像素头像单层矩形图元定义（坐标以 [50, 46] 为中心） */
export interface HeroPortraitLayerDef {
  readonly name: string
  readonly cx: number
  readonly cy: number
  readonly w: number
  readonly h: number
  readonly rotDeg: number
  readonly rgba: readonly [number, number, number, number]
}

/** 英雄像素头像注册描述（由各英雄模块自带，HUD 与面板自动汇总生成） */
export interface HeroPortraitSpec {
  readonly kind: Exclude<HeroPortraitKind, 'badge'>
  readonly layers: ReadonlyArray<HeroPortraitLayerDef>
  /** 英雄小屋大头像控件名前缀（需全局唯一） */
  readonly previewPrefix: string
}

export type WeaponRarity = 'starter' | 'rare' | 'epic' | 'legend' | 'mythic'

/**
 * 武器品阶（同时决定骨骼武器外观分支与分解返还）：
 * 0 初始 / 1 花蘑菇王系 / 2 北风狼王系 / 3 风魔龙系 / 4 蛇王系 / 5 深渊系
 */
export type WeaponBossTier = 0 | 1 | 2 | 3 | 4 | 5

export interface WeaponProto {
  readonly id: string
  /** 武器专属归属英雄 ID（严禁跨英雄混用） */
  readonly heroId: HeroId
  /** 在该英雄存档武器槽中的固定下标（0 为初始武器，1~3 为三大 Boss 武器） */
  readonly slotIndex: number
  readonly name: string
  readonly iconId: number
  readonly bossTier: WeaponBossTier
  /** Boss 掉落系列（与 `MonsterProto.weaponDrop.family` 对应；初始武器不填） */
  readonly dropFamily?: string
  readonly sourceLabel: string
  readonly rarity: WeaponRarity
  readonly bonusAtk: number
  readonly bonusCrit: number
  readonly bonusCritMult: number
  readonly bonusAtkSpeed: number
  readonly bonusHp: number
  readonly bonusDef: number
  /** 可选附加暴击抗性（0~1） */
  readonly bonusCritResist?: number
  /** 可选附加攻击上限解禁（预留后期高阶武器词条） */
  readonly bonusAtkCap?: number
  readonly accentColor: Rgba
  readonly summary: string
}

export interface HeroProto {
  readonly id: HeroId
  readonly name: string
  /** 职业称号（用于名录卡片与角色信息面板） */
  readonly title: string
  /** 战斗定位短标签 */
  readonly roleTag: string
  /** 专属主武器名称 */
  readonly weaponName: string
  /** 专属主武器图标资源 ID（用于铁匠铺熔炉展示，缺省使用默认剑图标） */
  readonly weaponIconId?: number
  /** 专属防具名称 */
  readonly armorName: string
  /** 专属防具图标资源 ID（用于铁匠铺熔炉展示，缺省使用默认铠甲图标） */
  readonly armorIconId?: number
  /** 徽章符号 */
  readonly badgeText: string
  /** 角色专属主题色（RGBA 0~255） */
  readonly themeColor: Rgba
  /** 一句话职业背景与定位介绍 */
  readonly summary: string
  /** 四项核心招式说明（普攻 / E 元素战技 / Q 元素爆发 / 闪避） */
  readonly skillHints: readonly [string, string, string, string]
  /** 详细出招表条目（供村落新手指导弹窗展示） */
  readonly moveGuide: ReadonlyArray<string>
  /** 像素头像预设类型（未配置或 `'badge'` 时自动以主题徽章框兜底） */
  readonly portraitKind?: HeroPortraitKind
  readonly w: number
  readonly h: number
  readonly baseHp: number
  readonly baseAtk: number
  readonly baseDef: number
  readonly baseCrit: number
  /** 基础暴击抗性（0~1，缺省取 CONFIG.PLAYER.BASE_CRIT_RESIST） */
  readonly baseCritResist?: number
  /** 基础暴击伤害系数（如 1.65 表示暴击造成 165% 伤害；缺省取 CONFIG.PLAYER.CRIT_MULT） */
  readonly baseCritMult?: number
  readonly moveSpeed: number
  readonly jumpVel: number
  readonly doubleJumpVel: number
  readonly attackW: number
  readonly maxTargets: number
  readonly parts: readonly SpritePart[]
}

/** 拥有独立多段骨骼与招式状态机的大型 Boss 类型 */
export type BossKind =
  'boreas' | 'dvalin' | 'ferghus' | 'gold_slime' | 'mirror' | 'bug_demon' | 'lakoria' | 'kraken'

/** 无尽深渊第 31 层四大彩蛋首领原型 ID */
export type EasterEggBossId =
  'easter_ferghus' | 'easter_gold_slime' | 'easter_mirror' | 'easter_bug_demon'

/** Boss 斩击/冲击波特效配色方案（专有 Boss 各自一套 + 常规怪物通用 `regular`） */
export type BossFxPaletteId = BossKind | 'regular'

/** 强化保护石可保护的最高目标等级（+N 仅限当前 <= N-1 时使用） */
export type ProtectStoneTier = 10 | 11 | 12 | 13 | 14 | 15

export const PROTECT_STONE_TIERS: readonly ProtectStoneTier[] = [10, 11, 12, 13, 14, 15]

/** +1N 100% 强化卷对应目标强化等级（仅可在强化至对应等级 +10~+15 时使用） */
export type UpgradeScrollTier = ProtectStoneTier
export const UPGRADE_SCROLL_TIERS: readonly UpgradeScrollTier[] = PROTECT_STONE_TIERS

/** 首领强化保护石 / 100% 强化卷掉落设置（档位范围 + 掉落概率/数量） */
export interface ProtectStoneDropDef {
  /** 最低可掉落档位（缺省为 10，例如 31F 彩蛋首领可设为 13 保底掉落高阶道具） */
  readonly minTier?: ProtectStoneTier
  /** 当前首领最高可掉落的保护石/强化卷等级（如 10~15） */
  readonly maxTier: ProtectStoneTier
  /** 每次击杀掉落触发概率（0~1） */
  readonly chance: number
  /** 触发后最少掉落数量，默认 1 */
  readonly minCount?: number
  /** 触发后最多掉落数量，默认 1 */
  readonly maxCount?: number
  /** 触发主掉落外，额外独立判定掉落指定档位（如 +15 必成卷）的目标档位 */
  readonly bonusTier?: ProtectStoneTier
  /** 额外独立判定掉落 `bonusTier` 的触发概率（0~1） */
  readonly bonusChance?: number
  /** 当主掉落含 +14 强化卷时，覆盖 +14 卷在池内的精确占比（0~1，缺省按 2.5% 计算） */
  readonly tier14Share?: number
}

/** 常规怪物行为职能模板 */
export type MonsterAiRole =
  'melee' | 'ranged' | 'leaper' | 'poison_shroom' | 'heavy_slam' | 'runner'

/** 常规怪物受击韧性/霸体等级 */
export type MonsterPoiseTier = 'none' | 'attack' | 'heavy' | 'super'

/** 深渊精英词缀 ID */
export type MonsterAffixId = 'unstoppable' | 'swift' | 'thunder' | 'frenzy' | 'toxic' | 'shielded'

/** Boss 专属武器掉落配置 */
export interface BossWeaponDropDef {
  /** 掉落系列（在击杀者英雄的武器表中查找 `dropFamily` 相同的武器） */
  readonly family: string
  /** 掉落概率（0~1） */
  readonly chance: number
  /** 在深渊试炼塔中击杀时的掉落概率（缺省同 `chance`） */
  readonly endlessChance?: number
}

export interface MonsterProto {
  readonly id: string
  readonly name: string
  readonly w: number
  readonly h: number
  readonly hp: number
  readonly atk: number
  /** 防御力（参与统一 ATK - DEF 破防与满攻线计算，缺省为 0） */
  readonly def?: number
  /** 暴击率（0~1，攻击玩家时按 max(0, crit - player.critResist) 判定，缺省为 0） */
  readonly crit?: number
  /** 暴击伤害倍率（缺省取 CONFIG.COMBAT.MONSTER_CRIT_MULT） */
  readonly critMult?: number
  readonly speed: number
  readonly coinMin: number
  readonly coinMax: number
  readonly stoneChance: number
  readonly stoneCount?: number
  /** 首领专有：强化保护石最高掉落等级与概率配置 */
  readonly protectDrop?: ProtectStoneDropDef
  /** 首领专有：专属武器掉落 */
  readonly weaponDrop?: BossWeaponDropDef
  /** 是否会中距离喷吐蓝毒（蘑菇系首领） */
  readonly spitsBluePoison?: boolean
  /** 场上所有 Boss 阵亡后随之消散（Boss 召唤物，如克拉肯触手） */
  readonly despawnWithBoss?: boolean
  /** 存活期间按地图机关 `drainPerSec` 持续削减该机关耐久（如抓住船舷的触手） */
  readonly drainsGimmick?: string
  /** 首领专有：+1N 100% 强化卷掉落等级与概率配置 */
  readonly scrollDrop?: ProtectStoneDropDef
  readonly exp: number
  readonly isBoss: boolean
  /** 暴击抗性（0~1，例如 0.18 表示减少攻击者 18% 暴击率；实际暴击率 = max(0, 暴击率 - 暴抗)） */
  readonly critResist?: number
  /** 是否为守关/高阶精英怪（用于金边铭牌与战利品标识） */
  readonly isElite?: boolean
  /** 常规怪物 AI 职能（默认近战 melee） */
  readonly aiRole?: MonsterAiRole
  /** 常规怪物抗打断/抗击飞韧性等级 */
  readonly poise?: MonsterPoiseTier
  /** 深渊精英词缀列表 */
  readonly affixes?: readonly MonsterAffixId[]
  /** 所受伤害倍率（默认 1.0，坚盾词缀等可降低） */
  readonly dmgTakenMult?: number
  /** 专有骨骼 AI Boss 类型（未设置时走常规巡逻怪物逻辑） */
  readonly bossKind?: BossKind
  /** 骨骼整体缩放倍率，默认 1.0 */
  readonly bossScale?: number
  /** 出生时离地悬浮高度（像素，> 0 时初始为浮空状态） */
  readonly spawnHoverY?: number
  /** 大型 Boss 生成后的初始招式名 */
  readonly initialBossMove?: string
  /** Boss 进入二阶段时的觉醒飘字 */
  readonly phase2Text?: string
  /** Boss 进入二阶段的生命比例阈值（默认 0.50；剧情模式可略低，Boss 挑战模式提前狂暴） */
  readonly bossPhase2HpRatio?: number
  /** Boss 招式节奏/冷却倍率（默认 1.0；>1 更快，&lt;1 更温和） */
  readonly bossTempoScale?: number
  /** 常规 Boss 释放范围震地重击时的飘字 */
  readonly slamText?: string
  /** 常规怪物/常规 Boss 攻击特效配色（默认 `'regular'`，也可借用专有 Boss 配色） */
  readonly fxPalette?: BossFxPaletteId
  readonly slamCooldown?: number
  readonly slamRadius?: number
  /** PVP 受击代理（木桩 / 对手玩家替身）：不走怪物 AI、掉落与击杀结算，伤害改走 PVP 公式 */
  readonly pvpTarget?: boolean
  /** 悬崖击飞大乱斗受击代理：不走怪物 AI，伤害改走 Smash 击飞结算 */
  readonly smashTarget?: boolean
  readonly fallbackColor: Rgba
  readonly parts: readonly SpritePart[]
}
