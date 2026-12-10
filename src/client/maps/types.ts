/**
 * 冒险岛风 2D RPG - 地图与场景视觉类型定义
 * 坐标系：左上角为 (0, 0)，逻辑 Y 轴向下增大
 */

import type { BgmTrackKey } from '../audio_config'

export type Rgba = readonly [number, number, number, number]

export interface PlatformDef {
  readonly x: number
  readonly y: number
  readonly w: number
  readonly h: number
  readonly oneWay: boolean
  readonly vines?: boolean
  readonly icicles?: boolean
}

export interface SpawnZoneDef {
  readonly platformIdx: number
  readonly monsterId: string
  readonly count: number
  readonly respawn: number
  /** 无尽模式悬赏乱入刷怪区标识（付与额外赏金与高阶掉落） */
  readonly isBounty?: boolean
  /** 可选：覆写刷怪水平锚点比例（0~1，用于双王同图分侧站位） */
  readonly anchorRatio?: number
}

export type PortalVisualStyle = 'story' | 'boss' | 'endless'

export type PortalTint = 'crimson' | 'gold' | 'shrine' | 'endless' | 'cyan'

/**
 * 传送门特殊行为：
 * - `story_menu`：打开当前城镇所属区域的故事模式章节选择
 * - `endless_menu`：打开深渊试炼塔检查点选择
 * 缺省为直接传送到 `toMap`
 */
export type PortalAction =
  'story_menu' | 'endless_menu' | 'endless_next_floor_a' | 'endless_next_floor_b'

/** 地图类别（决定传送门外观、回城逻辑等，缺省按 `isSafeZone` 推断 town / field） */
export type MapKind = 'town' | 'field' | 'boss' | 'challenge' | 'endless' | 'pvp'

export interface PortalDef {
  readonly id: string
  readonly label: string
  readonly x: number
  readonly groundY: number
  readonly toMap: string
  readonly spawnX: number
  readonly spawnGroundY: number
  readonly style?: PortalVisualStyle
  /** 传送门特殊行为 */
  readonly action?: PortalAction
  /** 无尽深渊双岔路门索引（0 = 左门A，1 = 右门B） */
  readonly endlessBranchIdx?: 0 | 1
  /** 门头副行预告文本（奖励倾向/词缀提示） */
  readonly portalSubLabel?: string
  /** 传送门能量漩涡主题色 */
  readonly portalTint?: PortalTint
}

export interface NpcDef {
  readonly id: string
  readonly name: string
  readonly x: number
  readonly groundY: number
  readonly w: number
  readonly h: number
  readonly action:
    | 'open_upgrade'
    | 'open_enchant'
    | 'open_expedition'
    | 'open_hero_select'
    | 'open_smash_lobby'
    | 'open_guide'
    | 'open_pvp'
    | 'open_minigame'
  /** 仅单人模式显示并可交互 */
  readonly soloOnly?: boolean
}

/** 第一季（库汉区域）装饰物 */
export type Season1PropType =
  | 'tree'
  | 'house'
  | 'lamp'
  | 'sign'
  | 'bush'
  | 'flower'
  | 'shroom'
  | 'pillar'
  | 'torch'
  | 'frost_pillar'
  | 'ice_crystal'
  | 'wind_obelisk'
  | 'wolf_altar'
  | 'ruin_arch'
  | 'colhen_windmill'
  | 'colhen_forge'
  | 'magic_lab'
  | 'mercenary_banner'
  | 'colhen_arch'
  | 'campfire'
  | 'camp_log'

/** 第二季（莫洛班区域）装饰物 */
export type MorbanPropType =
  | 'dock_post'
  | 'crate'
  | 'barrel'
  | 'mast'
  | 'lighthouse'
  | 'anchor'
  | 'coral'
  | 'serpent_pillar'
  | 'shipwreck'
  | 'ballista_l'
  | 'ballista_r'
  | 'cannon_l'
  | 'cannon_r'
  | 'flesh_wall'

/** 全部装饰物类型（新区域在此追加联合成员） */
export type PropType = Season1PropType

export interface PropDef {
  readonly type: PropType
  readonly x: number
  readonly y: number
}

