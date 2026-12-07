/**
 * 冒险岛风 2D RPG - 全局数值与配置中心
 */

export type { MonsterProto } from './characters/index'

/** 客户端 UI 引用控件与图元资源常量 */
export const UI_REF_CONSTANTS = {
  /** 文本引用控件 ID（MapleRoot 下「文本引用控件」，引用模板：引用文本框） */
  TEXT_REF_CONTROL_ID: 1073741874,
  /** 图片引用控件 ID（MapleRoot 下「图片引用控件」，引用模板：引用图片） */
  IMAGE_REF_CONTROL_ID: 1073741879,
  /** 文本引用控件在界面树中的默认名称 */
  TEXT_REF_NAME: '文本引用控件',
  /** 图片引用控件在界面树中的默认名称 */
  IMAGE_REF_NAME: '图片引用控件',
  /** 纯色矩形静态图片资源 ID（配合 ClientUIImageControl.SetImage 使用） */
  SOLID_RECT_IMAGE_ID: 100001,
  /** 世界掉落与弹窗金币图标资源 ID（image_catalog -> item 类：星纹金币） */
  LOOT_COIN_ICON_ID: 111136,
  /** 世界掉落与弹窗强化石图标资源 ID（image_catalog -> item 类：蓝金强化晶石） */
  LOOT_STONE_ICON_ID: 111040,
  /** 世界掉落与弹窗强化保护石图标资源 ID（image_catalog -> item 类：霓虹紫保护晶石） */
  LOOT_PROTECT_STONE_ICON_ID: 111039,
  /** 世界掉落与弹窗 +1N 100% 强化卷图标资源 ID（image_catalog -> 符文圣契徽记） */
  LOOT_SCROLL_ICON_ID: 106033,
  /** 基础几何图元与装饰框资源 ID（image_catalog -> shape / plate-mono） */
  SHAPE_CIRCLE_ID: 100002,
  SHAPE_TRIANGLE_ID: 100003,
  SHAPE_SPARK_ID: 100004,
  SHAPE_RING_ID: 100006,
  FRAME_RUNE_OCT_ID: 106033,
  FRAME_DIAMOND_ID: 106039,
  FRAME_SLOT_ID: 106050,
  GLOW_SOFT_ID: 106057,
  /** 圆形按键/摇杆与技能图标资源 ID（image_catalog） */
  CIRCLE_DISC_GRADIENT_ID: 106029,
  CIRCLE_RING_THIN_ID: 106030,
  CAPSULE_OUTLINE_ID: 106038,
  CRESCENT_ARC_ID: 106072,
  ICON_SWORD_ID: 102012,
  ICON_HEAVY_BLADE_ID: 102051,
  ICON_DASH_WING_ID: 102049,
  ICON_ULT_STAR_ID: 102048,
  ICON_JUMP_UP_ID: 100110,
  ICON_DROP_DOWN_ID: 100111,
  ICON_CHEVRON_LEFT_ID: 100104,
  ICON_CHEVRON_RIGHT_ID: 100103,
  ICON_TALK_BUBBLE_ID: 100160,
  ICON_PORTAL_ARROW_ID: 100166,
  ICON_FORGE_SHIELD_ID: 102029,
  ICON_FLAG_ID: 102021,
  ICON_SETTINGS_GEAR_ID: 100161,
  /** 快捷栏技能与占位图标资源 ID（image_catalog -> skill / plate-mono） */
  ICON_BACKSTEP_ID: 102049,
  ICON_QUICK_ORB_ID: 110029,
  ICON_QUICK_LOCK_ID: 110048,
  /** 深渊赐福卡片边框/光环与技能图标资源 ID（image_catalog -> plate-colour / skill / play-colour） */
  CARD_FRAME_GOLD_ID: 107096,
  CARD_FRAME_CYAN_ID: 107097,
  CARD_FRAME_AMBER_ID: 107098,
  CARD_FRAME_TEAL_ID: 107111,
  CARD_FRAME_CRIMSON_ID: 107113,
  CARD_FRAME_SEAL_ID: 107117,
  CARD_DIVIDER_ID: 108003,
  ICON_BLESSING_SLAM_ID: 110031,
  ICON_BLESSING_BOLT_ID: 110024,
  ICON_BLESSING_DASH_ID: 103144,
  ICON_BLESSING_CYCLONE_ID: 110025,
  ICON_BLESSING_WEAK_ID: 110047,
  ICON_BLESSING_WAVE_ID: 110029,
  ICON_BLESSING_BURST_ID: 110020,
  ICON_BLESSING_EXEC_ID: 103133,
  ICON_BLESSING_BLOOD_ID: 110046,
  ICON_BLESSING_SHIELD_ID: 110021,
  ICON_BLESSING_FLAME_ID: 110038,
  ICON_BLESSING_SKULL_ID: 103138,
  ICON_ENRAGE_HOURGLASS_ID: 103136,
  /** 装备展示默认图标资源 ID（image_catalog -> item 类） */
  EQUIP_SWORD_ICON_ID: 111068,
  EQUIP_STAFF_ICON_ID: 111076,
  EQUIP_ARMOR_LANN_ICON_ID: 111091,
  EQUIP_ARMOR_EVIE_ICON_ID: 111109,
  /** 文本框允许设置的最小字号（防触发运行时「字号超出限制」） */
  MIN_FONT_SIZE: 10,
  /** 文本框允许设置的最大字号 */
  MAX_FONT_SIZE: 200
} as const

