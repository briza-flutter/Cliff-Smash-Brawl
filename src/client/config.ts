/**
 * 悬崖大乱斗 PVP - 全局数值与配置中心
 */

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
  /** 基础几何图元与装饰框资源 ID（image_catalog -> shape / plate-mono） */
  SHAPE_CIRCLE_ID: 100002,
  SHAPE_TRIANGLE_ID: 100003,
  SHAPE_SPARK_ID: 100004,
  SHAPE_RING_ID: 100006,
  /** 纯正圆形底盘（plate-mono 106029，避免 100002 大尺寸九宫格变圆角方框） */
  PURE_CIRCLE_DISC_ID: 106029,
  /** 极细高清水印圆环（image_catalog -> plate-mono 106030） */
  THIN_RING_ID: 106030,
  GLOW_SOFT_ID: 106057,
  /** 圆形按键/摇杆与技能图标资源 ID（image_catalog） */
  ICON_DASH_WING_ID: 102049,
  ICON_JUMP_UP_ID: 100110,
  ICON_DROP_DOWN_ID: 100111,
  ICON_CHEVRON_LEFT_ID: 100104,
  ICON_CHEVRON_RIGHT_ID: 100103,
  ICON_SHIELD_BREAK_ID: 102029,
  ICON_INVULN_SHIELD_ID: 110021,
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
  DEBUG: {
    /** 战斗判定调试总开关（开启后：角色无敌帧名牌变金色 + 角色攻击判定位置显示边框） */
    COMBAT_HITBOX: false
  },
  SCREEN: {
    WIDTH: 1280,
    HEIGHT: 720
  },
  PLAYER: {
    WIDTH: 44,
    HEIGHT: 64,
    BASE_CRIT_RESIST: 0.04,
    CRIT_MULT: 1.6,
    GRAVITY: 1350,
    MAX_FALL_SPEED: 900,
    HURT_BLINK_SEC: 0.1,
    DROP_THROUGH_SEC: 0.22,
    PORTAL_RADIUS: 56,
    NPC_RADIUS: 80
  },
  COMBAT: {
    SKILL_WAVE_SPEED: 640,
    SKILL_WAVE_W: 54,
    SKILL_WAVE_H: 64,
    SKILL_MAX_TARGETS: 6,
    MONSTER_HITSTUN_SEC: 0.18,
    MAX_FLOATING_TEXTS: 20,
    /** 净攻击上限（ATK - DEF 超出此值当前 0 收益，预留 atkCapBonus） */
    ATK_SURPLUS_CAP: 220,
    /** 未破防时的最低有效攻击保底比例（避免 1 点刮痧） */
    ATK_FLOOR_RATIO: 0.25,
    /** PVP 暴击上下限与伤害缩放系数 */
    PVP_MIN_EFFECTIVE_CRIT: 0.05,
    PVP_MAX_EFFECTIVE_CRIT: 0.65,
    PVP_DMG_SCALE: 0.42,
    /** PVP 近战攻击水平判定缩放（收窄过宽判定框，留出走位与闪避博弈空间） */
    PVP_MELEE_RANGE_SCALE: 0.88,
    /** 2v2 集火减伤窗口（秒）与第 2 名攻击者伤害倍率 */
    MULTI_ATTACKER_WINDOW_SEC: 1.2,
    MULTI_ATTACKER_DMG_MULT: 0.6
  },
  SPAWN: {
    /** 切入对战地图时的保底进图无敌保护（秒） */
    ENTRY_INVULN_SEC: 1.2
  },
  SMASH: {
    /** 悬崖推崖默认生命数 */
    DEFAULT_STOCKS: 5,
    /** 联机选图完成后备战倒计时时长（秒） */
    ONLINE_PREP_COUNTDOWN_SEC: 15,
    /** 单局比赛总时长（秒，推崖与抢点统一 7 分钟） */
    MATCH_DURATION_SEC: 420,
    /** 进入 1.5 倍加速阶段的剩余时间阈值（秒，剩余 5 分钟） */
    ACCEL_REMAIN_SEC: 300,
    /** 加速阶段伤害 / 击飞 / 占点 / 回能倍率 */
    ACCEL_MULT: 1.5,
    /** 00:00 终局一击必杀阶段抢点速率倍率 */
    SUDDEN_DEATH_KOTH_CAP_MULT: 3.0,
    /** 00:00 终局一击必杀阶段抢点复活时长（秒） */
    SUDDEN_DEATH_KOTH_RESPAWN_SEC: 8.0,
    /** 脱战触发回血延迟（秒） */
    OUT_OF_COMBAT_HEAL_DELAY_SEC: 3.0,
    /** 脱战每秒回复最大生命比例 */
    OUT_OF_COMBAT_HEAL_RATIO_PER_SEC: 0.16,
    /** 脱战回血跳字间隔（秒） */
    OUT_OF_COMBAT_HEAL_TICK_SEC: 0.5,
    /** 矿脉抢点获胜目标分 */
    KOTH_TARGET_SCORE: 100,
    /** 矿脉抢点基础每秒占点得分（5:00 起 ×1.5，00:00 起 ×3.0） */
    KOTH_CAP_RATE_PER_SEC: 2.0,
    /** 矿脉抢点常规阵亡复活时长（秒） */
    KOTH_RESPAWN_DELAY_SEC: 6.5
  }
} as const
