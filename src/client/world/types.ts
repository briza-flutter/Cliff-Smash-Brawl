/**
 * 冒险岛风 2D RPG - 世界运行时数据结构与上下文类型
 */

import type { SfxKey } from '../audio_config'
import type {
  ActionStateId,
  EasterEggBossId,
  HeroId,
  HitWindowDef,
  MonsterProto,
  ProtectStoneTier,
  SpritePart,
  UltBossControl
} from '../characters/index'
import type { MapData, PlatformDef } from '../maps'
import type { BindableActionId, KeybindingProfileSet, KeyCodeId } from '../ui/keybindings'
import type { MobileLayoutProfile } from '../ui/mobile_layout'
import type { SmashPanelAction, SmashState } from './smash/smash_types'

export type BossHazardProj = {
  kind?: string
  ownerUid?: number
  life: number
  [k: string]: unknown
}
export type BossSlashFx = unknown
export type BossTelegraph = unknown
export type BossTrailSample = unknown

export type StoryProgressState = { readonly clearedChapters: Record<string, boolean> }
export type ArenaRuntimeState = { readonly phase: string }
export type IntroState = { readonly active: boolean; readonly phase: string }

export type { EasterEggBossId }

/** 出征布告栏顶部玩法页签 */
export type ExpeditionTab = 'story' | 'boss' | 'tower'

/** 飘字类型 */
export type FloatingTextKind =
  'normal' | 'crit' | 'weak' | 'weakCrit' | 'playerHit' | 'info' | 'loot' | 'highLoot' | 'sp'

/** 无尽深渊局内赐福 ID（6 大动作流派 × 30 张卡） */
export type AbyssBlessingId =
  | 'dodge_counter'
  | 'shadow_slash'
  | 'mirage_step'
  | 'evasive_momentum'
  | 'phantom_poise'
  | 'heavy_mastery'
  | 'fury_overdrive'
  | 'aegis_riposte'
  | 'crushing_blow'
  | 'titan_charge'
  | 'seismic_launch'
  | 'swift_combo'
  | 'combo_frenzy'
  | 'trinity_resonance'
  | 'wind_feather'
  | 'tempo_surge'
  | 'gale_stride'
  | 'arcane_inscribe'
  | 'chain_detonate'
  | 'overload_fuse'
  | 'arcane_reflux'
  | 'crit_rampage'
  | 'execute_blade'
  | 'iron_bastion'
  | 'thorn_aegis'
  | 'vital_surge'
  | 'unwavering_oath'
  | 'bloodlust'
  | 'berserk_heart'
  | 'abyss_pact'
  | 'crimson_frenzy'
  // ── 流派升华（流派[4阶]且已持有卡全部满层后出现，每局限 1 次）
  | 'shadow_reserve'
  | 'pressure_quake'
  | 'bulwark_release'
  | 'blood_surge'
  | 'ult_sp_ascend'
  | 'dodge_ascend'
  | 'combo_ascend'
  | 'heavy_ascend'
  | 'bastion_ascend'
  | 'blood_ascend'
  // ── 深渊烙印（普通赐福池不足 3 张时补位，线性小幅成长）
  | 'brand_power'
  | 'brand_crit'
  | 'brand_mark_dmg'
  | 'brand_mark_decay'
  | 'brand_shadow'
  | 'brand_gale'
  | 'brand_pressure'
  | 'brand_bulwark'
  | 'brand_blood'
  // ── 深渊契约（31F+ 单人，强增益 + 此后每层永久附加环境异变）
  | 'contract_storm'
  | 'contract_tide'

/** 无尽深渊赐福动作流派 ID */
export type BlessingSchoolId = 'dodge' | 'heavy' | 'combo' | 'ult_sp' | 'bastion' | 'blood_pact'

/** 无尽深渊每层环境词缀 ID */
export type EndlessFloorMutatorId =
  | 'ion_storm'
  | 'ice_floor'
  | 'time_collapse'
  | 'shield_link'
  | 'low_gravity'
  | 'blood_mist'
  | 'ember_trail'
  | 'mana_tide'

/** 无尽深渊清场岔路分支预报项 */
export interface EndlessBranchOption {
  branchIdx: 0 | 1
  targetFloor: number
  roomKind: EndlessRoomKind
  mutators: EndlessFloorMutatorId[]
  rewardHint: string
  portalTint: 'crimson' | 'gold' | 'shrine' | 'endless' | 'cyan'
}

/** 无尽深渊流派羁绊 / 词缀场内特效实体 */
export interface EndlessFieldFx {
  kind:
    | 'lightning_clone'
    | 'aftershock'
    | 'cyclone'
    | 'frost_nova'
    | 'thorn_burst'
    | 'shield_arc'
    | 'petal_burst'
    | 'petal_chain'
    | 'shadow_echo'
    | 'pressure_burst'
    | 'guard_burst'
    | 'perfect_flash'
    | 'storm_bolt'
  x: number
  y: number
  w: number
  dir: 1 | -1
  timer: number
  duration: number
  tickAccum: number
  targetX?: number
  targetY?: number
  detonated?: boolean
  /** 奥能印记：落花引爆 / 飞花牵引的目标怪物 UID */
  targetUid?: number
  /** 奥能印记：引爆层数（petal_burst）或传导伤害倍率（petal_chain 共振） */
  power?: number
  /** 奥能印记：引爆来源（大招引爆 / 过载自爆 / 连锁传导 / 升华共振） */
  variant?: 'ult' | 'fuse' | 'chain' | 'reso'
  /** 奥能印记：触发该引爆的玩家招式序号（奥能回流每次大招限 1 次） */
  seq?: number
  /** 奥能崩解：本次引爆触发了首领打断（用于放大视觉） */
  big?: boolean
}

/** 无尽深渊追踪弹幕（追风翎羽 / 伊菲奥术飞弹） */
export interface EndlessHomingMissile {
  kind: 'wind_feather' | 'arcane_missile'
  x: number
  y: number
  vx: number
  vy: number
  mult: number
  life: number
}

/** 熔火余烬（燎原）地面火池：随时间扩大，同时灼烧玩家与敌人 */
export interface EndlessEmberZone {
  /** 房主分配的同步 ID（联机移除/对齐用） */
  id: number
  x: number
  groundY: number
  w: number
  timer: number
  warnSec: number
  duration: number
  /** 房主：灼烧敌人的结算累计（秒） */
  tickAccum: number
  /** 房主：本火池已触发过「击退入火」爆燃的怪物 UID */
  burstUids: Record<number, boolean>
}

/** 沸血迷雾血球：玩家拾取回血，敌人吞噬后回血并狂暴 */
export interface EndlessBloodOrb {
  /** 房主分配的同步 ID */
  id: number
  x: number
  y: number
  vy: number
  groundY: number
  life: number
}

/** 雷暴磁场（引雷）：已预警、待落下的雷点 */
export interface EndlessStormStrike {
  x: number
  groundY: number
  ttl: number
}

/** 无尽深渊「三选一赐福」弹窗运行态 */
export interface BlessingDraftState {
  open: boolean
  reason: 'clear' | 'checkpoint'
  options: AbyssBlessingId[]
  selectedIdx: number
  pendingDraws: number
  totalDraws: number
  completedDraws: number
  openElapsed: number
  openDelay: number
}

/** 无尽深渊房间类型 */
export type EndlessRoomKind = 'normal' | 'boss' | 'horde' | 'gold_rush' | 'elite_duel' | 'shrine'

