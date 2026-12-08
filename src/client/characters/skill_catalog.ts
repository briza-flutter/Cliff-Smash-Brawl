/**
 * 角色技能图鉴目录（普通攻击 / 元素战技 E / 元素爆发 Q / 闪避）
 */

import { getHeroKit } from './combat_profiles'
import { HERO_HUD_ICON_IDS, type ActionStateId } from './combat_types'
import type { HeroId } from './types'

export type HeroSkillCategory = 'all' | 'combo' | 'special' | 'passive'

export type SkillKeyPatternId =
  'a1' | 'a2' | 'a3' | 'air_spike' | 'skill' | 'skill_hold' | 'ult' | 'dodge' | 'passive'

export interface SkillKeyHints {
  readonly attack: string
  readonly skill: string
  readonly ult: string
  readonly dodge: string
}

export interface HeroSkillCatalogEntry {
  readonly id: string
  readonly name: string
  readonly category: Exclude<HeroSkillCategory, 'all'>
  readonly keyPattern: SkillKeyPatternId
  readonly keyCombo: string
  readonly moveId?: ActionStateId
  readonly multTextOverride?: string
  readonly detailMultOverride?: string
  readonly unlockLv: number
  readonly iconId: number
  readonly glyph: string
  readonly accentRgba: readonly [number, number, number, number]
  readonly summary: string
  readonly detail: string
}

function mkEntry(
  id: string,
  name: string,
  category: Exclude<HeroSkillCategory, 'all'>,
  keyPattern: SkillKeyPatternId,
  keyCombo: string,
  iconId: number,
  glyph: string,
  accentRgba: readonly [number, number, number, number],
  summary: string,
  detail: string,
  moveId?: ActionStateId
): HeroSkillCatalogEntry {
  if (moveId !== undefined) {
    return {
      id,
      name,
      category,
      keyPattern,
      keyCombo,
      moveId,
      unlockLv: 1,
      iconId,
      glyph,
      accentRgba,
      summary,
      detail
    }
  }
  return {
    id,
    name,
    category,
    keyPattern,
    keyCombo,
    unlockLv: 1,
    iconId,
    glyph,
    accentRgba,
    summary,
    detail
  }
}

const TARTAGLIA_SKILLS: readonly HeroSkillCatalogEntry[] = [
  mkEntry(
    'tartaglia_bow',
    '断雨 · 水弓3连',
    'combo',
    'a3',
    '普攻×3',
    HERO_HUD_ICON_IDS.BOLT,
    '射',
    [56, 189, 248, 255],
    '第3段徒手甩箭必挂6s断流',
    '弓形态连射，第3段甩箭挂【断流】并回复能量。',
    'b3'
  ),
  mkEntry(
    'tartaglia_melee',
    '双刃接纯水长枪',
    'combo',
    'a3',
    'E后普攻×3',
    HERO_HUD_ICON_IDS.SWORD,
    '刃',
    [56, 189, 248, 255],
    '近战连斩引爆断流·斩',
    '双刃连斩接纯水双头长枪横扫，引爆断流造成额外水爆击退。',
    'm3'
  ),
  mkEntry(
    'tartaglia_skill',
    '魔王武装·狂澜',
    'special',
    'skill',
    'E',
    HERO_HUD_ICON_IDS.WAVE,
    '切',
    [56, 189, 248, 255],
    '切换水弓 ↔ 纯水双刃',
    '周身纯水震退（CD 2.2s），自由切换远程水弓与近战双刃。',
    'stance_switch'
  ),
  mkEntry(
    'tartaglia_ult',
    '极恶技·魔弹/水光',
    'special',
    'ult',
    'Q',
    HERO_HUD_ICON_IDS.ULT,
    '爆',
    [125, 211, 252, 255],
    '弓Q返还35能 / 近战Q清场',
    '弓态释放魔弹一闪返还35能量；近战态尽灭水光强推KO。',
    'burst_melee'
  ),
  mkEntry(
    'tartaglia_dodge',
    '激流闪步',
    'special',
    'dodge',
    '闪避',
    HERO_HUD_ICON_IDS.DASH,
    '闪',
    [148, 163, 184, 255],
    '耗体35 · 闪避重击',
    '化作纯水残影疾步前冲，自带无敌帧并可消耗体力空中脱离；无敌闪避躲过攻击后2.2s内下次普攻变为重击（可破盾且拼刀强力压制）。',
    'dodge'
  ),
  mkEntry(
    'tartaglia_air_spike',
    '下落攻击 · 陨击下砸',
    'special',
    'air_spike',
    '空中 ↓+普攻',
    HERO_HUD_ICON_IDS.SWORD,
    '砸',
    [56, 189, 248, 255],
    '重击破盾 · 空中下砸',
    '空中按住下方向接普攻俯冲下砸（附带重击破盾与拼刀压制）；命中空中敌人强制下砸，命中地面敌人弹起挑飞。',
    'm3'
  )
]