/** 跨端安全区（刘海/挖孔屏、原生左下角通讯框、底部水印、背景/遮罩出血）统一常量 */
export const SAFE_AREA_CONFIG = {
  /** 场景/视差层向视口四边外扩出血边距（覆盖刘海/挖孔屏与超宽屏左右留边） */
  SCENE_OVERSCAN: {
    X: 520,
    TOP: 260,
    BOTTOM: 300
  },
  /** 弹窗全屏暗化遮罩外扩出血边距 */
  MODAL_OVERSCAN: {
    X: 640,
    Y: 360
  },
  /** 左下角原生聊天/语音图标占区（PC 横向 / 移动端纵向各自贴合官方组件） */
  CHAT_DOCK_PC: {
    WIDTH: 264,
    HEIGHT: 58
  },
  CHAT_DOCK_MOBILE: {
    WIDTH: 92,
    HEIGHT: 230
  },
  /** 移动端左侧虚拟摇杆与原生纵向聊天框之间的安全间距（px） */
  MOBILE_JOY_DOCK_GAP: 4,
  /** 移动端左右侧针对 16:9 刘海/挖孔屏的默认水平安全留边（超宽屏多出的横向视口自动充当缓冲） */
  MOBILE_NOTCH_PAD_X: 0,
  /** 移动端底部避让边距（摇杆/技能簇内部坐标系已预留 12px 避让官方水印） */
  MOBILE_BOTTOM_PAD: 0,
  /** 移动端左右操控集群保留区宽高（供悬浮交互胶囊自动避让） */
  MOBILE_LEFT_CLUSTER_W: 368,
  MOBILE_LEFT_CLUSTER_H: 315,
  MOBILE_RIGHT_CLUSTER_W: 438,
  MOBILE_RIGHT_CLUSTER_H: 342
} as const

/** 左下角原生聊天/消息通知镂空矩形 */
export interface ChatDockRect {
  readonly cutoutW: number
  readonly cutoutH: number
  readonly cutoutY: number
}

/** 统一运行期安全区描述（单源供 HUD 分区、虚拟摇杆、交互胶囊与背景镂空共用） */
export interface SafeInsets {
  /** 左侧水平安全内边距（用于边缘 HUD 容器与左侧操控区避让刘海） */
  readonly left: number
  /** 右侧水平安全内边距（用于右侧 HUD 容器与技能簇避让刘海） */
  readonly right: number
  /** 顶部安全内边距 */
  readonly top: number
  /** 底部安全内边距 */
  readonly bottom: number
  /** 左下角原生聊天/语音组件固定避让宽度（即使关闭消息通知，移动端图标区仍需避让） */
  readonly bottomLeftDockW: number
  /** 左下角原生聊天/语音组件固定避让高度 */
  readonly bottomLeftDockH: number
  /** 当前帧生效的左下角背景镂空框（关闭消息通知时尺寸为 0） */
  readonly chatDock: ChatDockRect
}

