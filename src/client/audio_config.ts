/**
 * 冒险岛风 2D RPG - 音乐（BGM）与音效（SFX）ID 配置中心
 *
 * 默认值已从 `/Users/mac/project/genshin-miliastra-mcp/src/scene/media/` 的
 * `music.json`（188 首内置背景音乐）与 `sounds.json`（1997 个内置音效）中筛选填入，开箱可用；
 * 填 `0` 可关闭对应项，如需微调曲目或音效直接修改下方对应数字即可。
 */

/** 场景背景音乐槽位键名 */
export type BgmTrackKey =
  | 'town'
  | 'ch1Field'
  | 'ch1Boss'
  | 'ch2Field'
  | 'ch2Boss'
  | 'ch3Field'
  | 'ch3Boss'
  | 'endlessField'
  | 'morbanTown'
  | 's2c1Field'
  | 's2c1Boss'
  | 's2c2Field'
  | 's2c2Boss'

/** 单首背景音乐配置（`id` 为编辑器背景音乐索引，`seconds` 为曲目时长，供服务端 `endTime` 使用） */
export interface BgmTrackDef {
  readonly id: number
  readonly seconds: number
}

/**
 * 场景背景音乐配置表（来源：`music.json`，`id: 0` 表示禁用该场景切歌）
 */
export const BGM_TRACKS: Record<BgmTrackKey, BgmTrackDef> = {
  /** 射手村安全区：10177「蒙德的一日」(59s，探索音乐) */
  town: { id: 10177, seconds: 59 },
  /** 第一章野外（1-1 / 1-2）：10048「葳林野间」(153s，探索音乐) */
  ch1Field: { id: 10048, seconds: 153 },
  /** 第一章 Boss（花蘑菇王 / 无尽蘑菇王层）：10080「冲啊！无畏的勇士」(239s，战斗音乐) */
  ch1Boss: { id: 10080, seconds: 239 },
  /** 第二章野外（2-1 / 2-2 奔狼领）：10022「极寒的险地」(99s，探索音乐) */
  ch2Field: { id: 10022, seconds: 99 },
  /** 第二章 Boss（北风狼王 / 无尽狼王层）：10117「背水一战」(246s，战斗音乐) */
  ch2Boss: { id: 10117, seconds: 246 },
  /** 第三章野外（3-1 / 3-2 风龙废墟）：10068「幽域的先导」(103s，探索音乐) */
  ch3Field: { id: 10068, seconds: 103 },
  /** 第三章 Boss（风魔龙 / 无尽风魔龙层）：10045「受龙所选的试炼」(278s，战斗音乐) */
  ch3Boss: { id: 10045, seconds: 278 },
  /** 无尽深渊普通层：10140「无尽的挑战」(323s，战斗音乐) */
  endlessField: { id: 10140, seconds: 323 },
  /** 莫洛班港：10024「喧繁之港」(109s，探索音乐) */
  morbanTown: { id: 10024, seconds: 109 },
  /** 第二季第一章野外（新月岛）：10015「海风细语」(104s，探索音乐) */
  s2c1Field: { id: 10015, seconds: 104 },
  /** 支配者·拉克欧拉：10100「碎浪之舞」(250s，战斗音乐) */
  s2c1Boss: { id: 10100, seconds: 250 },
  /** 第二季第二章野外（船之坟墓）：10175「雾乡之誓」(106s，探索音乐) */
  s2c2Field: { id: 10175, seconds: 106 },
  /** 深渊之中·克拉肯：10121「鲸波浪」(207s，战斗音乐) */
  s2c2Boss: { id: 10121, seconds: 207 }
}

/** 2D 音效槽位键名 */
export type SfxKey =
  | 'jump'
  | 'doubleJump'
  | 'land'
  | 'dodgeDash'
  | 'amberGuard'
  | 'amberBlock'
  | 'fionaGuardRaise'
  | 'fionaGuardBlock'
  | 'fionaPerfectGuard'
  | 'fionaCounter1'
  | 'fionaCounter2'
  | 'fionaCounterL'
  | 'fionaShieldBash'
  | 'fionaUlt'
  | 'swordLight'
  | 'swordHeavy'
  | 'furyReady'
  | 'lannFury'
  | 'lannFuryChain'
  | 'spiritFury'
  | 'lannUlt'
  | 'staffCast'
  | 'staffSalvo'
  | 'chantStart'
  | 'chantReady1'
  | 'chantReady2'
  | 'chantReady3'
  | 'castLightning'
  | 'castIce'
  | 'castFire'
  | 'amberNova'
  | 'spellSave'
  | 'evieUlt'
  | 'hitNormal'
  | 'hitCrit'
  | 'waveCast'
  | 'playerHurt'
  | 'playerDeath'
  | 'playerRevive'
  | 'bossTelegraph'
  | 'bossSlam'
  | 'bossPhase2'
  | 'pickupCoin'
  | 'pickupStone'
  | 'pickupProtectStone'
  | 'levelUp'
  | 'portalEnter'
  | 'stageClear'
  | 'uiClick'
  | 'uiError'
  | 'forgeCastStart'
  | 'forgeSuccess'
  | 'forgeFail'
  | 'forgeProtected'