const NOELLE_SKILLS: readonly HeroSkillCatalogEntry[] = [
  mkEntry(
    'noelle_atk',
    '西风剑术·女仆3连',
    'combo',
    'a3',
    '普攻×3',
    HERO_HUD_ICON_IDS.HEAVY_BLADE,
    '斩',
    [250, 204, 21, 255],
    '宽幅横扫→挑斩→重砸',
    '大开大合的双手重剑三连挥砍，大扫除期间范围1.65x。',
    'a3'
  ),
  mkEntry(
    'noelle_skill',
    '护心铠',
    'special',
    'skill',
    'E',
    HERO_HUD_ICON_IDS.SHIELD,
    '盾',
    [250, 204, 21, 255],
    '震退硬直 + 4.5s霸体岩盾',
    '震退周围敌人并造成受击硬直（重击破盾类技能可反制），展开4.5s黄金岩盾（期间霸体免晕、击飞降至68%；被E/Q/下落/闪避重击破盾会反被眩晕1.0s）。',
    'skill'
  ),
  mkEntry(
    'noelle_ult',
    '大扫除',
    'special',
    'ult',
    'Q',
    HERO_HUD_ICON_IDS.ULT,
    '扫',
    [254, 240, 138, 255],
    '全场清场 + 8s黄金巨剑',
    '消耗100能量横扫全场，化出8秒发光黄金巨剑全面强化普攻。',
    'ult'
  ),
  mkEntry(
    'noelle_dodge',
    '骑士垫步',
    'special',
    'dodge',
    '闪避',
    HERO_HUD_ICON_IDS.DASH,
    '闪',
    [148, 163, 184, 255],
    '耗体35 · 闪避重击',
    '低姿垫步前冲，自带无敌帧并可消耗体力脱离受击；无敌闪避躲过攻击后2.2s内下次普攻变为重击（可破盾且拼刀强力压制）。',
    'dodge'
  ),
  mkEntry(
    'noelle_air_spike',
    '下落攻击 · 陨击下砸',
    'special',
    'air_spike',
    '空中 ↓+普攻',
    HERO_HUD_ICON_IDS.HEAVY_BLADE,
    '砸',
    [250, 204, 21, 255],
    '重击破盾 · 空中下砸',
    '空中按住下方向接普攻重剑俯冲下砸（附带重击破盾与拼刀压制）；命中空中敌人强制下砸，命中地面敌人弹起挑飞。',
    'a3'
  )
]

const DILUC_SKILLS: readonly HeroSkillCatalogEntry[] = [
  mkEntry(
    'diluc_atk',
    '淬炼之剑3连',
    'combo',
    'a3',
    '普攻×3',
    HERO_HUD_ICON_IDS.HEAVY_BLADE,
    '斩',
    [249, 115, 22, 255],
    '重剑斜斩→反手挑→重砸',
    '沉稳厚重的双手大剑三连，Q后6s烈焰附魔增伤15%。',
    'a3'
  ),
  mkEntry(
    'diluc_skill',
    '逆焰之刃 3连',
    'special',
    'skill',
    'E×3',
    HERO_HUD_ICON_IDS.FLAME,
    '焰',
    [249, 115, 22, 255],
    '3段连按突进/挑飞/爆推',
    '2.4s窗口内可连放3段：E1突进横斩→E2腾空挑飞→E3重砸推飞。',
    'e3'
  ),
  mkEntry(
    'diluc_ult',
    '黎明',
    'special',
    'ult',
    'Q',
    HERO_HUD_ICON_IDS.ULT,
    '凤',
    [251, 146, 60, 255],
    '全图不死鸟 + 6s火附魔',
    '消耗100能量放出横穿全场的火焰不死鸟多段推进，获6s火附魔。',
    'ult'
  ),
  mkEntry(
    'diluc_dodge',
    '暗夜突步',
    'special',
    'dodge',
    '闪避',
    HERO_HUD_ICON_IDS.DASH,
    '闪',
    [148, 163, 184, 255],
    '耗体35 · 闪避重击',
    '烈焰残影突步，自带无敌帧并可消耗体力脱离受击；无敌闪避躲过攻击后2.2s内下次普攻变为重击（可破盾且拼刀强力压制）。',
    'dodge'
  ),
  mkEntry(
    'diluc_air_spike',
    '下落攻击 · 陨击下砸',
    'special',
    'air_spike',
    '空中 ↓+普攻',
    HERO_HUD_ICON_IDS.HEAVY_BLADE,
    '砸',
    [249, 115, 22, 255],
    '重击破盾 · 空中下砸',
    '空中按住下方向接普攻大剑俯冲下砸（附带重击破盾与拼刀压制）；命中空中敌人强制下砸，命中地面敌人弹起挑飞。',
    'a3'
  )
]