/** 单轮无尽深渊运行态（进村或切出无尽时重置） */
export interface EndlessRunState {
  /** 本轮累计拾取赐福层数 */
  blessings: Partial<Record<AbyssBlessingId, number>>
  /** 本轮共选择过的赐福总次数 */
  totalBlessingPicks: number
  /** 本轮爬塔剩余免费复活次数（每次复活满血重置并重打本层） */
  revivesLeft: number
  /** 当前 Boss 层狂暴倒计时（秒，<= 0 且 enrageActive 时生效） */
  bossEnrageTimer: number
  /** 当前层 Boss 是否已触发限时狂暴 */
  bossEnraged: boolean
  /** 极限闪避/格挡攻击后触发的「极意闪反」强化剩余窗口（秒） */
  dodgeCounterTimer: number
  /** 极意闪反触发内置冷却剩余时间（秒） */
  dodgeCounterCdTimer: number
  /** 嗜血战意（攻击吸血）内置冷却剩余时间（秒） */
  bloodlustCdTimer: number
  /** 第 31 层玩家选择的彩蛋首领原型 ID */
  easterEggBossId: EasterEggBossId
  /** 当前层房间类型 */
  roomKind: EndlessRoomKind
  /** 特殊房倒计时（例如黄金狂欢房 22s 倒计时，秒） */
  roomTimer: number
  /** 无双怪潮房剩余待刷波次数 */
  hordeWavesLeft: number
  /** 本轮从安全区踏入深渊时的起始层数（用于防跳层捆绑白嫖里程碑） */
  startFloor: number
  /** 当前层累计战斗耗时（秒，用于速通跳层判定） */
  floorElapsedSec: number
  /** 清场后进入下一层传送门时前进的层数（默认 1，速通触发时为 2） */
  pendingFloorSkip: number
  /** 深渊奇遇房祭坛事件是否已完成 */
  shrineResolved: boolean
  /** 若进入祭坛层时仍有开局赐福队列未抽完，则延后至赐福全部结束后再弹出祭坛对话 */
  shrinePending: boolean
  /** 不屈铁壁：深渊护盾是否已就绪（可完全抵挡下一次受击） */
  abyssShieldReady: boolean
  /** 不屈铁壁：深渊护盾充能剩余时间（秒） */
  abyssShieldTimer: number
  /** 雷霆收割 / 重势破阵：触发的扩散环特效列表 */
  thunderBursts: Array<{
    x: number
    y: number
    radius: number
    elapsed: number
    duration: number
    kind?: 'thunder' | 'heavy'
  }>
  /** 单局确定性随机种子（1..999999，保障联机主机与客机同层房型、词缀完全一致） */
  runSeed: number
  /** 当前层激活的环境词缀列表（0~2 个） */
  activeMutators: EndlessFloorMutatorId[]
  /** 下一跳分岔路口候选分支列表（1~2 个，供门头预报与过门跳转） */
  branchOptions: EndlessBranchOption[]
  /** 上一层房型（防止怪潮连续出现） */
  lastRoomKind: EndlessRoomKind
  /** 最近一次进入黄金狂欢房的层数（用于至少间隔 3 层冷却） */
  recentGoldFloor: number
  /** 最近一次进入深渊奇遇房的层数（用于至少间隔 4 层冷却） */
  recentShrineFloor: number
  /** 选门或联机同步指定下一层的房型与词缀 */
  forcedNextRoomKind: EndlessRoomKind | ''
  hasForcedNextMutators: boolean
  forcedNextMutators: EndlessFloorMutatorId[]
  /** 环境词缀运行时状态 */
  ionStormTimer: number
  timeCollapseSec: number
  timeCollapseMaxSec: number
  timeCollapseExpired: boolean
  collapseDrainAccum: number
  manaTideTimer: number
  /** 熔火余烬：闪避穿火后「燎原附魔」剩余时长（秒，期间攻击点燃敌人） */
  emberEnchantTimer: number
  emberTickCd: number
  iceGlideTimer: number
  iceGlideVx: number
  /** 雷暴磁场：待落雷点与「引雷闪反」后下一击视作弱点 */
  stormStrikes: EndlessStormStrike[]
  stormWeakNext: boolean
  /** 凛冬冰面：玩家连续静止时长与冻伤结算累计（秒） */
  iceStillSec: number
  frostbiteAccum: number
  /** 失重裂隙：距下次重力脉冲（秒）与脉冲预警剩余（秒，>0 表示预警中）、失重冲击冷却 */
  gravPulseTimer: number
  gravPulseWarn: number
  gravSlamCd: number
  /** 奥能潮汐：潮汐带中心 X、移动方向与房主同步累计 */
  tideX: number
  tideDir: 1 | -1
  tideSyncAccum: number
  /** 环境异变挑战：对应词缀（'' 表示本层无挑战）、进度、目标与是否已结算 */
  envTaskMutator: EndlessFloorMutatorId | ''
  envTaskProgress: number
  envTaskTarget: number
  /** 房主：环境实体同步 ID 自增 */
  envEntitySeq: number
  /** 六大流派羁绊与新赐福运行时状态 */
  dodgeSpeedTimer: number
  dodgeCloneCd: number
  dodgeHeavyBoostTimer: number
  /** 疾影·残影：当前层数、完美闪防叠层内置冷却、最近消耗残影的招式序号、升华幻舞剩余时长 */
  shadowStacks: number
  shadowGainCd: number
  shadowConsumeSeq: number
  shadowDanceTimer: number
  shadowDanceSeq: number
  ghostStepTimer: number
  evasiveMomentumTimer: number
  aftershockCd: number
  /** 重钧·承压：压力值（0~100）、未受击时长、最近释放压力的招式序号 */
  pressure: number
  pressureIdle: number
  pressureSeq: number
  /** 坚毅·盾能：盾能值（0~100）与最近释放盾能的招式序号 */
  shieldEnergy: number
  shieldSeq: number
  /** 狂渊·血涌反扑：重伤后增伤窗口剩余时长（秒）；血祭升华最近回血的招式序号 */
  bloodSurgeTimer: number
  bloodAscendSeq: number
  /** 疾风·风势：风势值（0~100）、未积累时长、爆发剩余与已延长时长、上一招类型与序号、最近命中目标 */
  galeMeter: number
  galeIdle: number
  galeBurstTimer: number
  galeBurstExtend: number
  galeLastType: string
  galeLastSeq: number
  galeLastHitUid: number
  /** 上一个招式是否为闪避类（闪避后出招算作换招） */
  lastActionWasDodge: boolean
  windFeatherCd: number
  /** 奥能印记：玩家每进入一个新招式自增，用于「每个招式只叠 1 层」去重 */
  arcaneActionSeq: number
  /** 奥能回流：最近一次结算回能的大招招式序号 */
  arcaneRefluxSeq: number
  /** 奥能回流：过载自爆回能的内置冷却（秒） */
  arcaneRefluxFuseCd: number
  frostNovaCd: number
  thornAegisCd: number
  undyingRageUsed: boolean
  undyingRageTimer: number
  undyingDrainAccum: number
  crimsonFrenzyBoostActive: boolean
  /** 场内流派特效 / 追踪弹 / 余烬火池 / 沸血血球 */
  fieldFx: EndlessFieldFx[]
  homingMissiles: EndlessHomingMissile[]
  emberZones: EndlessEmberZone[]
  bloodOrbs: EndlessBloodOrb[]
}

/** 运行时输入设备类型（键鼠/键盘、移动端触屏、手柄） */
export type InputDeviceKind = 'kbm' | 'mobile' | 'controller'

/** 公共 Toast 提示条语义色调 */
export type ToastTone = 'info' | 'success' | 'warn' | 'error'

/** 公共 Toast 提示条状态 */
export interface ToastEntry {
  open: boolean
  text: string
  tone: ToastTone
  remaining: number
  duration: number
}

/** 公共确认弹窗按钮语义样式 */
export type DialogButtonTone = 'primary' | 'secondary' | 'danger' | 'gold'

/** 公共弹窗按钮定义（支持 1~2 个按钮，横向排版兼顾触屏点击与手柄左右切换） */
export interface DialogActionButton {
  readonly label: string
  /** 可选动态按钮文案（用于弹窗内倒计时刷新） */
  readonly getLabel?: (this: void) => string
  readonly tone: DialogButtonTone
  /** 是否禁用当前按钮（禁用时不可点击且键盘/手柄跳过选中） */
  readonly isDisabled?: (this: void) => boolean
  /** 点击或确认触发的回调；返回 true 表示执行后关闭弹窗，返回 false 表示保留弹窗 */
  readonly onConfirm: (this: void) => boolean | void
}

/** 公共确认/选择弹窗配置 */
export interface DialogConfig {
  readonly id: string
  readonly title: string
  readonly message: string
  /** 可选动态正文（用于弹窗开启期间实时更新倒计时） */
  readonly getMessage?: (this: void) => string
  readonly tone?: 'info' | 'warn' | 'danger'
  /** 是否允许按 ✕ / 返回键关闭（强制二选一弹窗如死亡界面设为 false） */
  readonly closable?: boolean
  readonly buttons: readonly DialogActionButton[]
  /** 初始高亮按钮索引（0 或 1） */
  readonly defaultIdx?: number
  /** 允许关闭时，点击 ✕ 或按返回键的回调 */
  readonly onCancel?: (this: void) => void
  /** 若大于 0，倒计时结束后自动关闭 */
  readonly autoCloseSec?: number
}

/** 公共弹窗运行时状态 */
export interface DialogState {
  open: boolean
  config: DialogConfig
  selectedIdx: number
  remaining: number
}

/** 角色冲刺/闪避残影采样点 */
export interface TrailSample {
  /** 残影采样时的脚底 X 坐标（像素） */
  footX: number
  /** 残影采样时的脚底 Y 坐标（像素） */
  footY: number
  /** 残影朝向（`1` 向右，`-1` 向左） */
  facing: 1 | -1
  /** 采样时所处的动作状态 */
  state: ActionStateId
  /** 采样时的动作已播放时间（秒） */
  actionTime: number
  /** 残影留存总时长（秒） */
  duration: number
}

/** 单帧玩家输入快照（对齐原神本体：普攻 / E 元素战技 / Q 元素爆发 / 闪避 / 跳跃） */
export interface InputSnapshot {
  /** 左移按住 */
  left: boolean
  /** 右移按住 */
  right: boolean
  /** 下蹲/下跳台按住 */
  down: boolean
  /** 跳跃边沿触发 */
  jumpPressed: boolean
  /** 普通攻击（键鼠:左键 / 全键盘:J）边沿触发 */
  attackPressed: boolean
  /** 元素战技 E（键鼠:E / 全键盘:K）边沿触发 */
  skillPressed: boolean
  /** 元素战技 E 长按状态（驱动琴风压剑蓄力吸人） */
  skillHeld: boolean
  /** 闪避（键鼠:右键/Shift / 全键盘:L）边沿触发 */
  dodgePressed: boolean
  /** 元素爆发 Q（键鼠:Q / 全键盘:U）边沿触发 */
  ultPressed: boolean
  /** 交互（F 键）边沿触发 */
  interactPressed: boolean
}

/** 操作方案模式：键鼠操作 或 经典全键盘右手键位 */
export type ControlMode = 'kbm' | 'keyboard'

/** 玩家运行时完整状态（物理、战斗连段、SP、RPG 属性与背包） */
export interface PlayerState {
  /** 当前英雄配置 ID */
  heroId: string
  /** 当前英雄显示名称 */
  heroName: string
  /** 碰撞盒左上角 X 坐标（像素） */
  x: number
  /** 碰撞盒左上角 Y 坐标（像素） */
  y: number
  /** 碰撞盒宽度（像素） */
  w: number
  /** 碰撞盒高度（像素） */
  h: number
  /** 水平速度（像素/秒） */
  vx: number
  /** 垂直速度（像素/秒，正值向下） */
  vy: number
  /** 角色面朝方向（`1` 向右，`-1` 向左） */
  facing: 1 | -1
  /** 是否站在地面或单向平台上 */
  grounded: boolean
  /** 当前是否站在单向可穿透平台上 */
  standingOneWay: boolean
  /** 剩余可用跳跃次数 */
  jumpsLeft: number
  /** 下跳单向平台穿透计时器（秒） */
  dropThroughTimer: number
  /** 无敌帧剩余时长（秒） */
  invulnTimer: number
  /** 受击闪烁计时器（秒） */
  hurtBlinkTimer: number
  /** 受击击退硬直计时器（秒） */
  knockbackTimer: number
  /** 格挡/冰封反震触发冷却计时器（秒，防止持续判定帧内重复触发） */
  guardBlockCd: number
  /** 格挡/盾防受击表现剩余时长（秒） */
  guardHitTimer: number
  /** 通用攻击冷却计时器（秒，当前技能体系下保留为 0） */
  attackCd: number

  /** 当前元素能量（0~100） */
  sp: number
  /** 最大元素能量上限 */
  maxSp: number
  /** 当前体力值（0~100，闪避消耗 35，防止无限闪避） */
  stamina: number
  /** 最大体力上限 */
  maxStamina: number
  /** 消耗体力后的延迟回复倒计时（秒） */
  staminaRegenDelay: number
  /** 闪避短冷却（秒） */
  dodgeCd: number
  /** 身上附着的断流印记剩余时间（秒） */
  riptideTimer: number
  /** 预留冷却字段 */
  suppressCdTimer: number

  /** 当前所处动作状态 ID */
  actionState: ActionStateId
  /** 当前动作已持续时间（秒） */
  actionTime: number
  /** 当前所处普攻连段上下文（0 无，1~3） */
  comboChainContext: 0 | 1 | 2 | 3
  /** 普攻结束后保留下一段连招窗口的剩余时长（秒） */
  postLightWindow: number
  /** 当前英雄专属运行时私有状态包 */
  heroRuntime: Record<string, unknown>
  /** 连段缓冲输入（`''` 无 / `'A'` 普攻 / `'E'` 战技 / `'D'` 闪避） */
  bufferedInput: '' | 'A' | 'E' | 'D'
  /** 连段预输入缓冲剩余有效期（秒，过期自动清空，防止误触延迟出招） */
  bufferTimer: number
  /** 当前动作已触发过的命中窗口索引掩码（防止同一段重复判定） */
  firedHitMask: Record<number, boolean>
  /** 大招释放初始面朝方向 */
  ultBaseFacing: 1 | -1
  /** 大招三段冲刺各自的方向（第 2、3 段可由方向键实时改向） */
  ultDirs: [1 | -1, 1 | -1, 1 | -1]
  /** 残影采样队列 */
  trailSamples: TrailSample[]
  /** 残影采样间隔累积计时器（秒） */
  trailAccum: number