const SCREEN_WIDTH = 1280

/** 计算左下角原生聊天/消息通知留空矩形（关闭显示时返回空矩形以铺满背景） */
export function getChatDockRect(
  viewW: number,
  viewH: number,
  isMobile: boolean,
  showChatNotice = true
): ChatDockRect {
  if (!showChatNotice) {
    return { cutoutW: 0, cutoutH: 0, cutoutY: viewH }
  }
  const dock = isMobile ? SAFE_AREA_CONFIG.CHAT_DOCK_MOBILE : SAFE_AREA_CONFIG.CHAT_DOCK_PC
  const cutoutW = Math.min(dock.WIDTH, Math.floor(viewW * 0.35))
  const cutoutH = Math.min(dock.HEIGHT, Math.floor(viewH * 0.42))
  const cutoutY = Math.max(0, viewH - cutoutH)
  return { cutoutW, cutoutH, cutoutY }
}

/** 计算当前视口与设备形态下的统一安全区配置 */
export function getSafeInsets(
  viewW: number,
  viewH: number,
  isMobile: boolean,
  showChatNotice = true
): SafeInsets {
  const fullDock = getChatDockRect(viewW, viewH, isMobile, true)
  const chatDock = showChatNotice ? fullDock : { cutoutW: 0, cutoutH: 0, cutoutY: viewH }
  const extraHalfW = Math.max(0, (viewW - SCREEN_WIDTH) * 0.5)
  const notchPadX =
    isMobile && extraHalfW < SAFE_AREA_CONFIG.MOBILE_NOTCH_PAD_X
      ? SAFE_AREA_CONFIG.MOBILE_NOTCH_PAD_X - extraHalfW
      : 0
  return {
    left: notchPadX,
    right: notchPadX,
    top: 0,
    bottom: isMobile ? SAFE_AREA_CONFIG.MOBILE_BOTTOM_PAD : 0,
    bottomLeftDockW: fullDock.cutoutW,
    bottomLeftDockH: fullDock.cutoutH,
    chatDock
  }
}