/**
 * 2D 音效 ID 表（来源：`sounds.json`，填 `0` 表示静音该项）
 * - 客户端直接通过 `lua.game.PlayAudio2D(id)` 触发
 */
export const SFX_IDS: Record<SfxKey, number> = {
  // ---- 一、移动与闪避 ----
  /** 地面一段跳：30026「人物动作_起跳_01」 */
  jump: 30026,
  /** 空中二段跳：30027「人物动作_起跳_02」 */
  doubleJump: 30027,
  /** 高处落地：30020「人物动作_落地_01」 */
  land: 30020,
  /** 利斯塔滑步闪避：30001「人物动作_冲刺_01」 */
  dodgeDash: 30001,
  /** 伊菲冰封琥珀开启：40461「战斗_法阵_冰_单次_01」 */
  amberGuard: 40461,
  /** 伊菲冰封琥珀格挡反震：40326「战斗_防御_格挡_魔法护盾_01」 */
  amberBlock: 40326,
  /** 菲欧娜 E 举盾起手：40318「战斗_防御_格挡_物理盾牌_01」 */
  fionaGuardRaise: 40318,
  /** 菲欧娜普通盾防格挡：40319「战斗_防御_格挡_物理盾牌_02」 */
  fionaGuardBlock: 40319,
  /** 菲欧娜完美防御反震：40320「战斗_防御_格挡_物理盾牌_03」 */
  fionaPerfectGuard: 40320,
  /** 菲欧娜强化盾击·1段反击：40321「战斗_防御_格挡_物理盾牌_04」 */
  fionaCounter1: 40321,
  /** 菲欧娜强化盾击·2段轰击：40222「战斗_受击_命中_爆炸_岩_02」 */
  fionaCounter2: 40222,
  /** 菲欧娜反击接轻击：40306「战斗_近战攻击_武器_单手剑_02」 */
  fionaCounterL: 40306,
  /** 菲欧娜 SP 技「圣盾猛击」：40351「战斗_法阵_岩_单次_02」 */
  fionaShieldBash: 40351,
  /** 菲欧娜大招「圣灵盾冲」起手：40350「战斗_法阵_岩_单次_01」 */
  fionaUlt: 40350,

  // ---- 二、主角招式与打击反馈 ----
  /** 利斯塔轻击挥砍：40305「战斗_近战攻击_武器_单手剑_01」 */
  swordLight: 40305,
  /** 利斯塔重击挥砍：40277「战斗_近战攻击_武器_双手剑_01」 */
  swordHeavy: 40277,
  /** 战士重击暴击解锁「狂怒」窗口提示音：40386「战斗_法阵_雷_单次_02」 */
  furyReady: 40386,
  /** 战士「狂怒」第 1 段突刺冲斩：40096「战斗_突进_位移_01」 */
  lannFury: 40096,
  /** 战士「雷霆狂怒」第 2 段及以上连斩雷爆叠加音：40236「战斗_受击_命中_爆炸_雷_03」 */
  lannFuryChain: 40236,
  /** 战士「圣灵狂怒」SP 增益开启：40401「战斗_法阵_火_单次_02」 */
  spiritFury: 40401,
  /** 利斯塔大招「狂岚爆发」起手：40421「战斗_法阵_风_单次_01」 */
  lannUlt: 40421,
  /** 伊菲法杖轻击 L1/L2：40034「战斗_远程攻击_法器_魔法子弹_01」 */
  staffCast: 40034,
  /** 伊菲法杖轻击 L3 奥术齐射：40049「战斗_远程攻击_法器_魔法元素_01」 */
  staffSalvo: 40049,
  /** 伊菲 R 吟唱起手：50514「场景物件_通用魔法_激活-出现_01」 */
  chantStart: 50514,
  /** 伊菲 R 1段雷蓄能就绪：40385「战斗_法阵_雷_单次_01」 */
  chantReady1: 40385,
  /** 伊菲 R 2段冰蓄能就绪：40462「战斗_法阵_冰_单次_02」 */
  chantReady2: 40462,
  /** 伊菲 R 3段火蓄能就绪：40400「战斗_法阵_火_单次_01」 */
  chantReady3: 40400,
  /** 伊菲 1段施法「扇形三雷球」：40234「战斗_受击_命中_爆炸_雷_01」 */
  castLightning: 40234,
  /** 伊菲 2段施法「极寒冰柱」：40259「战斗_受击_命中_爆炸_冰_01」 */
  castIce: 40259,
  /** 伊菲 3段施法「寻敌火球群」：40086「战斗_远程攻击_导弹弹道_01」 */
  castFire: 40086,
  /** 伊菲 闪避+R「冰晶新星」：40260「战斗_受击_命中_爆炸_冰_02」 */
  amberNova: 40260,
  /** 伊菲 快捷[2] 存储吟唱：50916「确认按钮_轻」(0.10s) */
  spellSave: 50916,
  /** 伊菲大招「重力逆转」起手：40243「战斗_受击_命中_爆炸_火_01」 */
  evieUlt: 40243,
  /** 普通命中反馈：40192「战斗_受击_命中_冷兵器受击」 */
  hitNormal: 40192,
  /** 暴击 / 弱点命中：40106「战斗_受击_命中_躯体打击_-01」 */
  hitCrit: 40106,
  /** 高强武器剑气波：40250「战斗_受击_命中_爆炸_风_01」 */
  waveCast: 40250,

  // ---- 三、受击与复活 ----
  /** 玩家受击掉血：50936「提示性UI_中_扣血」(0.20s) */
  playerHurt: 50936,
  /** 玩家倒下：30004「人物动作_倒地_01」 */
  playerDeath: 30004,
  /** 金币复活：40001「战斗_治疗_回复_01」(0.56s) */
  playerRevive: 40001,

  // ---- 四、怪物与 Boss 提示 ----
  /** Boss 红区预警：50937「提示性UI_中_锁定」(0.34s) */
  bossTelegraph: 50937,
  /** Boss 砸地/跃扑震地：40221「战斗_受击_命中_爆炸_岩_01」 */
  bossSlam: 40221,
  /** Boss 二阶段狂暴：20080「怪物叫声_魔兽_A_攻击_01」 */
  bossPhase2: 20080,

  // ---- 五、掉落、成长与关卡 ----
  /** 拾取金币：50940「切换_轻_提升_01」(0.06s) */
  pickupCoin: 50940,
  /** 拾取强化石：50916「确认按钮_轻」(0.10s) */
  pickupStone: 50916,
  /** 拾取保护石：50926「提示性UI_重_提示_01」(0.44s) */
  pickupProtectStone: 50926,
  /** 角色升级：50918「提示性UI_重_制作完成」 */
  levelUp: 50918,
  /** 进传送门 / 出征切图：50514「场景物件_通用魔法_激活-出现_01」 */
  portalEnter: 50514,
  /** 全图清剿 / 击败 Boss 开启胜利门：50218「场景物件_机关交互_宝箱_05」(1.36s) */
  stageClear: 50218,

  // ---- 六、界面与铁匠铺强化 ----
  /** 通用 UI 点击：50882「按钮点击_轻_卡通_01」(0.08s) */
  uiClick: 50882,
  /** 操作受阻/错误提示：50933「提示性UI_中_错误_01」(0.34s) */
  uiError: 50933,
  /** 开始强化读条：50926「提示性UI_重_提示_01」(0.44s) */
  forgeCastStart: 50926,
  /** 强化成功：50918「提示性UI_重_制作完成」 */
  forgeSuccess: 50918,
  /** 强化失败/掉级/碎裂：50931「提示性UI_轻_失败」(0.38s) */
  forgeFail: 50931,
  /** 保护石保级生效：40326「战斗_防御_格挡_魔法护盾_01」 */
  forgeProtected: 40326
}