export interface MapTheme {
  readonly sky: readonly [Rgba, Rgba, Rgba, Rgba, Rgba, Rgba]
  readonly sunCore: Rgba
  readonly sunHalo1: Rgba
  readonly sunHalo2: Rgba
  readonly farHill: Rgba
  readonly farHillHi: Rgba
  readonly midHill: Rgba
  readonly midHillHi: Rgba
  readonly mist: Rgba
  readonly groundTop: Rgba
  readonly groundTopHi: Rgba
  readonly groundTopShadow: Rgba
  readonly groundBody: Rgba
  readonly groundDark: Rgba
  readonly groundLight: Rgba
  readonly platTop: Rgba
  readonly platHi: Rgba
  readonly platBody: Rgba
  readonly platDark: Rgba
  readonly cloud: Rgba
  readonly cloudShadow: Rgba
  readonly particle: Rgba
}

/** 场地机关类型（交互 / 判定逻辑见 world/arena.ts 的 GIMMICK_HANDLERS） */
export type GimmickKind = 'ballista' | 'hull' | 'cannon'

/** 场地机关定义（弩炮 / 需守护的船体耐久等） */
export interface GimmickDef {
  /** 机关 ID（同图唯一） */
  readonly id: string
  readonly kind: GimmickKind
  /** 交互中心 X（像素） */
  readonly x: number
  /** 所在地面 Y（像素） */
  readonly groundY: number
  /** 交互提示文案 */
  readonly label?: string
  /** 弩炮：射击朝向 */
  readonly facing?: 1 | -1
  /** 弩炮：装填冷却（秒） */
  readonly reloadSec?: number
  /** 弩炮：命中伤害倍率（相对玩家攻击力） */
  readonly dmgMult?: number
  /** 船体：耐久上限 */
  readonly maxHp?: number
  /** 船体：每根存活的 `drainsGimmick` 怪物每秒扣除的耐久 */
  readonly drainPerSec?: number
}

/** 被 Boss 吞入的囚禁子区域设置（蛇腹等） */
export interface CaptiveZoneDef {
  /** 区域内刷出待清理怪物的刷怪区下标（该刷怪区 count 应为 0，由机制按需刷出） */
  readonly spawnZoneIdx: number
  /** 每次吞入刷出的怪物数量 */
  readonly spawnCount: number
  /** 未在时限内清完则受伤并被吐出（秒） */
  readonly durationSec: number
  /** 超时受到的伤害（相对最大生命比例） */
  readonly failDmgRatio: number
}

/** 地图横向子区域（镜头锁定 / 玩家活动范围限制） */
export interface MapZoneDef {
  readonly id: string
  /** 左边界 X（像素） */
  readonly x: number
  /** 宽度（像素） */
  readonly w: number
  /** 落脚地面 Y（像素，传送进该区域时使用） */
  readonly groundY: number
  /** 玩家位于该区域时镜头不越出区域边界 */
  readonly cameraLock?: boolean
  /** 玩家位于该区域时不能走出区域边界 */
  readonly confine?: boolean
  /** 作为 Boss 吞噬囚禁区时的规则 */
  readonly captive?: CaptiveZoneDef
}

export interface MapData {
  readonly id: string
  readonly name: string
  readonly width: number
  readonly height: number
  readonly isSafeZone: boolean
  readonly defaultSpawn: { readonly x: number; readonly groundY: number }
  readonly theme: MapTheme
  /** 所属区域 ID（缺省为射手村区域；回城与布告栏按此区分城镇） */
  readonly regionId?: string
  /** 地图类别 */
  readonly kind?: MapKind
  /** 背景音乐槽位（缺省按 audio_config 的旧映射表兜底） */
  readonly bgm?: BgmTrackKey
  /** 联机队友列表中显示的地图短名（缺省用 name） */
  readonly shortLabel?: string
  readonly props: readonly PropDef[]
  readonly platforms: readonly PlatformDef[]
  readonly npcs: readonly NpcDef[]
  readonly spawns: readonly SpawnZoneDef[]
  readonly portals: readonly PortalDef[]
  /** 场地机关（弩炮、船体耐久等） */
  readonly gimmicks?: readonly GimmickDef[]
  /** 横向子区域（Boss 吞噬囚禁区等） */
  readonly zones?: readonly MapZoneDef[]
  /** 击败地图全部目标/Boss 后解锁开启的返回传送门（如纯 Boss 战场的回村传送门） */
  readonly victoryPortal?: PortalDef
  /** 无尽深渊清场后解锁的双岔路传送门（优先于单一 victoryPortal） */
  readonly victoryPortals?: readonly PortalDef[]
  /** 是否开启凛冬冰面地面视觉覆盖 */
  readonly iceFloorVisual?: boolean
}