  /** 当前等级 */
  level: number
  /**
   * 实战生效等级（技能解锁 / 里程碑加成判定用）。
   * 常规等于 `level`；PVP 均衡模式下为模板等级。由 `recalcPlayerStats` 统一维护，不参与存档。
   */
  combatLevel: number
  /** 当前经验值 */
  exp: number
  /** 升级所需总经验值 */
  nextExp: number
  /** 当前生命值 */
  hp: number
  /** 最大生命值 */
  maxHp: number
  /** 基础攻击力 */
  atk: number
  /** 防御力 */
  def: number
  /** 暴击率（允许超过 1.0 以抵消高暴抗目标） */
  crit: number
  /** 暴击抗性（0~1，抵消怪物/PVP 对手的暴击率） */
  critResist: number
  /** 暴击伤害系数（例如 1.65 表示暴击时造成 165% 伤害） */
  critMult: number
  /** 额外攻击上限解禁值（叠加至 CONFIG.COMBAT.ATK_SURPLUS_CAP，预留后期解禁养成） */
  atkCapBonus: number
  /** 出招攻速倍率（+0 默认 0.78，+13 为 1.00 基准，+15 为 1.05） */
  atkSpeed: number
  /** 基础移动速度（像素/秒） */
  moveSpeed: number
  /** 默认近战横扫参考宽度（像素） */
  attackW: number
  /** 默认最大同时命中目标数 */
  maxTargets: number

  /** 当前持有金币数量 */
  coins: number
  /** 当前持有强化石数量 */
  stones: number
  /** 按保护石最高保护等级分档统计的持有数量（+10~+15） */
  protectStones: Record<ProtectStoneTier, number>
  /** +1N 100% 强化卷持有数量（+10~+15，仅可在强化至对应等级时使用） */
  upgradeScrolls: Record<ProtectStoneTier, number>
  /** 当前已装备武器 ID */
  equippedWeaponId: string
  /** 当前已装备武器实例 UID（支持同名多把武器独立强化与附魔） */
  equippedWeaponUid: number
  /** 当前角色已拥有武器的强化等级映射（兼容字段，同步最高或当前装备武器等级） */
  weaponLvs: Record<string, number>
  /** 当前装备武器强化等级 */
  weaponLv: number
  /** 当前装备武器前缀 / 后缀附魔 ID（0 = 无） */
  weaponPrefixId: number
  weaponSuffixId: number
  /** 防具强化等级 */
  armorLv: number
  /** 防具前缀 / 后缀附魔 ID（0 = 无） */
  armorPrefixId: number
  armorSuffixId: number
}

/** 英雄武器库中的独立武器实例（支持多刷同名武器，各自独立强化与附魔） */
export interface WeaponInstance {
  /** 英雄档案内的唯一实例 ID（0 为不可分解的初始武器） */
  uid: number
  /** 对应武器原型 ID */
  protoId: string
  /** 强化等级 0~15 */
  lv: number
  /** 前缀附魔 ID（0 = 无） */
  prefixId: number
  /** 后缀附魔 ID（0 = 无） */
  suffixId: number
  /** 是否锁定（锁定武器不可分解） */
  locked: boolean
}

/** 按 `heroId` 维度独立隔离的英雄成长、资源与多武器档案（金币与附魔卷轴改为全角色共享） */
export interface HeroSaveProfile {
  /** 档案所属英雄 ID */
  readonly heroId: HeroId
  level: number
  exp: number
  nextExp: number
  /** 兼容保留字段（实际金币已升级为全账号共享 world.sharedCoins） */
  coins: number
  stones: number
  armorLv: number
  armorPrefixId: number
  armorSuffixId: number
  /** 当前装备武器 ID */
  equippedWeaponId: string
  /** 当前装备武器实例 UID */
  equippedWeaponUid: number
  /** 武器实例库（每把武器独立强化 + 独立前后缀附魔，最多 MAX_WEAPONS_PER_HERO 把） */
  weapons: WeaponInstance[]
  /** 兼容旧映射（自动由 weapons 同步） */
  weaponLvs: Record<string, number>
  protectStones: Record<ProtectStoneTier, number>
  upgradeScrolls: Record<ProtectStoneTier, number>
  /** 本英雄已达成（可手动领取）的深渊里程碑层数（按角色独立） */
  reachedEndlessMilestones: Record<number, boolean>
  /** 本英雄已领取的深渊里程碑层数（按角色独立） */
  claimedEndlessMilestones: Record<number, boolean>
  /** 本英雄已达成（可手动领取）的高难 Boss 挑战首通（按角色独立） */
  reachedChallenges: Record<string, boolean>
  /** 本英雄已领取的高难 Boss 挑战首通奖励（按角色独立） */
  claimedChallenges: Record<string, boolean>
  /** 当前佩戴的专属头顶称号编号（0 = 未佩戴） */
  equippedTitleCode: number
  /** 本英雄独立的 PC 自定义快捷键（键鼠 / 全键盘两套） */
  keybindings: KeybindingProfileSet
  /** 本英雄独立的移动端触控布局（customized=false 表示使用默认原神风布局） */
  mobileLayout: MobileLayoutProfile
}

/** 常规怪物行为与攻击状态 */
export type MonsterAtkState = 'patrol' | 'windup' | 'strike' | 'recover'

/** 怪物运行时实体状态 */
export interface MonsterEntity {
  /** 运行时唯一实体 ID */
  uid: number
  /** 所属刷怪区索引 */
  zoneIdx: number
  /** 怪物原型配置 */
  proto: MonsterProto
  /** 绑定的巡逻平台定义 */
  plat: PlatformDef
  /** 碰撞盒左上角 X 坐标（像素） */
  x: number
  /** 碰撞盒左上角 Y 坐标（像素） */
  y: number
  /** 碰撞盒宽度（像素） */
  w: number
  /** 碰撞盒高度（像素） */
  h: number
  /** 水平速度（像素/秒） */
  vx: number
  /** 垂直速度（像素/秒，正值向下） */
  vy: number
  /** 受击击退瞬时水平滑移速度（像素/秒，随时间阻尼衰减） */
  knockVx: number
  /** 是否站在平台地面上 */
  grounded: boolean
  /** 当前巡逻/受击移动朝向（`1` 向右，`-1` 向左） */
  dir: 1 | -1
  /** 当前生命值 */
  hp: number
  /** 最大生命值 */
  maxHp: number
  /** 受击硬直剩余时间（秒，大于 0 时暂停巡逻并保持物理惯性） */
  hitstunTimer: number
  /** 受击视觉高亮剩余时间（秒，独立于物理硬直，极短衰减避免常驻泛白） */
  hurtFlashTimer: number
  /** 常规怪物攻击状态机阶段 */
  atkState: MonsterAtkState
  /** 常规怪物当前攻击阶段剩余计时器（秒） */
  atkTimer: number
  /** 常规怪物攻击冷却时间（秒） */
  atkCooldown: number
  /** 常规怪物当前出招挥击是否已结算过伤害 */
  atkHitDone: boolean
  /** 被重击砸地波及或挑空时的闪烁/受击标记计时器（秒） */
  slamTimer: number
  /** Boss 战斗阶段（1 为常规态，2 为半血狂暴态） */
  bossPhase: 1 | 2
  /** Boss 当前正在执行的招式状态机 ID */
  bossMove: string
  /** Boss 当前招式已播放时间（秒） */
  bossTime: number
  /** Boss 招式轮换索引 */
  bossAiQueueIdx: number
  /** Boss 跃扑或俯冲目标 X 坐标（像素） */
  bossTargetX: number
  /** Boss 追击锁定的目标平台地面 Y 坐标（像素，风魔龙可追击各层高台） */
  bossTargetY: number
  /** Boss 跃扑起跳点 X 坐标（像素） */
  bossStartX: number
  /** 风魔龙颈背紫色弱点晶核当前是否处于暴露易伤窗口 */
  bossWeakSpotExposed: boolean
  /** 当前招式各阶段触发掩码，防止同段多次触发预警或判定 */
  bossFiredMask: Record<string, boolean>
  /** 持续吐息/风阵等按频率结算伤害的最近一次命中时间戳（秒） */
  bossLastTickTime: number
  /** 冲刺/俯冲高速残影队列 */
  bossTrails: BossTrailSample[]
  /** 残影采样累积计时器（秒） */
  bossTrailAccum: number
  /** 专有 Boss 被英雄大招打断后的受控剩余时长（秒，大于 0 时暂停招式状态机） */
  bossCcTimer: number
  /** 专有 Boss 当前受控程度（决定是否受击退/重力击飞） */
  bossCcMode: UltBossControl
  /** 本帧是否有待处理的大招打断（由 Boss AI 更新时重置招式并清理预警） */
  bossInterruptPending: boolean
  /** 压制大招定身压制剩余时间（秒，大于 0 时 Boss 定身无法行动） */
  bossSuppressTimer: number
  /** 压制破防易伤剩余时间（秒，大于 0 时受击伤害提高） */
  bossSuppressVulnTimer: number
  /** 压制抗性免疫剩余时间（秒，大于 0 时不再被重复定身压制） */
  bossSuppressImmuneTimer: number
  /** Boss 专属跨招式持久计数（用于黄金水灵分阶段爆金、开场台词触发等） */
  bossMetaCount: number
  /** 非主机本地预测扣血的有效截止时间（世界时间，秒）；期间同步血量只取更低值 */
  mpPredHpUntil: number
  /** 非主机 60fps 平滑收敛剩余水平误差（像素） */
  mpCorrX?: number
  /** 非主机 60fps 平滑收敛剩余垂直误差（像素） */
  mpCorrY?: number
  /** 非主机本地受击物理预测截止时间（世界时间，秒）；期间不被在途旧快照覆盖击飞/击退 */
  mpLocalPhysUntil?: number
  /** 非主机最近一次发送本地命中（hit）的世界时间戳（秒，用于收到 dm 时实测 RTT） */
  mpHitSentAt?: number
  /** 非主机本地挑飞抛物线超前房主快照的实测相位差（秒） */
  mpJuggleLeadSec?: number
  /** 非主机本地浮空落地后的防二次弹跳宽限截止时间（世界时间，秒） */
  mpLandedGraceUntil?: number
  /** 非主机收到即时前摇广播（me）后的防回退截止时间（世界时间，秒） */
  mpWindupUntil?: number
  /** 词缀/职能技能冷却计时器（秒，如雷暴落雷、远程齐射等） */
  affixTimer: number
  /** 狂怒词缀是否已触发半血爆发 */
  frenzyTriggered: boolean
  /** 碎甲重锤：破甲剩余时长（秒）与叠加等级 */
  armorBreakTimer?: number
  /** 悬崖击飞大乱斗 AI 槽位索引（1..3） */
  smashSlot?: number
  armorBreakLv?: number
  /** 奥能印记：当前层数、未被命中累计时长（秒）与最近叠层的招式序号 */
  arcaneMarks?: number
  arcaneMarkIdle?: number
  arcaneMarkSeq?: number
  /** 奥能升华·共振：剩余时长（秒）与最近传导的招式序号 */
  arcaneResonanceTimer?: number
  arcaneResonanceSeq?: number
  /** 重钧升华·崩山：同一首领的打断冷却（秒） */
  heavyCollapseCd?: number
  /** 奥能崩解：奥能破绽剩余时长（秒，期间本地玩家攻击视作弱点）与同目标冷却 */
  arcaneExposeTimer?: number
  arcaneCollapseCd?: number
  /** 凛冬冰面：冻结值（0~100）与冻结剩余时长（秒） */
  frostMeter?: number
  frozenTimer?: number
  /** 熔火余烬：被本地玩家点燃的剩余时长与跳伤累计（秒） */
  igniteTimer?: number
  igniteAccum?: number
  /** 沸血迷雾：吞噬血球后的狂暴剩余时长（秒） */
  mistEnrageTimer?: number
  /** 凛冬反震：寒冰减速剩余时长（秒，-35% 移速与攻速） */
  frostSlowTimer?: number
  /** 雷影替身 / 雷暴磁场 / 共生破盾：麻痹眩晕剩余时长（秒） */
  shockStunTimer?: number
  /** PVP 远端对手代理实体所属玩家 PID（木桩为 undefined） */
  pvpOwnerPid?: number
}