export const CONFIG = {
  UI_REFS: UI_REF_CONSTANTS,
  SAFE_AREA: SAFE_AREA_CONFIG,
  DEBUG: {
    /** 战斗判定调试总开关（开启后：角色无敌帧名牌变金色 + 角色/Boss 攻击判定位置显示边框） */
    COMBAT_HITBOX: false,
    /** 强化调试开关（开启后：角色面板与铁匠铺显示手动调节强化等级 +/- 与测试保护石发放按钮） */
    MANUAL_UPGRADE: false,
    /** 无尽 30F/31F 彩蛋流程调试开关（开启后：默认解锁无尽模式，出征深渊可直接空降 30F 或直选 31F 彩蛋 Boss，且 30F 出口传送门默认解锁无需清怪即可直接测试 30F→31F 进门对话） */
    ENDLESS_FLOOR30_TEST: false,
    /** 开场引导调试开关（开启后：无视云端存档进度，每次进图都播放序章 + 选角 + 教学副本） */
    INTRO_FORCE: false
  },
  INTRO: {
    /** 开场引导总开关（关闭后所有玩家直接出生在城镇） */
    ENABLED: true,
    /** 存档功能未启用（无法判断新老玩家）时是否每局都播放开场引导 */
    PLAY_WHEN_SAVE_DISABLED: true
  },
  SCREEN: {
    WIDTH: 1280,
    HEIGHT: 720
  },
  PLAYER: {
    WIDTH: 44,
    HEIGHT: 64,
    BASE_HP: 100,
    BASE_ATK: 18,
    BASE_DEF: 2,
    BASE_CRIT: 0.1,
    BASE_CRIT_RESIST: 0.04,
    CRIT_MULT: 1.6,
    MOVE_SPEED: 260,
    JUMP_VEL: -540,
    DOUBLE_JUMP_VEL: -480,
    GRAVITY: 1350,
    MAX_FALL_SPEED: 900,
    INVULN_SEC: 0.75,
    HURT_BLINK_SEC: 0.1,
    KNOCKBACK_LOCK_SEC: 0.18,
    DROP_THROUGH_SEC: 0.22,
    PICKUP_RADIUS: 46,
    PORTAL_RADIUS: 56,
    NPC_RADIUS: 80
  },
  COMBAT: {
    ATTACK_COOLDOWN: 0.3,
    ATTACK_FX_SEC: 0.15,
    BASE_ATTACK_W: 84,
    BASE_ATTACK_H: 68,
    BASE_MAX_TARGETS: 2,

    SKILL_COOLDOWN: 4.0,
    SKILL_MULT: 2.4,
    SKILL_WAVE_SPEED: 640,
    SKILL_WAVE_LIFE: 0.55,
    SKILL_WAVE_W: 54,
    SKILL_WAVE_H: 64,
    SKILL_MAX_TARGETS: 6,

    MONSTER_HITSTUN_SEC: 0.18,
    MAX_FLOATING_TEXTS: 20,
    MAX_ACTIVE_MONSTERS: 20,
    /** 落英风净攻击上限（ATK - DEF 超出此值当前 0 收益，预留 atkCapBonus 供后期解禁上限） */
    ATK_SURPLUS_CAP: 80,
    /** 未破防时的最低有效攻击保底比例（避免 1 点刮痧） */
    ATK_FLOOR_RATIO: 0.25,
    /** PVE 玩家打怪的有效暴击率上限（100%：面板暴击可溢出以抵消目标暴抗） */
    PVE_MAX_EFFECTIVE_CRIT: 1.0,
    /** 怪物打玩家的有效暴击率上限与默认暴击倍率 */
    MONSTER_MAX_EFFECTIVE_CRIT: 0.5,
    MONSTER_CRIT_MULT: 1.4,
    /** 预留 PVP 暴击上下限与伤害缩放系数（与 PVE 共用同一套攻防/暴抗公式） */
    PVP_MIN_EFFECTIVE_CRIT: 0.05,
    PVP_MAX_EFFECTIVE_CRIT: 0.65,
    PVP_DMG_SCALE: 0.35
  },
  LOOT: {
    GRAVITY: 1200,
    POP_VY: -280,
    POP_VX_RANGE: 110,
    SIZE: 24,
    DESPAWN_SEC: 30.0
  },
  UPGRADE: {
    MAX_LV: 15,
    /** 铁匠铺强化读条时长（秒），读条期间可随时取消且不消耗材料 */
    CAST_SEC: 1.35,
    /** 布林附魔读条时长（秒），读条期间可随时取消且不消耗卷轴与金币 */
    ENCHANT_CAST_SEC: 1.3,
    /** 目标等级 <= 5 失败不掉级；6..10 失败 -1 级；>= 11（即 +10 以上继续强化）无保护失败直接归 0 */
    NO_DROP_MAX_NEXT_LV: 5,
    DOWNGRADE_MAX_NEXT_LV: 10,
    /** +0->+1 至 +14->+15 各级基础成功率 */
    SUCCESS_RATES: [
      1.0, 1.0, 1.0, 0.85, 0.75, 0.65, 0.58, 0.52, 0.46, 0.4, 0.32, 0.26, 0.2, 0.15, 0.1
    ],
    WEAPON: {
      BASE_COIN_COST: 20,
      COIN_STEP: 15,
      STONE_START_LV: 3,
      ATK_PER_LV: 4,
      CRIT_PER_LV: 0.01,
      CRIT_MULT_PER_LV: 0.01,
      /** +0 默认出招倍率（< 1.0），随强化提升并在 +13 时达到原版手感基准 1.00 */
      ATK_SPEED_BASE: 0.78,
      ATK_SPEED_STEP: 0.015,
      TIER1_LV: 5,
      TIER1_SPEED_BONUS: 0.01,
      TIER2_LV: 10,
      TIER2_SPEED_BONUS: 0.01,
      TIER3_LV: 13,
      TIER3_SPEED_BONUS: 0.005,
      TIER4_LV: 15,
      TIER4_SPEED_BONUS: 0.02
    },
    ARMOR: {
      BASE_COIN_COST: 15,
      COIN_STEP: 12,
      STONE_START_LV: 3,
      HP_PER_LV: 25,
      DEF_PER_LV: 2,
      CRIT_RESIST_PER_LV: 0.01,
      TIER1_LV: 5,
      TIER1_SPEED_BONUS: 65,
      TIER1_DJUMP_BONUS: -60
    }
  },
  REVIVE: {
    BASE_COIN_COST: 30,
    COIN_STEP_PER_LV: 15,
    INVULN_SEC: 2.5
  },
  SPAWN: {
    /** 战斗地图进图点周围普通怪/精英水平禁刷安全半径（像素，> 普通怪索敌半径 220px） */
    SAFE_RADIUS_X: 340,
    /** Boss 出生点距进图点的最小水平安全距离（像素） */
    BOSS_SAFE_RADIUS_X: 480,
    /** 同高度带判定阈值（平台 Y 与玩家进图地面 Y 差在此范围内均执行禁刷排除） */
    SAFE_BAND_Y: 165,
    /** 切入非安全区战斗地图时的保底进图无敌保护（秒） */
    ENTRY_INVULN_SEC: 1.2
  },
  MAP: {
    /** 全地图统一主地面基准 Y 坐标 */
    GROUND_Y: 600,
    /** 标准战斗地图画布总高度（地面 600 + 底部厚 120） */
    HEIGHT: 720
  },
  ENDLESS: {
    /** 第一期阶段塔封顶目标层（通关 30F 解锁 31F+ 超越之境） */
    FINAL_GOAL_FLOOR: 30,
    /** 常规层清场回复最大生命比例 */
    CLEAR_HEAL_NORMAL_RATIO: 0.2,
    /** 首领层清场回复最大生命比例 */
    CLEAR_HEAL_BOSS_RATIO: 0.35,
    /** Boss 层限时狂暴倒计时（秒） */
    BOSS_ENRAGE_SEC: 75,
    /** 狂暴后 Boss 伤害倍率与动作节奏倍率 */
    BOSS_ENRAGE_DMG_MULT: 1.35,
    BOSS_ENRAGE_SPEED_MULT: 1.2,
    /** 极意闪反赐福触发窗口时长（秒） */
    DODGE_COUNTER_SEC: 2.8,
    /** 极意闪反触发内置冷却（秒，防止高频连闪连续触发） */
    DODGE_COUNTER_CD_SEC: 3.5,
    /** 嗜血战意（攻击吸血）触发内置冷却（秒） */
    BLOODLUST_CD_SEC: 0.45,
    /** 跳层检查点起始层数列表（分别对应 0 / 6 / 12 / 18 / 24 / 30 层通关解锁） */
    CHECKPOINT_FLOORS: [1, 7, 13, 19, 25, 31] as readonly number[],
    /** 深渊赐福打开时的防误触锁定时长（秒） */
    DRAFT_INPUT_GUARD_SEC: 0.5,
    /** 清场结算后延迟弹出深渊赐福的时间（秒，避免玩家战斗末尾连点误选） */
    DRAFT_CLEAR_DELAY_SEC: 0.35,
    /** 单轮爬塔允许使用的免费复活（满血重置并重打当前层）次数上限 */
    MAX_REVIVES_PER_RUN: 2,
    /** 黄金狂欢房限时倒计时（秒） */
    GOLD_RUSH_SEC: 22,
    /** 常规层速通跳层耗时阈值（秒，<= 此值清场可跳 2 层并补抽赐福） */
    SPEEDRUN_SKIP_SEC: 18,
    /** 蘑菇蓝毒池周期跳伤间隔（秒） */
    BLUE_POISON_TICK_SEC: 0.65,
    /** 跳层检查点开局赐福抽取次数封顶（防 30 张卡池下一次连抽过多） */
    CHECKPOINT_DRAFT_CAP: 18,
    /** 减伤软上限（所有赐福减伤合并后单次常规受击最低保留 22% 伤害） */
    MIN_DMG_TAKEN_MULT: 0.22,
    /** 环境词缀：坍缩限时默认与怪潮层倒计时（秒）。其余词缀参数见 world/endless_hazards.ts */
    TIME_COLLAPSE_SEC: 32,
    TIME_COLLAPSE_HORDE_SEC: 40
  }
} as const