/** 同类音效防叠音最小触发间隔（秒） */
export const SFX_COOLDOWNS: Partial<Record<SfxKey, number>> = {
  land: 0.14,
  fionaGuardRaise: 0.12,
  fionaGuardBlock: 0.08,
  fionaPerfectGuard: 0.08,
  chantStart: 0.12,
  furyReady: 0.1,
  hitNormal: 0.055,
  hitCrit: 0.055,
  waveCast: 0.08,
  bossTelegraph: 0.25,
  bossSlam: 0.14,
  pickupCoin: 0.05,
  pickupStone: 0.06,
  pickupProtectStone: 0.08,
  uiClick: 0.04,
  uiError: 0.15
}

/** 根据地图 ID、无尽深渊层数与地图自带 `bgm` 字段解析当前应播放的 BGM 槽位键 */
export function resolveMapBgmKey(
  mapId: string,
  endlessFloor = 1,
  mapBgm?: BgmTrackKey
): BgmTrackKey {
  if (mapId === 'endless_abyss') {
    const safeFloor = Math.max(1, endlessFloor)
    if (safeFloor === 31) return 'ch3Boss'
    const threeDiv = Math.floor(safeFloor / 3)
    if (threeDiv * 3 === safeFloor) {
      const bossSlot = threeDiv - 1
      const bossCycle = bossSlot - Math.floor(bossSlot / 3) * 3
      if (bossCycle === 0) return 'ch1Boss'
      if (bossCycle === 1) return 'ch2Boss'
      return 'ch3Boss'
    }
    return 'endlessField'
  }
  return mapBgm ?? 'town'
}

/**
 * 将曲目 ID 与时长打包为单个整数传给服务端节点图：
 * `id * 10000 + seconds`（未配置时返回 0）
 */
export function resolveMapBgmPacked(mapId: string, endlessFloor = 1, mapBgm?: BgmTrackKey): number {
  const key = resolveMapBgmKey(mapId, endlessFloor, mapBgm)
  const track = BGM_TRACKS[key]
  if (track.id <= 0) return 0
  const sec = Math.max(1, Math.min(9999, Math.round(track.seconds)))
  return track.id * 10000 + sec
}