/** 地面掉落物实体 */
export interface LootEntity {
  /** 掉落物类型（金币、普通强化石、分级强化保护石、+1N 强化卷、附魔卷轴或 Boss 武器） */
  kind: 'coin' | 'stone' | 'protect_stone' | 'upgrade_scroll' | 'weapon' | 'enchant_scroll'
  /** 显式标记该掉落资源归属的英雄 ID */
  readonly heroId?: HeroId
  /** Boss 掉落武器时对应的武器原型 ID */
  readonly weaponId?: string
  /** Boss 掉落附魔卷轴时对应的固定附魔 ID */
  readonly enchantId?: number
  /** 分级强化保护石 / +1N 100% 强化卷对应目标等级（+10~+15） */
  protectTier?: ProtectStoneTier
  /** 拾取/揭开后增加的数量 */
  amount: number
  /** 是否处于神秘迷雾遮盖状态（需靠近按 F 交互揭开，不会自动磁吸拾取） */
  veiled?: boolean
  /** 高价值标志（如 +13 及以上保护石、高阶 100% 强化卷；迷雾将渲染特殊赤金光柱与星芒标识） */
  highValue?: boolean
  /** 左上角 X 坐标（像素） */
  x: number
  /** 左上角 Y 坐标（像素） */
  y: number
  /** 宽度（像素） */
  w: number
  /** 高度（像素） */
  h: number
  /** 水平速度（像素/秒） */
  vx: number
  /** 垂直速度（像素/秒） */
  vy: number
  /** 是否已落地 */
  grounded: boolean
  /** 剩余存活时长（秒） */
  life: number
}

/** 蘑菇/蓝毒怪死亡后的临终膨胀蓄爆动画，播完后才炸出蓝毒池 */
export interface PoisonDeathAnim {
  x: number
  y: number
  w: number
  h: number
  dir: 1 | -1
  parts: readonly SpritePart[]
  elapsed: number
  duration: number
  poolW: number
  groundY: number
  atk: number
  ownerUid: number
}

/** 揭开 Boss 迷雾战利品时的短暂爆发光环特效 */
export interface LootRevealBurst {
  x: number
  y: number
  kind: 'protect_stone' | 'upgrade_scroll' | 'weapon' | 'enchant_scroll'
  tier: ProtectStoneTier
  highValue: boolean
  elapsed: number
  duration: number
  readonly label?: string
  readonly weaponIconId?: number
}

/** 左侧拾取记录条目（高亮显示高价值战利品） */
export interface PickupLogEntry {
  readonly id: number
  readonly kind: 'coin' | 'stone' | 'protect_stone' | 'upgrade_scroll' | 'weapon' | 'enchant_scroll'
  readonly label: string
  amount: number
  readonly highValue: boolean
  readonly isDuplicateWeapon?: boolean
  remaining: number
  readonly maxAge: number
}

/** 剑气/冲击波投射物实体 */
export interface WaveEntity {
  /** 左上角 X 坐标（像素） */
  x: number
  /** 左上角 Y 坐标（像素） */
  y: number
  /** 宽度（像素） */
  w: number
  /** 高度（像素） */
  h: number
  /** 水平飞行速度（像素/秒） */
  vx: number
  /** 飞行朝向（`1` 向右，`-1` 向左） */
  facing: 1 | -1
  /** 伤害倍率 */
  mult: number
  /** 剩余存活时长（秒） */
  life: number
  /** 剩余可穿透命中次数 */
  hitsLeft: number
  /** 已命中过的怪物 UID 集合（避免单发重复伤害同一目标） */
  hitUids: Record<number, boolean>
  /** 是否为远程队友仅作视觉表现的剑气波（不重复触发本地伤害与受击包） */
  remoteVisualOnly?: boolean
  /** 远程发射者 PID（PVP 敌对投射物由受击方本地判定） */
  ownerPid?: number
  /** PVP 远程剑气波是否已命中本地玩家 */
  pvpLocalHit?: boolean
  /** 竞技场对练 AI 发射的剑气波 */
  pvpAiOwned?: boolean
  /** 竞技场 AI 剑气波是否已命中玩家 */
  pvpAiHit?: boolean
  /** 悬崖大乱斗施法者槽位（1..3） */
  smashOwnerSlot?: number
  /** 悬崖大乱斗已命中槽位集合 */
  smashHitSlots?: Record<number, boolean>
}

/** 伊菲后跳留在原地的延迟引爆奥术魔法球 */
export interface ArcaneOrbEntity {
  /** 原地锚点脚底中心 X 坐标（像素） */
  x: number
  /** 原地锚点地面 Y 坐标（像素） */
  y: number
  /** 已经过时间（秒） */
  timer: number
  /** 生命周期总时长（秒） */
  duration: number
  /** 是否已完成引爆判定 */
  detonated: boolean
  /** 伤害倍率 */
  mult: number
  /** 命中至少一个目标获取的基础 SP */
  sp: number
  /** 爆裂判定宽度（像素） */
  rangeW: number
  /** 爆裂判定高度（像素） */
  rangeH: number
  /** 对小怪施加的水平击退速度 */
  knockX: number
  /** 对小怪施加的竖直击飞速度（负值向上） */
  launchY: number
  /** 命中硬直时长（秒） */
  hitstun: number
  /** 是否为远程队友仅作视觉表现的奥术球（不重复触发本地伤害与 SP） */
  remoteVisualOnly?: boolean
  /** 远程发射者 PID（PVP 敌对奥术球由受击方本地判定） */
  ownerPid?: number
  /** 竞技场对练 AI 留下的奥术球 */
  pvpAiOwned?: boolean
  /** 悬崖大乱斗施法者槽位（1..3） */
  smashOwnerSlot?: number
}

export type HeroProjectileKind = 'hydro_arrow' | 'riptide_arrow' | 'burst_arrow' | 'dawn_phoenix'

export interface HeroProjectileEntity {
  kind: HeroProjectileKind
  x: number
  y: number
  vx: number
  vy: number
  gravity: number
  w: number
  h: number
  facing: 1 | -1
  age: number
  maxAge: number
  mult: number
  spGain: number
  knockX: number
  launchY: number
  hitstun: number
  applyRiptide?: boolean
  triggerRiptide?: boolean
  multiHitInterval?: number
  hitTick: number
  hitUids: Record<number, boolean>
  remoteVisualOnly?: boolean
  ownerPid?: number
  smashOwnerSlot?: number
}

export type HeroFieldKind = 'dandelion_field' | 'riptide_burst'

export interface HeroFieldEntity {
  kind: HeroFieldKind
  x: number
  y: number
  radius: number
  age: number
  maxAge: number
  ownerSlot: number
  ownerPid?: number
  remoteVisualOnly?: boolean
  healAccum: number
}

export type EvieSpellKind = string
export interface EvieSpellEntity {
  kind: string
  x: number
  y: number
  w: number
  h: number
  facing: 1 | -1
  timer: number
  duration: number
  atkSpeed: number
  seekTargetRelY: number
  smashOwnerSlot?: number
  ownerPid?: number
}

/** 世界空间刀光/爆裂残留特效 */
export interface SlashEffect {
  /** 左上角 X 坐标（像素） */
  x: number
  /** 左上角 Y 坐标（像素） */
  y: number
  /** 特效宽度（像素） */
  w: number
  /** 特效高度（像素） */
  h: number
  /** 特效朝向（`1` 向右，`-1` 向左） */
  facing: 1 | -1
  /** 剩余显示时长（秒） */
  life: number
}

/** 世界空间飘字（伤害、暴击、SP、拾取提示等） */
export interface FloatingText {
  /** 中心 X 坐标（像素） */
  x: number
  /** 起始 Y 坐标（像素） */
  y: number
  /** 向上飘动速度（像素/秒） */
  vy: number
  /** 显示文本内容 */
  text: string
  /** 飘字配色与样式类型 */
  kind: FloatingTextKind
  /** 剩余显示时长（秒） */
  life: number
  /** 初始总显示时长（秒，用于暴击数字弹跳缩放采样） */
  maxLife: number
}

/** 调试可视化判定矩形框 */
export interface DebugHitboxRect {
  /** 左上角世界坐标 X（像素） */
  x: number
  /** 左上角世界坐标 Y（像素） */
  y: number
  /** 宽度（像素） */
  w: number
  /** 高度（像素） */
  h: number
  /** 阶段标识（就绪范围 / 前摇预警 / 生效判定） */
  phase: 'ready' | 'windup' | 'active'
}

/** 铁匠铺强化进度条读条状态 */
export interface UpgradeCastState {
  active: boolean
  target: 'weapon' | 'armor'
  elapsed: number
  duration: number
  useProtect: boolean
  useScroll: boolean
}

/** 铁匠铺熔炉强化结果动画类型 */
export type UpgradeResultKind = 'none' | 'success' | 'fail' | 'shatter' | 'protected'

/** 铁匠铺熔炉强化结算表现动画状态 */
export interface UpgradeResultState {
  kind: UpgradeResultKind
  target: 'weapon' | 'armor'
  fromLv: number
  toLv: number
  elapsed: number
  duration: number
  label: string
}

export interface MpTransport {
  sendSignal: (this: void, fromPid: number, targetPid: number, kind: string, data: string) => void
}