const JEAN_SKILLS: readonly HeroSkillCatalogEntry[] = [
  mkEntry(
    'jean_atk',
    '西风剑术3连',
    'combo',
    'a3',
    '普攻×3',
    HERO_HUD_ICON_IDS.SWORD,
    '剑',
    [52, 211, 153, 255],
    '第3段风涡将敌人挑浮空',
    '干练优雅的单手剑三连，第3段风涡挑飞便于衔接E吹飞。',
    'a3'
  ),
  mkEntry(
    'jean_skill',
    '风压剑',
    'special',
    'skill_hold',
    '长按E',
    HERO_HUD_ICON_IDS.WAVE,
    '风',
    [52, 211, 153, 255],
    '长按吸人聚怪 → 炮击吹飞',
    '按住E持续吸附敌人至剑尖，松开或蓄满1.2s轰飞下悬崖。',
    'skill_blast'
  ),
  mkEntry(
    'jean_ult',
    '蒲公英之风',
    'special',
    'ult',
    'Q',
    HERO_HUD_ICON_IDS.ULT,
    '风',
    [94, 234, 212, 255],
    '周身震飞 + 6s蒲公英领域',
    '消耗100能量震飞周身并展开6s领域，持续弹退敌方并降低自身击飞值。',
    'ult'
  ),
  mkEntry(
    'jean_dodge',
    '疾风迅步',
    'special',
    'dodge',
    '闪避',
    HERO_HUD_ICON_IDS.DASH,
    '闪',
    [148, 163, 184, 255],
    '耗体35 · 闪避重击',
    '化作青色风影高速前冲，自带无敌帧并可消耗体力脱离受击；无敌闪避躲过攻击后2.2s内下次普攻变为重击（可破盾且拼刀强力压制）。',
    'dodge'
  ),
  mkEntry(
    'jean_air_spike',
    '下落攻击 · 陨击下砸',
    'special',
    'air_spike',
    '空中 ↓+普攻',
    HERO_HUD_ICON_IDS.SWORD,
    '砸',
    [52, 211, 153, 255],
    '重击破盾 · 空中下砸',
    '空中按住下方向接普攻单手剑俯冲下砸（附带重击破盾与拼刀压制）；命中空中敌人强制下砸，命中地面敌人弹起挑飞。',
    'a3'
  )
]

const SKILL_CATALOGS: Record<HeroId, readonly HeroSkillCatalogEntry[]> = {
  tartaglia: TARTAGLIA_SKILLS,
  noelle: NOELLE_SKILLS,
  diluc: DILUC_SKILLS,
  jean: JEAN_SKILLS
}

export function getHeroSkillCatalog(heroId: HeroId): readonly HeroSkillCatalogEntry[] {
  return SKILL_CATALOGS[heroId]
}

export function formatSkillKeyCombo(entry: HeroSkillCatalogEntry, hints?: SkillKeyHints): string {
  if (hints === undefined) return entry.keyCombo
  const p = entry.keyPattern
  if (p === 'a1') return hints.attack
  if (p === 'a2') return `${hints.attack}×2`
  if (p === 'a3') return `${hints.attack}×3`
  if (p === 'air_spike') return `空中 ↓+${hints.attack}`
  if (p === 'skill') return hints.skill
  if (p === 'skill_hold') return `按住${hints.skill}`
  if (p === 'ult') return hints.ult
  if (p === 'dodge') return hints.dodge
  return entry.keyCombo
}

export function getFilteredSortedHeroSkills(
  heroId: HeroId,
  _level: number,
  category: HeroSkillCategory
): HeroSkillCatalogEntry[] {
  const all = SKILL_CATALOGS[heroId]
  const res: HeroSkillCatalogEntry[] = []
  for (let i = 0; i < all.length; i++) {
    if (category === 'all' || all[i].category === category) res.push(all[i])
  }
  return res
}

export function formatSkillMultiplier(
  heroId: HeroId,
  entry: HeroSkillCatalogEntry
): { readonly shortMult: string; readonly detailMult: string } {
  if (entry.moveId !== undefined) {
    const def = getHeroKit(heroId).moves[entry.moveId]
    if (def !== undefined) {
      const hits = def.hits
      if (hits.length === 0) {
        return {
          shortMult: entry.multTextOverride ?? '位移 / 闪避',
          detailMult: entry.detailMultOverride ?? '核心机动与无敌帧招式'
        }
      }
      let sum = 0
      for (let i = 0; i < hits.length; i++) sum += Math.round(hits[i].mult * 100)
      const spSuffix = def.spCost > 0 ? ` · ${def.spCost}能量` : ''
      return {
        shortMult: `倍率 ${sum}%${spSuffix}`,
        detailMult: `伤害倍率 ${sum}%${def.spCost > 0 ? ` | 消耗 ${def.spCost} 元素能量` : ''}`
      }
    }
  }
  return {
    shortMult: entry.multTextOverride ?? '特殊技',
    detailMult: entry.detailMultOverride ?? entry.summary
  }
}
