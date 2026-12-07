/**
 * 冒险岛风 2D RPG - 移动端触控布局数据结构与按英雄键位/布局紧凑序列化编解码
 *
 * 编码格式（纯 ASCII，单英雄 1 条字符串，存入 `save_hero_keybinds: str_list`）：
 *   `v1|<kbm_csv>|<kb_csv>|<mob_csv>`
 * - 空字符串 `""` 表示该英雄 PC 键位与移动端布局均为默认
 * - `<kbm_csv>` / `<kb_csv>`：按 `BINDABLE_ACTIONS` 顺序存 `CANDIDATE_KEY_CODES` 下标（空表示该模式默认）
 * - `<mob_csv>`：`joyCustom(0/1);joyCx,joyCy,joyScalePct;skill0Cx,skill0Cy,skill0ScalePct;...`（空表示移动端默认）
 */

import {
  BINDABLE_ACTIONS,
  CANDIDATE_KEY_CODES,
  createDefaultKeybindings,
  createDefaultKeybindingsForMode,
  type KeybindingMap,
  type KeybindingProfileSet,
  type KeyCodeId
} from './keybindings'

export type MobileSkillId = 'attack' | 'jump' | 'dodge' | 'skill' | 'ult'

export const MOBILE_SKILL_IDS: readonly MobileSkillId[] = [
  'attack',
  'jump',
  'dodge',
  'skill',
  'ult'
]

export interface MobileLayoutItemPose {
  cx: number
  cy: number
  scale: number
}

export interface MobileLayoutProfile {
  customized: boolean
  joyCustomPos: boolean
  joy: MobileLayoutItemPose
  skills: Record<MobileSkillId, MobileLayoutItemPose>
}

export function createDefaultMobileLayoutProfile(): MobileLayoutProfile {
  const skills: Partial<Record<MobileSkillId, MobileLayoutItemPose>> = {}
  for (let i = 0; i < MOBILE_SKILL_IDS.length; i++) {
    skills[MOBILE_SKILL_IDS[i]] = { cx: 0, cy: 0, scale: 1 }
  }
  return {
    customized: false,
    joyCustomPos: false,
    joy: { cx: 0, cy: 0, scale: 1 },
    skills: skills as Record<MobileSkillId, MobileLayoutItemPose>
  }
}

export function cloneKeybindingProfileSet(src: KeybindingProfileSet): KeybindingProfileSet {
  const kbm = createDefaultKeybindingsForMode('kbm')
  const keyboard = createDefaultKeybindingsForMode('keyboard')
  for (let i = 0; i < BINDABLE_ACTIONS.length; i++) {
    const id = BINDABLE_ACTIONS[i].id
    kbm[id] = src.kbm[id]
    keyboard[id] = src.keyboard[id]
  }
  return { kbm, keyboard }
}

export function cloneMobileLayoutProfile(src: MobileLayoutProfile): MobileLayoutProfile {
  const skills: Partial<Record<MobileSkillId, MobileLayoutItemPose>> = {}
  for (let i = 0; i < MOBILE_SKILL_IDS.length; i++) {
    const sid = MOBILE_SKILL_IDS[i]
    const p = src.skills[sid]
    skills[sid] = { cx: p.cx, cy: p.cy, scale: p.scale }
  }
  return {
    customized: src.customized,
    joyCustomPos: src.joyCustomPos,
    joy: { cx: src.joy.cx, cy: src.joy.cy, scale: src.joy.scale },
    skills: skills as Record<MobileSkillId, MobileLayoutItemPose>
  }
}

function findCandidateKeyIndex(keyId: KeyCodeId): number {
  for (let i = 0; i < CANDIDATE_KEY_CODES.length; i++) {
    if (CANDIDATE_KEY_CODES[i] === keyId) return i
  }
  return -1
}

function isKeybindingMapDefault(map: KeybindingMap, def: KeybindingMap): boolean {
  for (let i = 0; i < BINDABLE_ACTIONS.length; i++) {
    const id = BINDABLE_ACTIONS[i].id
    if (map[id] !== def[id]) return false
  }
  return true
}

function encodeKeybindingMapCsv(map: KeybindingMap, def: KeybindingMap): string {
  if (isKeybindingMapDefault(map, def)) return ''
  const parts: string[] = []
  for (let i = 0; i < BINDABLE_ACTIONS.length; i++) {
    const id = BINDABLE_ACTIONS[i].id
    const idx = findCandidateKeyIndex(map[id])
    const fallback = findCandidateKeyIndex(def[id])
    parts.push(`${idx >= 0 ? idx : fallback}`)
  }
  return parts.join(',')
}