export interface AudioTransport {
  playSfx: (this: void, key: SfxKey, worldTime: number, muted: boolean) => void
  syncBgm: (this: void, bgmIndex: number, muted: boolean) => void
  setMuted: (this: void, muted: boolean) => void
}

/** 联机房间玩家名单成员 */
export interface MpRosterMember {
  pid: number
  name: string
  heroId: string
  level: number
  mapId: string
  hp: number
  maxHp: number
  dead: boolean
}

/** 远程队友运行时插值渲染状态 */
export interface RemotePlayerState {
  pid: number
  name: string
  heroId: string
  mapId: string
  /** 当前所在副本实例 ID（安全区为 0，每次从安全区新开局生成唯一 ID） */
  instanceId: number
  /** 当前所在无尽深渊层数（非深渊默认为 1） */
  endlessFloor: number
  /** 是否正在选祝福/祭坛等高优交互中 */
  busy: boolean
  x: number
  y: number
  targetX: number
  targetY: number
  vx: number
  vy: number
  w: number
  h: number
  facing: 1 | -1
  grounded: boolean
  actionState: ActionStateId
  actionTime: number
  level: number
  hp: number
  maxHp: number
  dead: boolean
  hurtBlinkTimer: number
  lastSeenAt: number
  /** 武器强化等级（驱动高强武器光效） */
  weaponLv: number
  /** 当前装备武器原型 ID（驱动独立武器建模渲染） */
  equippedWeaponId: string
  /** 当前佩戴的专属称号编号（0 = 未佩戴） */
  equippedTitleCode: number
  /** PVP 同步状态徽章：0=无 / 1=受身无敌 / 2=破盾 / 3=连闪疲惫 / 4=霸体 */
  pvpStatusTag?: 0 | 1 | 2 | 3 | 4
  /** 联机 PVP 远端是否处于浮空受击减重力态 */
  pvpJuggle?: boolean
  /** 联机 PVP 远端当前浮空连段追击计数（用于递减托举初速度） */
  pvpJuggleHits?: number
  /** 联机 PVP 本地乐观命中预测触发时间戳（秒） */
  pvpPredAt?: number
  /** 联机 PVP 本地乐观命中预测租约截止时间（秒，回执前屏蔽在途旧快照） */
  pvpPredUntil?: number
  /** 联机 PVP 攻击方本地受击时间轴相对远端状态包的超前相位（秒） */
  pvpComboLeadSec?: number
  /** 联机 PVP 最近一次受击回执确认时间戳（秒） */
  pvpAckAt?: number
  /** 已处理的最新远端玩家状态包递增序号（丢弃乱序/重复旧包） */
  lastPSeq: number
  /** 受击回执确认后的最低可接受 `p` 包序号（确定性屏蔽受击前发出的在途旧包） */
  minAcceptPSeq: number
  /** 发送方时钟偏移估计 `remoteWorldTime - localWorldTime`（秒，PLL 抗抖动平滑） */
  clockOffset: number
  /** 是否已完成首次发送方时钟锁定 */
  clockSynced: boolean
  /** 单调递增的远端回放发送方时间游标（秒，杜绝网络抖动导致的加速/倒退微卡顿） */
  renderTime: number
  /** 逻辑仿真/插值基准坐标 X（不含视觉平滑残差） */
  simX: number
  /** 逻辑仿真/插值基准坐标 Y（不含视觉平滑残差） */
  simY: number
  /** 视觉连续性指数衰减残差 X（像素，吸收切换与抖动零跳变） */
  visErrX: number
  /** 视觉连续性指数衰减残差 Y（像素，吸收切换与抖动零跳变） */
  visErrY: number
  /** 是否处于确定性受击击退/挑飞物理接管模式 */
  pvpKbActive: boolean
  /** 当前本地预测对应的命中递增序号（用于过滤快速多段连击中过期的旧回执） */
  pvpHitSeq: number
  /** 远端剩余受击硬直计时（秒，精确对齐本地 `knockbackTimer` 与挑飞落地立停规则） */
  pvpHitstunTimer: number
  /** 插值缓冲：发送方世界时间戳（秒） */
  snapT: number[]
  /** 插值缓冲：对应的 X 坐标 */
  snapX: number[]
  /** 插值缓冲：对应的 Y 坐标 */
  snapY: number[]
  /** 插值缓冲：对应的水平速度 */
  snapVx: number[]
  /** 插值缓冲：对应的垂直速度 */
  snapVy: number[]
  /** 插值缓冲：对应的着地状态 */
  snapGrounded: boolean[]
}

/** 待合包发送的联机条目 */
export interface MpOutItem {
  /** 原始发送者 pid（中继转发时保留） */
  origin: number
  /** 0 = 广播，>0 = 指定玩家 */
  target: number
  kind: string
  data: string
}

export type ExitVoteChoice = 'yes' | 'no'
export type PartyGatherChoice = 'ready' | 'decline'

/** 联机全队同步进图/过门集结确认状态 */
export interface PartyGatherState {
  active: boolean
  gatherId: number
  initiatorPid: number
  initiatorName: string
  targetTag: string
  label: string
  instanceId: number
  isAdvance: boolean
  remainingSec: number
  responses: Record<number, PartyGatherChoice>
  dispatched: boolean
  awaitingConfirm: boolean
  nextSeq: number
}

/** 联机全队结算退出投票状态（类似英雄联盟投降投票） */
export interface ExitVoteState {
  active: boolean
  /** 本次投票唯一 ID（发起者 pid * 10000 + 序号，用于并发抢占与去重） */
  voteId: number
  /** 发起者 pid */
  initiatorPid: number
  /** 发起者显示名 */
  initiatorName: string
  /** 剩余倒计时（秒） */
  remainingSec: number
  /** 总倒计时（秒） */
  durationSec: number
  /** 参与投票的 pid -> 选择（未投则不在表内） */
  votes: Record<number, ExitVoteChoice>
  /** 本次投票是否已通过并等待宿主执行最终结算 */
  passedPendingExit: boolean
  /** 通过后等待全员存档落库的倒计时（秒） */
  pendingExitDelaySec: number
  /** 投票失败后的冷却剩余时间（秒） */
  cooldownSec: number
  /** 发起序号计数器 */
  nextSeq: number
}

/** 世界联机同步状态 */
export interface MultiplayerState {
  localPid: number
  hostPid: number
  isRoomHost: boolean
  roster: MpRosterMember[]
  remotes: RemotePlayerState[]
  rosterSyncedAt: number
  sendAccum: number
  heartbeatAccum: number
  monsterSyncAccum: number
  monsterSeq: number
  lastMonsterSeq: number
  pendingChunkSeq: number
  pendingChunkTotal: number
  pendingChunkParts: Record<number, string>
  wasMapHost: boolean
  lastRosterReqAt: number
  /** 本帧待合包发送的条目 */
  outbox: MpOutItem[]
  /** 距上次合包发送的累计时间（秒） */
  flushAccum: number
  /** 是否有高优先级战斗包等待立即冲刷 */
  urgentFlush: boolean
  /** 上次发出的本地玩家状态包（用于无变化时降频） */
  lastPlayerPacket: string
  lastPlayerPacketAt: number
  /** 本地发出的玩家状态包单调递增序号 */
  localPSeq: number
  /** 本地发出的 PVP/大乱斗命中请求单调递增序号 */
  nextHitSeq: number
  /** 联机结算退出投票状态 */
  exitVote: ExitVoteState
  /** 上次发送「提醒队友开消息通知」的时间戳（秒） */
  lastChatNudgeAt: number
  /** 当前所在副本实例 ID（安全区为 0） */
  instanceId: number
  /** 副本实例 ID 自增序号 */
  nextInstanceSeq: number
  /** 全队同步进图/过门集结状态 */
  partyGather: PartyGatherState
  /** 非主机进图等待房主首份怪物快照（期间不刷本地假怪） */
  awaitingInitialMonsters: boolean
  /** 等待房主首份怪物快照的兜底超时计时（秒） */
  awaitingMonstersTimer: number
}

/** PVP 属性模式：`balanced` 统一模板 / `real` 真实养成属性 */
export type PvpStatMode = 'balanced' | 'real'

/** PVP 对战类型：`team` 组队（红/蓝） / `ffa` 混战 */
export type PvpMatchType = 'team' | 'ffa'

/** 玩家在候补区 / 对局中的位置槽位 */
export type PvpTeamSlot = 'red' | 'blue' | 'ffa' | 'spec'

/** PVP 会话阶段 */
export type PvpPhase =
  'none' | 'training' | 'lobby' | 'countdown' | 'fighting' | 'round_end' | 'match_end'

/** 木桩 / 对练 AI 行为：站桩 / 实战受击 / 持盾 / AI·入门 / AI·精通追踪 */
export type PvpDummyBehavior = 'stand' | 'react' | 'guard' | 'ai_entry' | 'ai_master'

/** 竞技场 AI 难度 */
export type PvpAiDifficulty = 'entry' | 'master'

/** 训练场统计面板按钮动作 */
export type PvpPanelAction =
  | 'cycle_template'
  | 'cycle_behavior'
  | 'cycle_ai'
  | 'cycle_dummy'
  | 'toggle_mode'
  | 'switch_hero'
  | 'refill_sp'
  | 'reset_stats'
  | 'toggle_detail'

/** 候补区 / 结算面板操作动作 */
export type PvpLobbyAction =
  | 'join_red'
  | 'join_blue'
  | 'join_ffa'
  | 'join_spec'
  | 'toggle_ready'
  | 'toggle_stat_mode'
  | 'toggle_match_type'
  | 'switch_hero'
  | 'return_lobby'
  | 'leave_town'

/** 单个招式的 PVP 伤害统计 */
export interface PvpMoveStat {
  /** 招式键（动作状态 ID / `wave` / `arcane_orb` 等） */
  readonly key: string
  /** 展示名 */
  readonly label: string
  /** 判定窗口触发次数（含挥空） */
  casts: number
  /** 实际命中次数 */
  hits: number
  crits: number
  dmg: number
  maxHit: number
}

/** DPS 滑动窗口采样点 */
export interface PvpDmgSample {
  t: number
  dmg: number
}

/** PVP 输出统计（木桩训练与后续对局结算共用） */
export interface PvpStatsState {
  moves: PvpMoveStat[]
  totalDmg: number
  hitCount: number
  critCount: number
  /** 本轮统计首次 / 最近一次命中的世界时间（秒，-1 表示尚无命中） */
  firstHitAt: number
  lastHitAt: number
  /** 最近 5 秒伤害采样（用于近 5 秒 DPS 与 3 秒峰值） */
  recent: PvpDmgSample[]
  /** 历史最高 3 秒窗口 DPS */
  peakDps3: number
  /** 当前连段累计伤害 / 命中数 */
  comboDmg: number
  comboHits: number
  /** 历史最高单套连段伤害 / 命中数 */
  maxComboDmg: number
  maxComboHits: number
  /** 击倒次数与击倒用时（从该条命首次受击到击倒，秒；-1 表示尚无） */
  kills: number
  lastKillSec: number
  bestKillSec: number
  /** 被格挡的命中次数 */
  blockedHits: number
  /** 打在受身无敌上的落空次数 */
  protectedHits: number
  /** 触发对手连段保护（受身）次数 */
  protectTriggers: number
  /** 破盾次数 */
  guardBreaks: number
}

/** 木桩（PVP 受击代理）运行态 */
export interface PvpDummyState {
  /** 对应 `world.monsters` 内代理实体的 UID（0 表示未生成） */
  uid: number
  /** 防御模板取自哪个英雄 */
  heroId: HeroId
  behavior: PvpDummyBehavior
  def: number
  critResist: number
  maxHp: number
  /** 出生锚点 X（长时间未受击后归位） */
  homeX: number
  /** 当前连段内已承受伤害 / 已承受硬直总时长 / 命中段数 */
  comboDmg: number
  comboStun: number
  comboHitsTaken: number
  /** 当前浮空连段已被追击次数与浮空受击锁标记 */
  juggleHits: number
  juggleActive: boolean
  /** 脱离硬直后的连段保持计时（归零即连段结束） */
  comboGraceTimer: number
  /** 受身无敌剩余时间（秒） */
  protectTimer: number
  /** 主动紧急受身冷却时间（秒） */
  escapeCdTimer: number
  /** 击倒后等待满血重置 */
  downed: boolean
  /** 该条命首次受击的世界时间（-1 表示尚未受击） */
  lifeStartAt: number
  /** 距最近一次受击的时间（秒） */
  idleTimer: number
  guardStamina: number
  guardRegenDelay: number
  guardBrokenTimer: number
  /** 当前连续格挡保护窗是否由完美防御触发（期间免疫后续多段削盾与穿透伤） */
  guardPerfectLatch: boolean
  suppressDmgAccum: number
  suppressResetTimer: number
}

/** PVP 成员席位与本场战绩 */
export interface PvpMemberSlot {
  pid: number
  name: string
  heroId: HeroId
  slot: PvpTeamSlot
  ready: boolean
  alive: boolean
  dmgDealt: number
  dmgTaken: number
  kills: number
  deaths: number
  maxCombo: number
  blocks: number
  dodges: number
  hits: number
  crits: number
}

/** 本地玩家在 PVP 中的受击保护、格挡耐力、浮空与紧急受身运行态 */
export interface PvpVictimState {
  comboDmg: number
  comboStun: number
  comboHitsTaken: number
  juggleHits: number
  juggleActive: boolean
  comboGraceTimer: number
  protectTimer: number
  escapeCdTimer: number
  guardStamina: number
  guardRegenDelay: number
  guardBrokenTimer: number
  guardPerfectLatch: boolean
  dodgeChainCount: number
  dodgeChainResetTimer: number
  suppressAttackerPid: number
  suppressDmgAccum: number
  suppressResetTimer: number
}

/** PVP 联机候补区与对局裁判运行态 */
export interface PvpMatchState {
  matchType: PvpMatchType
  round: number
  maxRounds: number
  redWins: number
  blueWins: number
  timer: number
  bannerText: string
  bannerSubText: string
  winnerText: string
  shrinkInset: number
  shrinkTickAccum: number
  members: PvpMemberSlot[]
  proxyUids: Record<number, number>
  syncAccum: number
  returnLobbyTimer: number
  /** 本地发出的 PVP 受击裁决包自增序号 */
  dmgSeq: number
  /** 各远端玩家最近已处理的受击裁决序号窗口（用于直连单播与中继广播去重） */
  seenDmgSeqs: Record<number, number[]>
}

/** 竞技场对练 AI 运行态 */
export interface PvpAiState {
  active: boolean
  difficulty: PvpAiDifficulty
  heroId: HeroId
  readonly actor: PlayerState
  lastDummyBehavior: 'stand' | 'react' | 'guard'
  thinkTimer: number
  atkCdTimer: number
  guardHoldTimer: number
  chantHoldTimer: number
  chantTargetStage: 0 | 1 | 2 | 3
  strafeDir: -1 | 0 | 1
  strafeTimer: number
  jumpCdTimer: number
  dropPlatTimer: number
  pendingCombo: string[]
  aiWins: number
  playerKoTimer: number
  dodgeChainCount: number
  dodgeChainResetTimer: number
  evadeCdTimer: number
}

/** 竞技场对练 AI 钩子（由 world.ts 注入，避免 pvp.ts / combat.ts 反向引用） */
export interface PvpAiHooks {
  syncFromDummy(this: void, ctx: WorldContext): void
  stepAi(this: void, ctx: WorldContext, dt: number): void
  onProxyHit(
    this: void,
    ctx: WorldContext,
    mult: number,
    knockX: number,
    knockDir: 1 | -1,
    launchY: number,
    hitstunSec: number,
    sourceKind: string,
    srcKey: string,
    forceCrit: boolean
  ): 0 | 2
  checkAiWaveHit(this: void, ctx: WorldContext, w: WaveEntity): void
  checkAiOrbHit(this: void, ctx: WorldContext, orb: ArcaneOrbEntity): void
  checkAiSpellHit(
    this: void,
    ctx: WorldContext,
    spell: EvieSpellEntity,
    hitIdx: number,
    h: HitWindowDef
  ): void
}

/** PVP 联机钩子（由 world.ts 注入，避免 pvp.ts / combat.ts 反向引用 multiplayer / pvp_online） */
export interface PvpOnlineHooks {
  sendMeleeHit(
    this: void,
    ctx: WorldContext,
    targetPid: number,
    mult: number,
    knockX: number,
    knockDir: 1 | -1,
    launchY: number,
    hitstunSec: number,
    sourceKind: string,
    srcKey: string,
    forceCrit: boolean
  ): void
  predictProjectileHit?(
    this: void,
    ctx: WorldContext,
    targetPid: number,
    knockX: number,
    knockDir: 1 | -1,
    launchY: number,
    sourceKind: string,
    srcKey: string
  ): void
  checkRemoteWaveHit(this: void, ctx: WorldContext, w: WaveEntity): void
  checkRemoteOrbHit(this: void, ctx: WorldContext, orb: ArcaneOrbEntity): void
  checkRemoteSpellHit(
    this: void,
    ctx: WorldContext,
    spell: EvieSpellEntity,
    hitIdx: number,
    h: HitWindowDef
  ): void
  onMapLoaded?(this: void, ctx: WorldContext): void
}

/** PVP 子系统状态 */
export interface PvpState {
  phase: PvpPhase
  statMode: PvpStatMode
  /** 统计面板是否展开招式明细 */
  detailOpen: boolean
  /** 进入训练/对战前缓存的 SP（离图时还原，-1 表示未缓存） */
  savedSp: number
  readonly dummy: PvpDummyState
  readonly stats: PvpStatsState
  readonly victim: PvpVictimState
  readonly match: PvpMatchState
  readonly ai: PvpAiState
}

/** 2D RPG 世界主仿真状态与操作接口 */
/** Boss 挑战自选「作死契约」ID */
export type BossPactId = 'frenzy' | 'glass' | 'oneshot' | 'ironhide' | 'speedrun'

/** 联机队友单场 Boss 战报快照 */
export interface BossPeerStat {
  readonly pid: number
  readonly name: string
  readonly dmg: number
  readonly maxHit: number
  readonly dodges: number
  readonly hits: number
  readonly deaths: number
}

/** 当前 Boss 战绩统计与结算战报运行态 */
export interface BossFightState {
  active: boolean
  bossName: string
  elapsedSec: number
  localDamage: number
  localMaxHit: number
  localPerfectDodges: number
  localHitsTaken: number
  localDeaths: number
  lastDodgeCountTime: number
  peerStats: Record<number, BossPeerStat>
  reportPendingTimer: number
  clearedBossName: string
  reportShown: boolean
}

/** 村庄安全区相机模式（柔和跟随 / 区域切屏） */
export type TownCameraMode = 'smooth' | 'room'