function decodeKeybindingMapCsv(csv: string, mode: 'kbm' | 'keyboard'): KeybindingMap {
  const out = createDefaultKeybindingsForMode(mode)
  if (csv === '') return out
  const parts = csv.split(',')
  const len = Math.min(parts.length, BINDABLE_ACTIONS.length)
  for (let i = 0; i < len; i++) {
    const parsed = Number(parts[i])
    if (Number.isFinite(parsed)) {
      const idx = Math.floor(parsed)
      if (idx >= 0 && idx < CANDIDATE_KEY_CODES.length) {
        out[BINDABLE_ACTIONS[i].id] = CANDIDATE_KEY_CODES[idx]
      }
    }
  }
  return out
}

function clampPoseScale(raw: number): number {
  if (!Number.isFinite(raw)) return 1
  if (raw < 0.75) return 0.75
  if (raw > 1.35) return 1.35
  return Math.round(raw * 100) / 100
}

function encodeMobileLayoutCsv(layout: MobileLayoutProfile): string {
  if (!layout.customized) return ''
  const parts: string[] = [
    layout.joyCustomPos ? '1' : '0',
    `${Math.round(layout.joy.cx)},${Math.round(layout.joy.cy)},${Math.round(layout.joy.scale * 100)}`
  ]
  for (let i = 0; i < MOBILE_SKILL_IDS.length; i++) {
    const pose = layout.skills[MOBILE_SKILL_IDS[i]]
    parts.push(`${Math.round(pose.cx)},${Math.round(pose.cy)},${Math.round(pose.scale * 100)}`)
  }
  return parts.join(';')
}

function parsePoseTriple(raw: string | undefined): MobileLayoutItemPose | undefined {
  if (raw === undefined || raw === '') return undefined
  const nums = raw.split(',')
  if (nums.length < 3) return undefined
  const cx = Number(nums[0])
  const cy = Number(nums[1])
  const pct = Number(nums[2])
  if (!Number.isFinite(cx) || !Number.isFinite(cy) || !Number.isFinite(pct)) return undefined
  return {
    cx: Math.round(cx),
    cy: Math.round(cy),
    scale: clampPoseScale(pct / 100)
  }
}

function decodeMobileLayoutCsv(csv: string): MobileLayoutProfile {
  if (csv === '') return createDefaultMobileLayoutProfile()
  const parts = csv.split(';')
  if (parts.length < 2 + MOBILE_SKILL_IDS.length) return createDefaultMobileLayoutProfile()
  const joyCustomPos = parts[0] === '1'
  const joy = parsePoseTriple(parts[1])
  if (joy === undefined) return createDefaultMobileLayoutProfile()
  const skills: Partial<Record<MobileSkillId, MobileLayoutItemPose>> = {}
  for (let i = 0; i < MOBILE_SKILL_IDS.length; i++) {
    const pose = parsePoseTriple(parts[2 + i])
    if (pose === undefined) return createDefaultMobileLayoutProfile()
    skills[MOBILE_SKILL_IDS[i]] = pose
  }
  return {
    customized: true,
    joyCustomPos,
    joy,
    skills: skills as Record<MobileSkillId, MobileLayoutItemPose>
  }
}

/** 将单个英雄的 PC 键位与移动端触控布局编码为单条紧凑 ASCII 字符串（全默认时返回空串 `""`） */
export function encodeHeroKeybindRecord(
  keybindings: KeybindingProfileSet,
  mobileLayout: MobileLayoutProfile
): string {
  const def = createDefaultKeybindings()
  const kbmCsv = encodeKeybindingMapCsv(keybindings.kbm, def.kbm)
  const kbCsv = encodeKeybindingMapCsv(keybindings.keyboard, def.keyboard)
  const mobCsv = encodeMobileLayoutCsv(mobileLayout)
  if (kbmCsv === '' && kbCsv === '' && mobCsv === '') return ''
  return `v1|${kbmCsv}|${kbCsv}|${mobCsv}`
}

/** 从单条编码字符串解码单个英雄的 PC 键位与移动端触控布局 */
export function decodeHeroKeybindRecord(raw: string | undefined): {
  readonly keybindings: KeybindingProfileSet
  readonly mobileLayout: MobileLayoutProfile
} {
  if (raw === undefined || raw === '') {
    return {
      keybindings: createDefaultKeybindings(),
      mobileLayout: createDefaultMobileLayoutProfile()
    }
  }
  const segs = raw.split('|')
  if (segs.length < 4 || segs[0] !== 'v1') {
    return {
      keybindings: createDefaultKeybindings(),
      mobileLayout: createDefaultMobileLayoutProfile()
    }
  }
  return {
    keybindings: {
      kbm: decodeKeybindingMapCsv(segs[1] ?? '', 'kbm'),
      keyboard: decodeKeybindingMapCsv(segs[2] ?? '', 'keyboard')
    },
    mobileLayout: decodeMobileLayoutCsv(segs[3] ?? '')
  }
}