export interface MapleWorld {
  /** PVP 子系统状态（木桩训练 / 对战） */
  readonly pvp: PvpState
  /** 悬崖击飞大乱斗与游艺大厅状态 */
  readonly smash: SmashState
  /** 联机多人同步状态（单机时 roster<=1, localPid=0） */
  readonly mp: MultiplayerState
  /** 玩家状态（只读引用，字段由世界步进更新） */
  readonly player: PlayerState
  /** 相机左上角世界 X 坐标（像素） */
  camX: number
  /** 相机左上角世界 Y 坐标（像素） */
  camY: number
  /** 未叠加震屏偏移的平滑相机基准 X 坐标（像素） */
  camBaseX: number
  /** 未叠加震屏偏移的平滑相机基准 Y 坐标（像素） */
  camBaseY: number
  /** 相机横向阻尼速度（px/s） */
  camVelX: number
  /** 相机纵向阻尼速度（px/s） */
  camVelY: number
  /** 村庄区域切屏模式当前锁定的左侧锚点（px） */
  camRoomAnchorX: number
  /** 上一固定物理步的相机 X 坐标（供帧间渲染插值使用） */
  prevCamX: number
  /** 上一固定物理步的相机 Y 坐标（供帧间渲染插值使用） */
  prevCamY: number
  /** 上一固定物理步的玩家 X 坐标（供帧间渲染插值使用） */
  prevPlayerX: number
  /** 上一固定物理步的玩家 Y 坐标（供帧间渲染插值使用） */
  prevPlayerY: number
  /** 当前适配后的逻辑视口宽度（像素，>= CONFIG.SCREEN.WIDTH） */
  viewW: number
  /** 当前适配后的逻辑视口高度（像素，>= CONFIG.SCREEN.HEIGHT） */
  viewH: number
  /** 当前所在地图数据 */
  currentMap: MapData
  /** 当前存活怪物列表 */
  monsters: MonsterEntity[]
  /** 当前地面掉落物列表 */
  loots: LootEntity[]
  /** 迷雾战利品揭晓爆发特效队列 */
  lootRevealBursts: LootRevealBurst[]
  /** 左侧近期拾取记录队列（高价值战利品以金色标识） */
  pickupLogs: PickupLogEntry[]
  /** 拾取记录自增 ID */
  nextPickupLogId: number
  /** 当前飞行中的剑气波列表 */
  waves: WaveEntity[]
  /** 英雄投射物列表（达达利亚水箭 / 迪卢克黎明不死鸟等） */
  heroProjectiles: HeroProjectileEntity[]
  /** 英雄领域与水爆特效列表（琴蒲公英之风 / 断流水爆） */
  heroFields: HeroFieldEntity[]
  /** 兼容保留空队列 */
  arcaneOrbs: ArcaneOrbEntity[]
  evieSpells: EvieSpellEntity[]
  /** 当前刀光特效列表 */
  slashEffects: SlashEffect[]
  /** Boss 地面红色预警区列表 */
  bossTelegraphs: BossTelegraph[]
  /** Boss 斩击/光柱/龙息/风阵特效列表 */
  bossSlashes: BossSlashFx[]
  /** Boss 霜刃/冰锥/风陨弹幕列表 */
  bossProjectiles: BossHazardProj[]
  /** 蘑菇/蓝毒怪临终膨胀蓄爆动画列表 */
  poisonDeathAnims: PoisonDeathAnim[]
  /** 当前飘字列表 */
  floatingTexts: FloatingText[]
  /** 世界累计运行时间（秒，用于动画脉动采样） */
  worldTime: number
  /** 命中顿帧剩余时长（秒，冻结玩家动作与怪物实体物理以强化砍肉手感） */
  hitstopTimer: number
  /** 相机微震剩余时长（秒） */
  shakeTimer: number
  /** 相机微震最大振幅（像素） */
  shakeAmp: number
  /** 铁匠/强化面板是否处于打开状态 */
  upgradePanelOpen: boolean
  /** 射手村布林「魔法附魔台」面板是否处于打开状态 */
  enchantPanelOpen: boolean
  /** 洛奇英雄传风格「出征布告栏」面板是否处于打开状态 */
  expeditionPanelOpen: boolean
  /** 左上角点击/按 V（手柄技3）弹出的「角色信息（含预留背包）」面板是否处于打开状态 */
  charPanelOpen: boolean
  /** 无尽深渊右上角胶囊 / 按 G（手柄技4）弹出的「深渊祝福 · 构筑与增益总览」面板开关 */
  blessingPanelOpen: boolean
  /** 射手村「英雄小屋 · 角色切换名录」弹窗是否处于打开状态 */
  heroPanelOpen: boolean
  /** 射手村「新手指导 · 操作键位与出招表」弹窗是否处于打开状态 */
  guidePanelOpen: boolean
  /** 左上角「⚙ 设置」打开的「游戏设置」弹窗是否处于打开状态 */
  settingsPanelOpen: boolean
  /** 移动端触控布局自由拖拽编辑模式是否处于开启状态 */
  mobileLayoutEditOpen: boolean
  /** 深渊祝福总览面板当前高亮检视的祝福索引（对应有序图鉴列表 0..N-1） */
  selectedBlessingInspectIdx: number
  /** 出征布告栏当前选中的玩法页签（剧情模式 / Boss 挑战 / 深渊爬塔） */
  expeditionTab: ExpeditionTab
  /** 出征布告栏当前页签内选中的条目索引 */
  selectedExpeditionIdx: number
  /** 铁匠铺强化弹窗当前选中的强化项（0 武器 / 1 防具） */
  selectedUpgradeIdx: 0 | 1
  /** 铁匠铺是否勾选使用强化保护石 */
  useProtectStone: boolean
  /** 铁匠铺是否勾选使用对应等级 +1N 100% 强化卷 */
  useUpgradeScroll: boolean
  /** 铁匠铺当前强化进度条状态 */
  upgradeCast: UpgradeCastState
  /** 铁匠铺熔炉强化成功/失败表现动画状态 */
  readonly upgradeResult: UpgradeResultState
  /** 按英雄维度独立隔离的资源与武器档案表 */
  heroProfiles: Record<HeroId, HeroSaveProfile>
  /** 角色切换名录当前选中的可用角色索引 */
  selectedHeroIdx: number
  /** 新手指导出招表当前查看的角色索引 */
  guideHeroIdx: number
  /** 当前激活的操作提示模式（`kbm` 键鼠 / `keyboard` 经典全键盘） */
  controlMode: ControlMode
  /** 当前运行的输入设备类型（`kbm` PC键鼠 / `mobile` 移动端触屏 / `controller` 手柄） */
  inputDevice: InputDeviceKind
  /** 是否在左下角留出原生聊天/消息通知区域（默认 false；false 时背景铺满遮盖左下角聊天区域） */
  showChatNotice: boolean
  /** 全局音乐/音效静音开关（默认 false） */
  audioMuted: boolean
  /** 是否在怪物头顶显示名称与血量文本（默认 true） */
  showMonsterHp: boolean
  /** 村庄安全区镜头模式（'smooth' 柔和跟随 / 'room' 区域切屏） */
  townCameraMode: TownCameraMode
  /** 是否开启防晕眩模式（减弱视差速度并关闭震屏） */
  reduceMotion: boolean
  /** 当前英雄激活的键鼠与全键盘两套自定义快捷键映射表 */
  keybindings: KeybindingProfileSet
  /** 当前英雄激活的移动端触控布局（customized=false 表示默认布局） */
  mobileLayout: MobileLayoutProfile
  /** 移动端触控布局变更版本号（切英雄或云端读档时自增，供 mobile_controls 增量同步） */
  mobileLayoutVersion: number
  /** 设置弹窗中当前正在等待改键的目标动作（空字符串表示未处于改键捕获中） */
  rebindingAction: BindableActionId | ''
  /** 进入改键捕获时的世界时间（用于防抖，避免点击按键框的左键同时触发绑定） */
  rebindStartedAt: number
  /** 面板/公共弹窗开启后的极短防连按冷却（秒，防止连按 F 打开瞬间直接误确认） */
  modalGuardTimer: number
  /** 存档功能是否已解锁启用（需奇匠 Lv.4 局内存档管理） */
  saveFeatureEnabled: boolean
  /** 当前地图击败 Boss 后是否已开启通往村落的胜利传送门 */
  /** 通关/清怪出口传送门是否已激活（清完怪物前始终锁定，禁止跳关） */
  victoryPortalActive: boolean
  /** 故事模式章节通关进度与无尽最高层数 */
  storyProgress: StoryProgressState
  /** 当前地图场地机关运行时状态（弩炮 / 船体 / 吞噬囚禁区；切图时重建） */
  arena: ArenaRuntimeState
  /** 当前 Boss 战绩统计与结算战报状态 */
  readonly bossFight: BossFightState
  /** Boss 挑战自选「作死契约」ID 列表 */
  activePacts: BossPactId[]
  /** 极速死斗契约倒计时（秒，<=0 触发契约狂暴） */
  pactTimerSec: number
  /** 极速死斗契约是否已超时狂暴 */
  pactEnraged: boolean
  /** 当前所在的无尽深渊层数（进入深渊默认第 1 层） */
  endlessFloor: number
  /** 当前无尽深渊局内构筑与 Boss 狂暴状态 */
  readonly endlessRun: EndlessRunState
  /** 深渊赐福三选一弹窗状态 */
  readonly blessingDraft: BlessingDraftState
  /** 玩家当前是否处于重伤待复活状态（等待死亡选择弹窗处理或观战中） */
  playerDead: boolean
  /** 阵亡后是否正在观战同地图存活队友 */
  spectating: boolean
  /** 当前观战锁定的队友 PID（0 表示自动匹配首位同地图存活队友） */
  spectateTargetPid: number
  /** 观战目标短暂切图/离场时的防抖缓冲计时（秒） */
  spectateLostTimer: number
  /** 开场引导（序章 / 选角 / 教学副本）运行态 */
  readonly intro: IntroState
  /** 公共 Toast 提示条运行态（`toast.open` 控制显隐） */
  readonly toast: ToastEntry
  /** 公共 Dialog 确认/选择弹窗运行态（`dialog.open` 控制显隐） */
  readonly dialog: DialogState
  /** 铁匠铺：消耗共享金币开启神秘盲盒（可开出保护石/必成卷/附魔卷/太古武器） */
  openForgeMysteryBox(this: void): boolean
  /** 开关「角色档案与专属背包」弹窗 */
  toggleCharPanel(this: void): void
  /** 为指定英雄（缺省为当前出战英雄）装备已拥有的武器 */
  equipWeapon(this: void, weaponId: string, targetHeroId?: string): boolean
  /** 开关无尽深渊「深渊祝福 · 构筑与增益总览」独立弹窗 */
  toggleBlessingPanel(this: void): void
  /** 关闭「深渊祝福 · 构筑与增益总览」独立弹窗 */
  closeBlessingPanel(this: void): void
  /** 切换或指定「深渊祝福总览」中当前查看的祝福索引 */
  selectBlessingInspect(this: void, idxOrDelta: number, isDelta?: boolean): void
  /** 打开「英雄小屋 · 角色切换名录」弹窗（自动聚焦当前出战角色） */
  openHeroPanel(this: void): void
  /** 关闭「英雄小屋 · 角色切换名录」弹窗 */
  closeHeroPanel(this: void): void
  /** 打开「新手指导 · 操作键位与出招表」弹窗（默认定位当前出战角色） */
  openGuidePanel(this: void): void
  /** 关闭「新手指导」弹窗 */
  closeGuidePanel(this: void): void
  /** 打开「游戏设置」弹窗 */
  openSettingsPanel(this: void): void
  /** 开关「游戏设置」弹窗 */
  toggleSettingsPanel(this: void): void
  /** 关闭「游戏设置」弹窗 */
  closeSettingsPanel(this: void): void
  /** 切换新手指导弹窗右侧出招表展示的角色 */
  selectGuideHero(this: void, idxOrDelta: number, isDelta?: boolean): void
  /** 按增量步进切换角色名录高亮项（`delta` 为 `-1` / `1`） */
  selectHero(this: void, delta: number): void
  /** 直接高亮角色名录指定下标 */
  selectHeroByIndex(this: void, idx: number): void
  /** 确认切换到当前高亮角色并关闭名录弹窗 */
  confirmHeroSelect(this: void): boolean
  /** 切换到指定角色 ID（省略时自动顺位切换到下一个可用角色） */
  switchHero(this: void, heroId?: string): void
  /** 开场序章「继续」（点击幕布 / 按交互键） */
  introAdvance(this: void): void
  /** 开场引导「跳过」（序章中直达选角；教学中弹出确认） */
  introSkip(this: void): void
  /** 点击角色面板「立即保存」按钮 */
  requestSaveNow(this: void): void
  /** 点击 HUD「退出关卡」按钮（弹出退出确认弹窗，联机时发起结算投票） */
  requestExitStage(this: void): void
  /** 在联机结算退出投票中投出赞成或反对票 */
  castExitVote(this: void, agree: boolean): void
  /** 一键提醒联机队友开启左下角消息通知 */
  nudgeChatNotice(this: void): void
  /** 响应全队同步进图/过门集结 */
  respondPartyGather(this: void, ready: boolean): void
  /** 副本中点击「放弃挑战」按钮（弹出确认弹窗，确认后撤回射手村） */
  requestAbandonChallenge(this: void): void
  /** 弹出顶层公共 Toast 提示条（默认 2.2 秒自动消失） */
  showToast(this: void, text: string, tone?: ToastTone, duration?: number): void
  /** 打开公共 Dialog 弹窗 */
  openDialog(this: void, config: DialogConfig): void
  /** 关闭公共 Dialog 弹窗（`triggerCancel` 为 true 时触发 `onCancel`） */
  closeDialog(this: void, triggerCancel?: boolean): void
  /** 切换或指定公共 Dialog 当前高亮按钮 */
  selectDialogOption(this: void, idxOrDelta: number, isDelta?: boolean): void
  /** 执行公共 Dialog 按钮（省略 `idx` 时确认当前高亮选项） */
  confirmDialogOption(this: void, idx?: number): boolean
  /** 在联机阵亡且同图存在存活队友时切换至观战模式 */
  enterSpectate(this: void): boolean
  /** 在观战模式中按方向切换下一位同图存活队友 */
  cycleSpectateTarget(this: void, delta?: number): boolean
  /** 观战中重新呼出阵亡复活/撤离选择弹窗 */
  openDeathDialogFromSpectate(this: void): void
  /** 切换操作提示模式（键鼠 <-> 经典右手全键盘） */
  toggleControlMode(this: void): void
  /** 开关左下角消息通知显示（切换时同步刷新背景覆盖与聊天遮挡） */
  toggleChatNotice(this: void): void
  /** 开关全局声音（BGM 与 2D 音效） */
  toggleAudioMuted(this: void): void
  /** 开关怪物头顶名称与血量显示 */
  toggleShowMonsterHp(this: void): void
  /** 切换村庄安全区镜头模式（柔和跟随 / 区域切屏） */
  toggleTownCameraMode(this: void): void
  /** 开关减弱视差与震屏（防晕眩模式） */
  toggleReduceMotion(this: void): void
  /** 进入或取消某个动作的自定义改键捕获状态 */
  startRebind(this: void, action: BindableActionId): void
  /** 取消当前正在进行的改键捕获 */
  cancelRebind(this: void): void
  /** 将捕获到的按键写入当前操作模式的快捷键映射（冲突时自动互换） */
  applyRebindKey(this: void, keyId: KeyCodeId): void
  /** 将当前操作模式的快捷键恢复为默认值 */
  resetKeybindings(this: void): void
  /** 打开移动端触控布局自由拖拽编辑模式 */
  openMobileLayoutEdit(this: void): void
  /** 关闭移动端触控布局自由拖拽编辑模式 */
  closeMobileLayoutEdit(this: void): void
  /** 保存当前英雄的移动端触控布局并标记自动存档 */
  saveMobileLayout(this: void, layout: MobileLayoutProfile): void
  /** 按当前地图与无尽层数同步服务端背景音乐 */
  syncMapBgm(this: void): void
  /** 播放 2D 音效（内部按世界时间防叠音并检查静音开关） */
  playSfx(this: void, key: SfxKey): void
  /** 推进一帧世界模拟（物理、连段、命中、掉落、刷怪与相机） */
  step(this: void, dt: number, input: InputSnapshot): void
  /** 获取下一级武器强化所需金币与强化石 */
  getWeaponUpgradeCost(this: void): { coins: number; stones: number }
  /** 获取下一级防具强化所需金币与强化石 */
  getArmorUpgradeCost(this: void): { coins: number; stones: number }
  /** 尝试强化武器，成功返回 `true` */
  tryUpgradeWeapon(this: void): boolean
  /** 尝试强化防具，成功返回 `true` */
  tryUpgradeArmor(this: void): boolean
  /** 开关铁匠铺强化保护石勾选状态 */
  toggleProtectStone(this: void): void
  /** 开关铁匠铺对应等级 +1N 100% 强化卷勾选状态 */
  toggleUpgradeScroll(this: void): void
  /** 中途取消当前正在进行的强化读条（不消耗任何材料） */
  cancelUpgradeCast(this: void): void
  /** 调试：手动增减武器或防具强化等级（仅 CONFIG.DEBUG.MANUAL_UPGRADE 开启时有效） */
  debugAdjustUpgrade(this: void, target: 'weapon' | 'armor', delta: number): void
  /** 调试：发放测试用金币、强化石与各档保护石（仅 CONFIG.DEBUG.MANUAL_UPGRADE 开启时有效） */
  debugGrantTestMats(this: void): void
  /** 调试：增减各档(+10~+15)强化保护石数量，用于验证保护石扣除与存档持久化 */
  debugAdjustProtectStones(this: void, delta: number): void
  /** 调试：为角色面板当前检视英雄解锁全部 Boss 武器，方便试玩与强化验证 */
  debugUnlockAllWeapons(this: void): void
  /** 调试：手动调整当前角色等级（1 ~ MAX_HERO_LEVEL） */
  debugAdjustLevel(this: void, delta: number): void
  /** 全账号角色共享金币余额（与 world.player.coins 保持双向同步） */
  sharedCoins: number
  /** 全账号角色共享附魔卷轴背包（enchantId -> count） */
  enchantScrolls: Record<number, number>
  /** 附魔连败保底计数（按级位 '9级' / '8级' / '7级' 累计，成功归零） */
  enchantPity: Record<string, number>
  /** 附魔台当前选中目标（'armor' 或武器实例 UID，>= 0 表示武器 UID，-1 表示防具） */
  selectedEnchantTargetUid: number
  /** 附魔台当前选中的附魔卷轴 ID（0 表示未选） */
  selectedEnchantScrollId: number
  /** 附魔台读条状态（读条期间可随时取消且不消耗材料） */
  enchantCast: {
    active: boolean
    targetUid: number
    scrollId: number
    elapsed: number
    duration: number
  }
  /** 附魔台结果反馈（与铁匠铺类似，供 UI 短暂高亮成功/失败） */
  enchantResult: {
    kind: 'none' | 'success' | 'fail'
    elapsed: number
    duration: number
    label: string
  }
  /** 切换或指定铁匠铺选中强化槽位（`0` 武器 / `1` 防具） */
  selectUpgrade(this: void, idxOrDelta: number, isDelta?: boolean): void
  /** 执行铁匠铺当前高亮选中的强化项目 */
  confirmUpgrade(this: void): boolean
  /** 关闭铁匠铺强化弹窗 */
  closeUpgradePanel(this: void): void
  /** 打开布林魔法附魔台弹窗 */
  openEnchantPanel(this: void): void
  /** 关闭布林魔法附魔台弹窗 */
  closeEnchantPanel(this: void): void
  /** 选中附魔目标（-1 表示防具，>= 0 表示武器实例 UID） */
  selectEnchantTarget(this: void, targetUid: number): void
  /** 选中附魔卷轴 ID */
  selectEnchantScroll(this: void, scrollId: number): void
  /** 执行附魔（目标装备 + 选中卷轴），成功开始读条返回 true */
  tryApplyEnchant(this: void, targetUid?: number, scrollId?: number): boolean
  /** 取消正在进行的附魔读条（不消耗卷轴与金币） */
  cancelEnchantCast(this: void): void
  /** 分解 1 张指定附魔卷轴换取金币 */
  salvageEnchantScroll(this: void, scrollId: number): boolean
  /** 调试：发放测试用全套附魔卷轴 */
  debugGrantTestEnchants(this: void): void
  /** 装备指定 UID 的武器实例 */
  equipWeaponInstance(this: void, uid: number, heroId?: string): boolean
  /** 切换指定 UID 武器的锁定状态（防误分解） */
  toggleWeaponLock(this: void, uid: number, heroId?: string): boolean
  /** 分解指定 UID 的未装备/未锁定武器实例换取金币与强化石 */
  salvageWeaponInstance(this: void, uid: number, heroId?: string): boolean
  /** 关闭出征布告栏弹窗 */
  closeExpeditionPanel(this: void): void
  /** 切换出征布告栏顶部玩法页签（剧情模式 / Boss 挑战 / 深渊爬塔） */
  selectExpeditionTab(this: void, tab: ExpeditionTab): void
  /** 切换出征布告栏选中的条目（`delta` 为 `-1` 上一个或 `1` 下一个） */
  selectExpedition(this: void, delta: number): void
  /** 直接按索引选中出征战役（鼠标/触屏点击） */
  selectExpeditionByIndex(this: void, idx: number): void
  /** 确认出征并传送至当前选中的 Boss 战斗房间，成功返回 `true` */
  departExpedition(this: void): boolean
  /** 切换或指定深渊赐福三选一高亮卡片 */
  selectBlessingOption(this: void, idxOrDelta: number, isDelta?: boolean): void
  /** 确认并激活当前高亮的深渊赐福卡片 */
  confirmBlessingOption(this: void, idx?: number): boolean
  /** 一键随机抽满剩余开局/多层赐福（自动避开深渊献祭） */
  /** 跳过本次深渊赐福三选一（领取少量金币补偿） */
  skipBlessingDraft(this: void): boolean
  autoFillBlessingDraft(this: void): boolean
  /** 手动领取当前英雄已达成的里程碑或挑战首通悬赏 */
  claimHeroHonor(this: void, honorKey: string): boolean
  /** 佩戴或卸下当前英雄已解锁的专属头顶称号（0 或重复点击卸下） */
  equipHeroTitle(this: void, titleCode: number): boolean
  /** 与竞技场教官交互：弹出 PVP 入口选择 */
  openPvpEntry(this: void): void
  /** 进入木桩 / AI 训练场 */
  enterPvpTraining(this: void, mode: PvpStatMode, behavior?: PvpDummyBehavior): void
  /** 训练场统计面板按钮 */
  pvpPanelAction(this: void, action: PvpPanelAction): void
  /** 候补区 / 对局结算面板按钮 */
  pvpLobbyAction(this: void, action: PvpLobbyAction): void
  /** 与游艺使者交互：打开奇趣游艺大厅 */
  openMinigameHub(this: void): void
  /** 奇趣游艺大厅 / 悬崖大乱斗面板按钮 */
  smashPanelAction(this: void, action: SmashPanelAction): void
  /** 接收服务端下发的房间玩家名单同步 */
  onMpRoster(this: void, yourPid: number, hostPid: number, pids: number[], names: string[]): void
  /** 接收服务端转发的联机同步数据包 */
  onMpPacket(this: void, fromPid: number, kind: string, data: string): void
}

/** 世界子系统间共享的内部可变上下文 */
export interface WorldContext {
  /** 所属主世界实例 */
  readonly world: MapleWorld
  /** 各刷怪点重生倒计时矩阵 `[zoneIdx][slotIdx]`（秒） */
  readonly spawnTimers: number[][]
  /** 分配一个新的全局唯一实体 UID */
  allocUid(this: void): number
  /** 联机传输通道（可选） */
  readonly mpTransport?: MpTransport
  /** PVP 联机钩子（由 world.ts 注入） */
  pvpHooks?: PvpOnlineHooks
  /** 竞技场对练 AI 钩子（由 world.ts 注入） */
  pvpAiHooks?: PvpAiHooks
  requestMapLoad?: (
    this: void,
    mapId: string,
    spawnX?: number,
    spawnGroundY?: number,
    forcedInstanceId?: number
  ) => void
}
