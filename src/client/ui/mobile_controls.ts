/**
 * 冒险岛风 2D RPG - 移动端虚拟摇杆与右侧环形技能集群视图
 */

import type {
  ClientGlobals,
  ClientUIBaseControl,
  ClientUITextBoxControl,
  ControlPrefabIndex,
  CursorEventData,
  CursorEventType
} from 'genshin-ts/runtime/lua'

import { HERO_HUD_ICON_IDS, STAMINA_CONFIG, type HeroHudView } from '../characters/index'
import { CONFIG, getSafeInsets, SAFE_AREA_CONFIG, UI_REF_CONSTANTS } from '../config'
import type { MapleWorld } from '../world'
import { getSmashOrbShortVerb, isArenaBattleMapId } from '../world/smash/smash_rules'
import type { SmashOrbKind } from '../world/smash/smash_types'
import {
  createDefaultMobileLayoutProfile,
  type MobileLayoutItemPose,
  type MobileLayoutProfile,
  type MobileSkillId
} from './mobile_layout'
import { setBoxRect, type ClickableControl, type IconHandle, type UiKit } from './ui_kit'

/** 移动端触屏操控回调集合 */
export interface MobileControlActions {
  /** 更新移动端摇杆三向按住状态（左/右/下穿） */
  onTouchMoveState(this: void, left: boolean, right: boolean, down: boolean): void
  /** 点击触发跳跃 */
  onTouchJumpDown(this: void): void
  /** 点击触发普攻 */
  onAttackDown(this: void): void
  /** 按下/松开元素战技 E（支持长按蓄力） */
  onSkillDown(this: void): void
  onSkillUp(this: void): void
  /** 点击闪避（消耗体力） */
  onDodgeDown(this: void): void
  /** 按下元素爆发 Q */
  onUltDown(this: void): void
  /** 点击触发道具发射 / 解放 */
  onUseItemDown?(this: void): void
  /** 关闭移动端触控布局编辑模式 */
  onCloseLayoutEdit(this: void): void
  /** 保存当前英雄的移动端触控布局 */
  onSaveLayout?(this: void, layout: MobileLayoutProfile): void
  /** 布局编辑反馈提示 */
  onLayoutToast?(this: void, text: string): void
}

/** 支持透传 CursorEventData 的光标事件绑定器 */
export type MobileCursorBinder = (
  this: void,
  control: ClickableControl,
  event: CursorEventType,
  callback: (this: void, evt: CursorEventData) => void
) => void

/** 移动端操控件视图接口 */
export interface MobileControlsView {
  /** 初始化左下角虚拟摇杆、右下角环形技能区与顶部布局编辑栏 */
  init(
    this: void,
    lua: ClientGlobals,
    ui: UiKit,
    bottomLeftRoot: ClientUIBaseControl,
    bottomRightRoot: ClientUIBaseControl,
    topCenterRoot: ClientUIBaseControl,
    boxPrefabId: ControlPrefabIndex | undefined,
    btnPrefabId: ControlPrefabIndex | undefined,
    imagePrefabId: ControlPrefabIndex | undefined,
    bindCursor: MobileCursorBinder,
    actions: MobileControlActions
  ): void
  /** 强制归位摇杆并清零方向输入 */
  resetJoystick(this: void): void
  /** 按当前运行态与设备刷新移动端虚拟摇杆与技能环 */
  render(
    this: void,
    world: MapleWorld,
    isMobile: boolean,
    modalOpen: boolean,
    heroHud: HeroHudView,
    inUlt: boolean,
    spReady: boolean,
    spRatio: number
  ): void
}

// ---- 左下角虚拟摇杆常量（锚定 bottomLeftRoot；严格避开原生纵向通讯图标区） ----
const JOY_TOUCH_X = SAFE_AREA_CONFIG.CHAT_DOCK_MOBILE.WIDTH + SAFE_AREA_CONFIG.MOBILE_JOY_DOCK_GAP
const JOY_CENTER_OFFSET_FROM_TOUCH = 122
const JOY_CX = JOY_TOUCH_X + JOY_CENTER_OFFSET_FROM_TOUCH
const JOY_CY = 568
const JOY_OUTER_D = 152
const JOY_INNER_D = 96
const JOY_THUMB_D = 58
const JOY_TRAVEL_R = 54
const JOY_TOUCH_Y = 432
const JOY_TOUCH_W = 280
const JOY_TOUCH_H = 276
const JOY_DEAD_X = 11
const JOY_DOWN_Y = 26
const JOY_DOWN_SLOPE = 0.45

// ---- 虚拟摇杆常量 ----

interface MobileSkillSpec {
  readonly id: MobileSkillId
  readonly name: string
  readonly defaultLabel: string
  readonly cx: number
  readonly cy: number
  readonly size: number
  readonly hitPad: number
  readonly iconId: number
  readonly iconSize: number
  readonly ringColor: readonly [number, number, number, number]
}

// 参照原神移动端右侧经典扇形排布：
// 普攻大圆作拇指锚点；左下方元素战技(E)、左上方元素爆发(Q)、右下方闪避、右上方跳跃
const MOBILE_SKILL_SPECS: readonly MobileSkillSpec[] = [
  {
    id: 'attack',
    name: 'Attack',
    defaultLabel: '普攻',
    cx: 1080,
    cy: 578,
    size: 136,
    hitPad: 8,
    iconId: HERO_HUD_ICON_IDS.SWORD,
    iconSize: 56,
    ringColor: [212, 226, 248, 220]
  },
  {
    id: 'jump',
    name: 'Jump',
    defaultLabel: '跳跃',
    cx: 1212,
    cy: 480,
    size: 94,
    hitPad: 6,
    iconId: UI_REF_CONSTANTS.ICON_JUMP_UP_ID,
    iconSize: 40,
    ringColor: [132, 214, 255, 220]
  },
  {
    id: 'dodge',
    name: 'Dodge',
    defaultLabel: '闪避',
    cx: 1212,
    cy: 594,
    size: 94,
    hitPad: 6,
    iconId: UI_REF_CONSTANTS.ICON_DASH_WING_ID,
    iconSize: 40,
    ringColor: [72, 212, 248, 232]
  },
  {
    id: 'skill',
    name: 'Skill',
    defaultLabel: '战技',
    cx: 936,
    cy: 598,
    size: 94,
    hitPad: 6,
    iconId: HERO_HUD_ICON_IDS.WAVE,
    iconSize: 38,
    ringColor: [92, 224, 248, 235]
  },
  {
    id: 'ult',
    name: 'Ult',
    defaultLabel: '爆发',
    cx: 856,
    cy: 492,
    size: 96,
    hitPad: 6,
    iconId: HERO_HUD_ICON_IDS.ULT,
    iconSize: 40,
    ringColor: [255, 214, 72, 245]
  }
]

const EDIT_SCALE_MIN = 0.75
const EDIT_SCALE_MAX = 1.35
const EDIT_SCALE_STEP = 0.05
const EDIT_TOP_CLEARANCE = 122
function setCirclePose(
  handle: IconHandle | undefined,
  cx: number,
  cy: number,
  diameter: number,
  extraScale = 1
): void {
  if (!handle) return
  handle.SetCenterPose(cx, cy, diameter, diameter, 0, extraScale)
}

type MobileEditTargetId = 'joystick' | MobileSkillId

/** 创建移动端虚拟摇杆与右侧环形技能视图 */
export function createMobileControlsView(): MobileControlsView {
  let luaRef: ClientGlobals | undefined
  let actionsRef: MobileControlActions | undefined
  let cachedUiScale = 1
  let visibleMobile = false
  let lastSpRatio = -1
  let lastViewW: number = CONFIG.SCREEN.WIDTH
  let lastSafeLeft = 0
  let lastSafeRight = 0
  let lastBottomLeftDockW: number = SAFE_AREA_CONFIG.CHAT_DOCK_MOBILE.WIDTH

  // ---- 运行时自定义布局状态（已提交 vs 编辑草稿；暂不落盘，局内即时生效） ----
  let editing = false
  let selectedEditId: MobileEditTargetId = 'attack'
  let dragTargetId: MobileEditTargetId | undefined
  let dragTouchId: number | undefined
  let dragStartUx = 0
  let dragStartUy = 0
  let dragOriginCx = 0
  let dragOriginCy = 0
  let lastEditToolbarSig = ''
  let lastSyncedLayoutVersion = -1

  let committedJoyCx = JOY_CX
  let committedJoyCy = JOY_CY
  let committedJoyScale = 1
  let committedJoyCustomPos = false

  let draftJoyCx = JOY_CX
  let draftJoyCy = JOY_CY
  let draftJoyScale = 1
  let draftJoyCustomPos = false

  const committedSkillCx: number[] = []
  const committedSkillCy: number[] = []
  const committedSkillScale: number[] = []
  const draftSkillCx: number[] = []
  const draftSkillCy: number[] = []
  const draftSkillScale: number[] = []
  for (let i = 0; i < MOBILE_SKILL_SPECS.length; i++) {
    committedSkillCx.push(MOBILE_SKILL_SPECS[i].cx)
    committedSkillCy.push(MOBILE_SKILL_SPECS[i].cy)
    committedSkillScale.push(1)
    draftSkillCx.push(MOBILE_SKILL_SPECS[i].cx)
    draftSkillCy.push(MOBILE_SKILL_SPECS[i].cy)
    draftSkillScale.push(1)
  }

  // ---- 虚拟摇杆状态与句柄 ----
  let joyActive = false
  let joyTouchId: number | undefined
  let pressFallbackX = 0
  let pressFallbackY = 0
  let curLeft = false
  let curRight = false
  let curDown = false

  let joyGlow: IconHandle | undefined
  let joyDisc: IconHandle | undefined
  let joyOuterRing: IconHandle | undefined
  let joyInnerRing: IconHandle | undefined
  let joyLeftTick: IconHandle | undefined
  let joyRightTick: IconHandle | undefined
  let joyDownTick: IconHandle | undefined
  let joyDownCaption: ClientUITextBoxControl | undefined
  let joyThumb: IconHandle | undefined
  let joyThumbRing: IconHandle | undefined
  let joyArrow: IconHandle | undefined
  let joyTouchArea: ClickableControl | undefined

  // ---- 右侧环形技能节点（使用并行数组避免 Lua 表 undefined 字段告警 TS97001） ----
  const skillIds: MobileSkillId[] = []
  const skillGlows: Array<IconHandle | undefined> = []
  const skillDiscs: Array<IconHandle | undefined> = []
  const skillRings: Array<IconHandle | undefined> = []
  const skillChargeRings: Array<IconHandle | undefined> = []
  const skillIcons: Array<IconHandle | undefined> = []
  const skillLabels: Array<ClientUITextBoxControl | undefined> = []
  const skillClicks: Array<ClickableControl | undefined> = []
  const skillIdleRingColors: Array<ReturnType<ClientGlobals['Color']> | undefined> = []
  const lastSkillLabels: string[] = []
  let mobItemGlow: IconHandle | undefined
  let mobItemDisc: IconHandle | undefined
  let mobItemRing: IconHandle | undefined
  let mobItemLabel: ClientUITextBoxControl | undefined
  let mobItemClick: ClickableControl | undefined
  let lastMobItemSig = ''

  // ---- 自由拖拽布局编辑模式控件（顶部工具条 + 选中高亮环） ----
  let editBarRim: ClientUITextBoxControl | undefined
  let editBarBg: ClientUITextBoxControl | undefined
  let editTitleBox: ClientUITextBoxControl | undefined
  let editSelBox: ClientUITextBoxControl | undefined
  let editResetBg: ClientUITextBoxControl | undefined
  let editResetClick: ClickableControl | undefined
  let editCancelBg: ClientUITextBoxControl | undefined
  let editCancelClick: ClickableControl | undefined
  let editSaveBg: ClientUITextBoxControl | undefined
  let editSaveClick: ClickableControl | undefined
  let editScaleDownBg: ClientUITextBoxControl | undefined
  let editScaleDownClick: ClickableControl | undefined
  let editScaleResetBg: ClientUITextBoxControl | undefined
  let editScaleResetClick: ClickableControl | undefined
  let editScaleUpBg: ClientUITextBoxControl | undefined
  let editScaleUpClick: ClickableControl | undefined
  let editSelectRingLeft: IconHandle | undefined
  let editSelectRingRight: IconHandle | undefined

  // ---- 缓存色调 ----
  let cClear: ReturnType<ClientGlobals['Color']> | undefined
  let cDiscIdle: ReturnType<ClientGlobals['Color']> | undefined
  let cDiscActive: ReturnType<ClientGlobals['Color']> | undefined
  let cDiscChain: ReturnType<ClientGlobals['Color']> | undefined
  let cDiscMuted: ReturnType<ClientGlobals['Color']> | undefined
  let cJoyDisc: ReturnType<ClientGlobals['Color']> | undefined
  let cJoyRingIdle: ReturnType<ClientGlobals['Color']> | undefined
  let cJoyRingActive: ReturnType<ClientGlobals['Color']> | undefined
  let cJoyGlowActive: ReturnType<ClientGlobals['Color']> | undefined
  let cJoyThumbIdle: ReturnType<ClientGlobals['Color']> | undefined
  let cJoyThumbActive: ReturnType<ClientGlobals['Color']> | undefined
  let cJoyThumbRingIdle: ReturnType<ClientGlobals['Color']> | undefined
  let cJoyThumbRingActive: ReturnType<ClientGlobals['Color']> | undefined
  let cTickIdle: ReturnType<ClientGlobals['Color']> | undefined
  let cTickActive: ReturnType<ClientGlobals['Color']> | undefined
  let cRingReady: ReturnType<ClientGlobals['Color']> | undefined
  let cRingChain: ReturnType<ClientGlobals['Color']> | undefined
  let cRingMuted: ReturnType<ClientGlobals['Color']> | undefined
  let cGlowGold: ReturnType<ClientGlobals['Color']> | undefined
  let cGlowAmber: ReturnType<ClientGlobals['Color']> | undefined
  let cGlowCyan: ReturnType<ClientGlobals['Color']> | undefined
  let cEditSelectRing: ReturnType<ClientGlobals['Color']> | undefined

  function clampVal(v: number, lo: number, hi: number): number {
    if (v < lo) return lo
    if (v > hi) return hi
    return v
  }

  function findSkillIndex(id: MobileSkillId): number {
    for (let i = 0; i < skillIds.length; i++) {
      if (skillIds[i] === id) return i
    }
    return -1
  }

  function getActiveJoyPose(): [number, number, number] {
    return editing
      ? [draftJoyCx, draftJoyCy, draftJoyScale]
      : [committedJoyCx, committedJoyCy, committedJoyScale]
  }

  function getActiveSkillPose(i: number): [number, number, number] {
    return editing
      ? [draftSkillCx[i], draftSkillCy[i], draftSkillScale[i]]
      : [committedSkillCx[i], committedSkillCy[i], committedSkillScale[i]]
  }

  function clampJoystickPose(cx: number, cy: number, scale: number): [number, number] {
    const half = JOY_OUTER_D * scale * 0.5
    const minCx = lastBottomLeftDockW + half + 8
    const maxCx = Math.max(minCx, lastViewW - lastSafeLeft - lastSafeRight - half - 8)
    const minCy = EDIT_TOP_CLEARANCE + half
    const maxCy = Math.max(minCy, CONFIG.SCREEN.HEIGHT - half - 10)
    return [clampVal(cx, minCx, maxCx), clampVal(cy, minCy, maxCy)]
  }

  function clampSkillPose(i: number, cx: number, cy: number, scale: number): [number, number] {
    const spec = MOBILE_SKILL_SPECS[i]
    const half = spec.size * scale * 0.5
    const minCx = CONFIG.SCREEN.WIDTH + lastSafeLeft + lastSafeRight - lastViewW + half + 8
    const maxCx = Math.max(minCx, CONFIG.SCREEN.WIDTH - half - 8)
    const minCy = EDIT_TOP_CLEARANCE + half
    const maxCy = Math.max(minCy, CONFIG.SCREEN.HEIGHT - half - 10)
    return [clampVal(cx, minCx, maxCx), clampVal(cy, minCy, maxCy)]
  }

  function setSkillLabelText(i: number, text: string): void {
    const label = skillLabels[i]
    if (!label) return
    if (lastSkillLabels[i] === text) return
    lastSkillLabels[i] = text
    label.text = text
  }

  function getEditTargetDisplayName(targetId: MobileEditTargetId): string {
    if (targetId === 'joystick') return '虚拟摇杆'
    const idx = findSkillIndex(targetId)
    if (idx < 0) return '按键'
    const spec = MOBILE_SKILL_SPECS[idx]
    return spec.defaultLabel
  }

  function getSelectedEditScale(): number {
    if (selectedEditId === 'joystick') return draftJoyScale
    const idx = findSkillIndex(selectedEditId)
    return idx >= 0 ? draftSkillScale[idx] : 1
  }

  function setJoystickVisuals(knobDx: number, knobDy: number, hasDir: boolean): void {
    const [jcx, jcy, jScale] = getActiveJoyPose()
    const showFull = joyActive || editing
    const thumbBase = showFull ? JOY_THUMB_D : 44
    const thumbD = Math.round(thumbBase * jScale)
    const outerD = Math.round(JOY_OUTER_D * jScale)
    const cx = jcx + knobDx
    const cy = jcy + knobDy
    setCirclePose(joyThumb, cx, cy, thumbD, hasDir ? 1.06 : 1)
    setCirclePose(joyThumbRing, cx, cy, thumbD + 2, hasDir ? 1.06 : 1)
    if (joyThumb) {
      const col = showFull ? cJoyThumbActive : cJoyThumbIdle
      if (col) joyThumb.SetTint(col)
    }
    if (joyThumbRing) {
      const col = showFull ? cJoyThumbRingActive : cJoyThumbRingIdle
      if (col) joyThumbRing.SetTint(col)
    }
    if (joyOuterRing) {
      const col = hasDir ? cJoyRingActive : cJoyRingIdle
      if (col) joyOuterRing.SetTint(col)
    }
    if (joyGlow) {
      joyGlow.SetActive(visibleMobile && !editing && hasDir)
      if (hasDir && cJoyGlowActive) joyGlow.SetTint(cJoyGlowActive)
    }
    if (joyArrow) {
      joyArrow.SetActive(visibleMobile && !editing && hasDir)
      if (hasDir) {
        const rad = Math.atan2(knobDy, knobDx)
        const deg = (rad * 180) / Math.PI + 90
        const ax = jcx + Math.cos(rad) * (outerD * 0.5)
        const ay = jcy + Math.sin(rad) * (outerD * 0.5)
        const arrowD = Math.round(20 * jScale)
        joyArrow.SetCenterPose(ax, ay, arrowD, arrowD, deg, 1)
      }
    }
    if (joyLeftTick) {
      const col = curLeft ? cTickActive : cTickIdle
      if (col) joyLeftTick.SetTint(col)
    }
    if (joyRightTick) {
      const col = curRight ? cTickActive : cTickIdle
      if (col) joyRightTick.SetTint(col)
    }
    if (joyDownTick) {
      const col = curDown ? cTickActive : cTickIdle
      if (col) joyDownTick.SetTint(col)
    }
    if (joyDownCaption && luaRef !== undefined) {
      joyDownCaption.fontColor = curDown
        ? luaRef.Color(92, 232, 255, 255)
        : luaRef.Color(200, 214, 236, 168)
    }
  }

  function applyMoveDelta(dx: number, dy: number): void {
    const [, , jScale] = getActiveJoyPose()
    const travelR = JOY_TRAVEL_R * jScale
    const dist = Math.sqrt(dx * dx + dy * dy)
    const ratio = dist > travelR && dist > 0 ? travelR / dist : 1
    const kdx = dx * ratio
    const kdy = dy * ratio
    const nextLeft = dx <= -JOY_DEAD_X
    const nextRight = dx >= JOY_DEAD_X
    const nextDown = dy >= JOY_DOWN_Y && dy >= Math.abs(dx) * JOY_DOWN_SLOPE

    curLeft = nextLeft
    curRight = nextRight
    curDown = nextDown
    actionsRef?.onTouchMoveState(nextLeft, nextRight, nextDown)
    setJoystickVisuals(kdx, kdy, dist >= 6)
  }

  function resetJoystick(): void {
    joyActive = false
    joyTouchId = undefined
    curLeft = false
    curRight = false
    curDown = false
    actionsRef?.onTouchMoveState(false, false, false)
    setJoystickExpanded(false)
    setJoystickVisuals(0, 0, false)
  }

  function applyJoystickLayout(): void {
    const [jcx, jcy, jScale] = getActiveJoyPose()
    const outerD = Math.round(JOY_OUTER_D * jScale)
    const innerD = Math.round(JOY_INNER_D * jScale)
    const tickD = Math.round(18 * jScale)
    const downTickD = Math.round(16 * jScale)
    const tickOff = Math.round(54 * jScale)
    const downTickOff = Math.round(55 * jScale)
    const captionOff = Math.round(79 * jScale)
    if (joyGlow)
      joyGlow.SetCenterPose(
        jcx,
        jcy,
        outerD + Math.round(38 * jScale),
        outerD + Math.round(38 * jScale),
        0,
        1
      )
    setCirclePose(joyDisc, jcx, jcy, outerD)
    setCirclePose(joyOuterRing, jcx, jcy, outerD)
    setCirclePose(joyInnerRing, jcx, jcy, innerD)
    if (joyLeftTick) joyLeftTick.SetCenterPose(jcx - tickOff, jcy, tickD, tickD, 0, 1)
    if (joyRightTick) joyRightTick.SetCenterPose(jcx + tickOff, jcy, tickD, tickD, 0, 1)
    if (joyDownTick) joyDownTick.SetCenterPose(jcx, jcy + downTickOff, downTickD, downTickD, 0, 1)
    if (joyDownCaption) setBoxRect(joyDownCaption, jcx - 42, jcy + captionOff, 84, 22)
    if (joyTouchArea) {
      if (editing) {
        const hitD = outerD + 24
        setBoxRect(joyTouchArea, jcx - hitD * 0.5, jcy - hitD * 0.5, hitD, hitD)
      } else {
        const touchW = Math.round(JOY_TOUCH_W * jScale)
        const touchH = Math.round(JOY_TOUCH_H * jScale)
        const rawTouchX = jcx - Math.round(JOY_CENTER_OFFSET_FROM_TOUCH * jScale)
        const touchX = Math.max(lastBottomLeftDockW + 4, rawTouchX)
        const touchY = jcy - touchH * 0.5
        setBoxRect(joyTouchArea, touchX, touchY, touchW, touchH)
      }
    }
    if (!joyActive) {
      setJoystickVisuals(0, 0, false)
    }
  }

  function applySkillLayout(i: number): void {
    if (i < 0 || i >= MOBILE_SKILL_SPECS.length) return
    const spec = MOBILE_SKILL_SPECS[i]
    const [cx, cy, scale] = getActiveSkillPose(i)
    const size = Math.round(spec.size * scale)
    const iconSize = Math.round(spec.iconSize * scale)
    const hitSize = size + Math.round(spec.hitPad * 2 * scale)
    const glow = skillGlows[i]
    const disc = skillDiscs[i]
    const ring = skillRings[i]
    const chargeRing = skillChargeRings[i]
    const icon = skillIcons[i]
    const label = skillLabels[i]
    const click = skillClicks[i]

    if (glow) glow.SetCenterPose(cx, cy, size * 1.28, size * 1.28, 0, 1)
    setCirclePose(disc, cx, cy, size)
    setCirclePose(ring, cx, cy, size)
    setCirclePose(chargeRing, cx, cy, size + 4)
    if (icon) icon.SetCenterPose(cx, cy - Math.round(9 * scale), iconSize, iconSize, 0, 1)
    if (label) {
      setBoxRect(label, cx - size * 0.5, cy + Math.floor(size * 0.14), size, 24)
      label.fontSize = Math.max(9, Math.round((spec.id === 'attack' ? 13 : 11) * scale))
    }
    if (click) {
      setBoxRect(click, cx - hitSize * 0.5, cy - hitSize * 0.5, hitSize, hitSize)
    }
  }

  function applyAllLayouts(): void {
    applyJoystickLayout()
    for (let i = 0; i < skillIds.length; i++) {
      applySkillLayout(i)
    }
  }

  function syncEditSelectionRing(): void {
    if (!editing) {
      if (editSelectRingLeft) editSelectRingLeft.SetActive(false)
      if (editSelectRingRight) editSelectRingRight.SetActive(false)
      return
    }
    if (selectedEditId === 'joystick') {
      const [jcx, jcy, jScale] = getActiveJoyPose()
      const ringD = Math.round(JOY_OUTER_D * jScale) + 18
      if (editSelectRingLeft) {
        setCirclePose(editSelectRingLeft, jcx, jcy, ringD)
        editSelectRingLeft.SetActive(true)
      }
      if (editSelectRingRight) editSelectRingRight.SetActive(false)
    } else {
      const idx = findSkillIndex(selectedEditId)
      if (idx >= 0) {
        const [cx, cy, scale] = getActiveSkillPose(idx)
        const ringD = Math.round(MOBILE_SKILL_SPECS[idx].size * scale) + 16
        if (editSelectRingRight) {
          setCirclePose(editSelectRingRight, cx, cy, ringD)
          editSelectRingRight.SetActive(true)
        }
      } else if (editSelectRingRight) {
        editSelectRingRight.SetActive(false)
      }
      if (editSelectRingLeft) editSelectRingLeft.SetActive(false)
    }
  }

  function syncEditToolbarText(): void {
    if (!editing) return
    const pct = Math.round(getSelectedEditScale() * 100)
    const name = getEditTargetDisplayName(selectedEditId)
    const sig = `${selectedEditId}|${pct}`
    if (sig === lastEditToolbarSig) return
    lastEditToolbarSig = sig
    if (editSelBox) {
      editSelBox.text = `当前选中: ${name}   |   大小 ${pct}%`
    }
  }

  function setEditToolbarVisible(active: boolean): void {
    if (editBarRim) editBarRim.SetActive(active)
    if (editBarBg) editBarBg.SetActive(active)
    if (editTitleBox) editTitleBox.SetActive(active)
    if (editSelBox) editSelBox.SetActive(active)
    if (editResetBg) editResetBg.SetActive(active)
    if (editResetClick) editResetClick.SetActive(active)
    if (editCancelBg) editCancelBg.SetActive(active)
    if (editCancelClick) editCancelClick.SetActive(active)
    if (editSaveBg) editSaveBg.SetActive(active)
    if (editSaveClick) editSaveClick.SetActive(active)
    if (editScaleDownBg) editScaleDownBg.SetActive(active)
    if (editScaleDownClick) editScaleDownClick.SetActive(active)
    if (editScaleResetBg) editScaleResetBg.SetActive(active)
    if (editScaleResetClick) editScaleResetClick.SetActive(active)
    if (editScaleUpBg) editScaleUpBg.SetActive(active)
    if (editScaleUpClick) editScaleUpClick.SetActive(active)
    if (!active) {
      lastEditToolbarSig = ''
      if (editSelectRingLeft) editSelectRingLeft.SetActive(false)
      if (editSelectRingRight) editSelectRingRight.SetActive(false)
    }
  }

  function copyCommittedToDraft(): void {
    draftJoyCx = committedJoyCx
    draftJoyCy = committedJoyCy
    draftJoyScale = committedJoyScale
    draftJoyCustomPos = committedJoyCustomPos
    for (let i = 0; i < MOBILE_SKILL_SPECS.length; i++) {
      draftSkillCx[i] = committedSkillCx[i]
      draftSkillCy[i] = committedSkillCy[i]
      draftSkillScale[i] = committedSkillScale[i]
    }
  }

  function commitDraftToLayout(): void {
    committedJoyCx = draftJoyCx
    committedJoyCy = draftJoyCy
    committedJoyScale = draftJoyScale
    committedJoyCustomPos = draftJoyCustomPos
    for (let i = 0; i < MOBILE_SKILL_SPECS.length; i++) {
      committedSkillCx[i] = draftSkillCx[i]
      committedSkillCy[i] = draftSkillCy[i]
      committedSkillScale[i] = draftSkillScale[i]
    }
  }

  function loadCommittedFromProfile(layout: MobileLayoutProfile): void {
    const defaultJoyCx =
      lastBottomLeftDockW + SAFE_AREA_CONFIG.MOBILE_JOY_DOCK_GAP + JOY_CENTER_OFFSET_FROM_TOUCH
    if (!layout.customized) {
      committedJoyCx = defaultJoyCx
      committedJoyCy = JOY_CY
      committedJoyScale = 1
      committedJoyCustomPos = false
      for (let i = 0; i < MOBILE_SKILL_SPECS.length; i++) {
        committedSkillCx[i] = MOBILE_SKILL_SPECS[i].cx
        committedSkillCy[i] = MOBILE_SKILL_SPECS[i].cy
        committedSkillScale[i] = 1
      }
    } else {
      committedJoyCustomPos = layout.joyCustomPos
      committedJoyScale = clampVal(layout.joy.scale, EDIT_SCALE_MIN, EDIT_SCALE_MAX)
      if (committedJoyCustomPos) {
        const [jcx, jcy] = clampJoystickPose(layout.joy.cx, layout.joy.cy, committedJoyScale)
        committedJoyCx = jcx
        committedJoyCy = jcy
      } else {
        committedJoyCx = defaultJoyCx
        committedJoyCy = JOY_CY
      }
      for (let i = 0; i < MOBILE_SKILL_SPECS.length; i++) {
        const spec = MOBILE_SKILL_SPECS[i]
        const pose = layout.skills[spec.id]
        const s = clampVal(pose.scale, EDIT_SCALE_MIN, EDIT_SCALE_MAX)
        const [cx, cy] = clampSkillPose(i, pose.cx, pose.cy, s)
        committedSkillCx[i] = cx
        committedSkillCy[i] = cy
        committedSkillScale[i] = s
      }
    }
    if (!editing) {
      copyCommittedToDraft()
      applyAllLayouts()
    }
  }

  function buildLayoutProfileFromCommitted(): MobileLayoutProfile {
    let isAllDefault =
      !committedJoyCustomPos &&
      Math.abs(committedJoyScale - 1) < 0.005 &&
      Math.abs(committedJoyCy - JOY_CY) < 1
    const skills: Partial<Record<MobileSkillId, MobileLayoutItemPose>> = {}
    for (let i = 0; i < MOBILE_SKILL_SPECS.length; i++) {
      const spec = MOBILE_SKILL_SPECS[i]
      const cx = Math.round(committedSkillCx[i])
      const cy = Math.round(committedSkillCy[i])
      const scale = Math.round(committedSkillScale[i] * 100) / 100
      skills[spec.id] = { cx, cy, scale }
      if (
        Math.abs(cx - spec.cx) >= 1 ||
        Math.abs(cy - spec.cy) >= 1 ||
        Math.abs(scale - 1) >= 0.005
      ) {
        isAllDefault = false
      }
    }
    if (isAllDefault) return createDefaultMobileLayoutProfile()
    return {
      customized: true,
      joyCustomPos: committedJoyCustomPos,
      joy: {
        cx: Math.round(committedJoyCx),
        cy: Math.round(committedJoyCy),
        scale: Math.round(committedJoyScale * 100) / 100
      },
      skills: skills as Record<MobileSkillId, MobileLayoutItemPose>
    }
  }

  function resetDraftToDefaults(): void {
    const defaultJoyCx =
      lastBottomLeftDockW + SAFE_AREA_CONFIG.MOBILE_JOY_DOCK_GAP + JOY_CENTER_OFFSET_FROM_TOUCH
    draftJoyCx = defaultJoyCx
    draftJoyCy = JOY_CY
    draftJoyScale = 1
    draftJoyCustomPos = false
    for (let i = 0; i < MOBILE_SKILL_SPECS.length; i++) {
      draftSkillCx[i] = MOBILE_SKILL_SPECS[i].cx
      draftSkillCy[i] = MOBILE_SKILL_SPECS[i].cy
      draftSkillScale[i] = 1
    }
    applyAllLayouts()
    syncEditSelectionRing()
    syncEditToolbarText()
    actionsRef?.onLayoutToast?.('已重置为默认布局（点击保存生效）')
  }

  function adjustSelectedScale(delta: number, resetOne = false): void {
    if (!editing) return
    if (selectedEditId === 'joystick') {
      const next = resetOne
        ? 1
        : Math.round(clampVal(draftJoyScale + delta, EDIT_SCALE_MIN, EDIT_SCALE_MAX) * 100) / 100
      draftJoyScale = next
      const [cx, cy] = clampJoystickPose(draftJoyCx, draftJoyCy, draftJoyScale)
      draftJoyCx = cx
      draftJoyCy = cy
      applyJoystickLayout()
    } else {
      const idx = findSkillIndex(selectedEditId)
      if (idx >= 0) {
        const next = resetOne
          ? 1
          : Math.round(
              clampVal(draftSkillScale[idx] + delta, EDIT_SCALE_MIN, EDIT_SCALE_MAX) * 100
            ) / 100
        draftSkillScale[idx] = next
        const [cx, cy] = clampSkillPose(idx, draftSkillCx[idx], draftSkillCy[idx], next)
        draftSkillCx[idx] = cx
        draftSkillCy[idx] = cy
        applySkillLayout(idx)
      }
    }
    syncEditSelectionRing()
    syncEditToolbarText()
  }

  function beginEditDrag(targetId: MobileEditTargetId, evt: CursorEventData): void {
    selectedEditId = targetId
    dragTargetId = targetId
    dragTouchId = evt.touchId
    const [ux, uy] = evt.GetUIPos()
    dragStartUx = ux
    dragStartUy = uy
    if (targetId === 'joystick') {
      dragOriginCx = draftJoyCx
      dragOriginCy = draftJoyCy
    } else {
      const idx = findSkillIndex(targetId)
      if (idx >= 0) {
        dragOriginCx = draftSkillCx[idx]
        dragOriginCy = draftSkillCy[idx]
      }
    }
    syncEditSelectionRing()
    syncEditToolbarText()
  }

  function updateEditDrag(targetId: MobileEditTargetId, evt: CursorEventData): void {
    if (dragTargetId !== targetId) return
    if (dragTouchId !== undefined && evt.touchId !== dragTouchId) return
    const [ux, uy] = evt.GetUIPos()
    const invScale = cachedUiScale > 0.05 ? 1 / cachedUiScale : 1
    const dx = (ux - dragStartUx) * invScale
    const dy = -(uy - dragStartUy) * invScale
    if (targetId === 'joystick') {
      const [cx, cy] = clampJoystickPose(dragOriginCx + dx, dragOriginCy + dy, draftJoyScale)
      draftJoyCx = cx
      draftJoyCy = cy
      draftJoyCustomPos = true
      applyJoystickLayout()
    } else {
      const idx = findSkillIndex(targetId)
      if (idx >= 0) {
        const [cx, cy] = clampSkillPose(
          idx,
          dragOriginCx + dx,
          dragOriginCy + dy,
          draftSkillScale[idx]
        )
        draftSkillCx[idx] = cx
        draftSkillCy[idx] = cy
        applySkillLayout(idx)
      }
    }
    syncEditSelectionRing()
  }

  function endEditDrag(targetId: MobileEditTargetId, evt: CursorEventData): void {
    if (dragTargetId !== targetId) return
    if (dragTouchId !== undefined && evt.touchId !== dragTouchId) return
    dragTargetId = undefined
    dragTouchId = undefined
  }

  function syncJoystickSafeArea(bottomLeftDockW: number): void {
    lastBottomLeftDockW = bottomLeftDockW
    if (editing) return
    if (committedJoyCustomPos) {
      const [clampedCx, clampedCy] = clampJoystickPose(
        committedJoyCx,
        committedJoyCy,
        committedJoyScale
      )
      if (
        Math.abs(clampedCx - committedJoyCx) >= 0.5 ||
        Math.abs(clampedCy - committedJoyCy) >= 0.5
      ) {
        committedJoyCx = clampedCx
        committedJoyCy = clampedCy
        applyJoystickLayout()
      }
      return
    }
    const touchX = bottomLeftDockW + SAFE_AREA_CONFIG.MOBILE_JOY_DOCK_GAP
    const nextCx = touchX + JOY_CENTER_OFFSET_FROM_TOUCH
    if (Math.abs(nextCx - committedJoyCx) < 0.5) return
    committedJoyCx = nextCx
    applyJoystickLayout()
  }

  function setSkillGroupVisible(active: boolean): void {
    for (let i = 0; i < skillIds.length; i++) {
      const disc = skillDiscs[i]
      const ring = skillRings[i]
      const chargeRing = skillChargeRings[i]
      const icon = skillIcons[i]
      const label = skillLabels[i]
      const click = skillClicks[i]
      const glow = skillGlows[i]
      if (disc) disc.SetActive(active)
      if (ring) ring.SetActive(false)
      if (chargeRing) chargeRing.SetActive(false)
      if (icon) icon.SetActive(active)
      if (label) label.SetActive(active)
      if (click) click.SetActive(active)
      if (!active && glow) glow.SetActive(false)
    }
  }

  function setJoystickExpanded(expanded: boolean): void {
    const show = visibleMobile && expanded
    if (joyDisc) joyDisc.SetActive(show)
    if (joyOuterRing) joyOuterRing.SetActive(false)
    if (joyInnerRing) joyInnerRing.SetActive(false)
    if (joyLeftTick) joyLeftTick.SetActive(show)
    if (joyRightTick) joyRightTick.SetActive(show)
    if (joyDownTick) joyDownTick.SetActive(show)
    if (joyDownCaption) joyDownCaption.SetActive(show)
    if (!show) {
      if (joyGlow) joyGlow.SetActive(false)
      if (joyArrow) joyArrow.SetActive(false)
    }
  }

  function setJoystickGroupVisible(active: boolean): void {
    setJoystickExpanded(active && (joyActive || editing))
    if (joyThumb) joyThumb.SetActive(active)
    if (joyThumbRing) joyThumbRing.SetActive(false)
    if (joyTouchArea) joyTouchArea.SetActive(active)
    if (!active) {
      if (joyGlow) joyGlow.SetActive(false)
      if (joyArrow) joyArrow.SetActive(false)
    }
  }

  return {
    init(
      lua,
      ui,
      bottomLeftRoot,
      bottomRightRoot,
      topCenterRoot,
      boxPrefabId,
      btnPrefabId,
      imagePrefabId,
      bindCursor,
      actions
    ): void {
      luaRef = lua
      actionsRef = actions
      const c = ui.colors
      cClear = c.clear

      // 参照原神移动端通透暗玻璃正圆风格：无圆角矩形、无边框、轻薄半透明底盘 + 白色图标
      cDiscIdle = lua.Color(28, 34, 44, 48)
      cDiscActive = lua.Color(74, 174, 224, 88)
      cDiscChain = lua.Color(214, 152, 54, 84)
      cDiscMuted = lua.Color(22, 26, 36, 36)
      cJoyDisc = lua.Color(24, 30, 40, 42)
      cJoyRingIdle = lua.Color(224, 236, 252, 118)
      cJoyRingActive = lua.Color(86, 226, 255, 212)
      cJoyGlowActive = lua.Color(68, 212, 255, 78)
      cTickIdle = lua.Color(220, 234, 250, 148)
      cTickActive = lua.Color(92, 234, 255, 255)
      const cJoyInnerRing = lua.Color(210, 228, 248, 46)
      cJoyThumbIdle = lua.Color(235, 242, 255, 36)
      cJoyThumbActive = lua.Color(235, 242, 255, 96)
      cJoyThumbRingIdle = lua.Color(240, 246, 255, 96)
      cJoyThumbRingActive = lua.Color(255, 255, 255, 186)
      cRingReady = lua.Color(255, 220, 84, 255)
      cRingChain = lua.Color(255, 176, 72, 248)
      cRingMuted = lua.Color(112, 126, 152, 140)
      cGlowGold = lua.Color(255, 212, 76, 148)
      cGlowAmber = lua.Color(255, 158, 56, 138)
      cGlowCyan = lua.Color(78, 222, 255, 140)
      cEditSelectRing = lua.Color(255, 226, 92, 255)

      // ---- 1. 左下角虚拟摇杆 ----
      joyGlow = ui.createSpriteIcon(
        bottomLeftRoot,
        imagePrefabId,
        boxPrefabId,
        'MobJoyGlow',
        UI_REF_CONSTANTS.GLOW_SOFT_ID,
        cJoyGlowActive,
        ''
      )
      if (joyGlow) {
        joyGlow.SetTint(cJoyGlowActive)
        joyGlow.SetCenterPose(JOY_CX, JOY_CY, JOY_OUTER_D + 38, JOY_OUTER_D + 38, 0, 1)
        joyGlow.SetActive(false)
      }

      joyDisc = ui.createSpriteIcon(
        bottomLeftRoot,
        imagePrefabId,
        boxPrefabId,
        'MobJoyDisc',
        UI_REF_CONSTANTS.SHAPE_CIRCLE_ID,
        cJoyDisc,
        ''
      )
      if (joyDisc) {
        joyDisc.SetTint(cJoyDisc)
        setCirclePose(joyDisc, JOY_CX, JOY_CY, JOY_OUTER_D)
        joyDisc.SetActive(false)
      }

      joyOuterRing = ui.createSpriteIcon(
        bottomLeftRoot,
        imagePrefabId,
        boxPrefabId,
        'MobJoyOuterRing',
        UI_REF_CONSTANTS.SHAPE_RING_ID,
        cJoyRingIdle,
        ''
      )
      if (joyOuterRing) {
        joyOuterRing.SetTint(cJoyRingIdle)
        setCirclePose(joyOuterRing, JOY_CX, JOY_CY, JOY_OUTER_D)
        joyOuterRing.SetActive(false)
      }

      joyInnerRing = ui.createSpriteIcon(
        bottomLeftRoot,
        imagePrefabId,
        boxPrefabId,
        'MobJoyInnerRing',
        UI_REF_CONSTANTS.SHAPE_RING_ID,
        cJoyInnerRing,
        ''
      )
      if (joyInnerRing) {
        joyInnerRing.SetTint(cJoyInnerRing)
        setCirclePose(joyInnerRing, JOY_CX, JOY_CY, JOY_INNER_D)
        joyInnerRing.SetActive(false)
      }

      joyLeftTick = ui.createSpriteIcon(
        bottomLeftRoot,
        imagePrefabId,
        boxPrefabId,
        'MobJoyLeftTick',
        UI_REF_CONSTANTS.ICON_CHEVRON_LEFT_ID,
        cTickIdle,
        '◀'
      )
      if (joyLeftTick) {
        joyLeftTick.SetTint(cTickIdle)
        joyLeftTick.SetCenterPose(JOY_CX - 54, JOY_CY, 18, 18, 0, 1)
        joyLeftTick.SetActive(false)
      }

      joyRightTick = ui.createSpriteIcon(
        bottomLeftRoot,
        imagePrefabId,
        boxPrefabId,
        'MobJoyRightTick',
        UI_REF_CONSTANTS.ICON_CHEVRON_RIGHT_ID,
        cTickIdle,
        '▶'
      )
      if (joyRightTick) {
        joyRightTick.SetTint(cTickIdle)
        joyRightTick.SetCenterPose(JOY_CX + 54, JOY_CY, 18, 18, 0, 1)
        joyRightTick.SetActive(false)
      }

      joyDownTick = ui.createSpriteIcon(
        bottomLeftRoot,
        imagePrefabId,
        boxPrefabId,
        'MobJoyDownTick',
        UI_REF_CONSTANTS.ICON_DROP_DOWN_ID,
        cTickIdle,
        '▼'
      )
      if (joyDownTick) {
        joyDownTick.SetTint(cTickIdle)
        joyDownTick.SetCenterPose(JOY_CX, JOY_CY + 55, 16, 16, 0, 1)
        joyDownTick.SetActive(false)
      }

      joyDownCaption = ui.findOrSpawnBox(bottomLeftRoot, boxPrefabId, {
        name: 'MobJoyDownCaption',
        x: JOY_CX - 42,
        y: JOY_CY + 79,
        w: 84,
        h: 22,
        bg: c.clear,
        fontSize: 11,
        fontColor: lua.Color(200, 214, 236, 168),
        hAlign: 'center',
        vAlign: 'middle',
        text: '下滑下穿'
      })
      if (joyDownCaption) joyDownCaption.SetActive(false)

      joyThumb = ui.createSpriteIcon(
        bottomLeftRoot,
        imagePrefabId,
        boxPrefabId,
        'MobJoyThumb',
        UI_REF_CONSTANTS.SHAPE_CIRCLE_ID,
        cJoyThumbIdle,
        ''
      )
      if (joyThumb) {
        joyThumb.SetTint(cJoyThumbIdle)
        setCirclePose(joyThumb, JOY_CX, JOY_CY, 44)
        joyThumb.SetActive(false)
      }

      joyThumbRing = ui.createSpriteIcon(
        bottomLeftRoot,
        imagePrefabId,
        boxPrefabId,
        'MobJoyThumbRing',
        UI_REF_CONSTANTS.SHAPE_RING_ID,
        cJoyThumbRingIdle,
        ''
      )
      if (joyThumbRing) {
        joyThumbRing.SetTint(cJoyThumbRingIdle)
        setCirclePose(joyThumbRing, JOY_CX, JOY_CY, 46)
        joyThumbRing.SetActive(false)
      }

      joyArrow = ui.createSpriteIcon(
        bottomLeftRoot,
        imagePrefabId,
        boxPrefabId,
        'MobJoyArrow',
        UI_REF_CONSTANTS.ICON_JUMP_UP_ID,
        cTickActive,
        '▲'
      )
      if (joyArrow) {
        joyArrow.SetTint(cTickActive)
        joyArrow.SetCenterPose(JOY_CX, JOY_CY - JOY_OUTER_D * 0.5, 20, 20, 0, 1)
        joyArrow.SetActive(false)
      }

      joyTouchArea = ui.findOrSpawnClickable(
        bottomLeftRoot,
        btnPrefabId,
        'MobJoyTouchArea',
        JOY_TOUCH_X,
        JOY_TOUCH_Y,
        JOY_TOUCH_W,
        JOY_TOUCH_H
      )
      if (joyTouchArea) {
        bindCursor(joyTouchArea, lua.Enum.CursorEventType.CursorDown, (evt: CursorEventData) => {
          if (editing) {
            beginEditDrag('joystick', evt)
            return
          }
          if (joyActive && joyTouchId !== undefined && evt.touchId !== joyTouchId) return
          joyActive = true
          joyTouchId = evt.touchId
          setJoystickExpanded(true)
          const [ux, uy] = evt.GetUIPos()
          pressFallbackX = ux
          pressFallbackY = uy
          applyMoveDelta(0, 0)
        })
        const onDragMove = (evt: CursorEventData): void => {
          if (editing) {
            updateEditDrag('joystick', evt)
            return
          }
          if (!joyActive) return
          if (joyTouchId !== undefined && evt.touchId !== joyTouchId) return
          const [ux, uy] = evt.GetUIPos()
          const [px, py] = evt.GetPressUIPos()
          const refX = px === 0 && py === 0 ? pressFallbackX : px
          const refY = px === 0 && py === 0 ? pressFallbackY : py
          const invScale = cachedUiScale > 0.05 ? 1 / cachedUiScale : 1
          applyMoveDelta((ux - refX) * invScale, -(uy - refY) * invScale)
        }
        bindCursor(joyTouchArea, lua.Enum.CursorEventType.CursorBeginDrag, onDragMove)
        bindCursor(joyTouchArea, lua.Enum.CursorEventType.CursorDrag, onDragMove)
        const onRelease = (evt: CursorEventData): void => {
          if (editing) {
            endEditDrag('joystick', evt)
            return
          }
          if (joyTouchId !== undefined && evt.touchId !== joyTouchId) return
          resetJoystick()
        }
        bindCursor(joyTouchArea, lua.Enum.CursorEventType.CursorUp, onRelease)
        bindCursor(joyTouchArea, lua.Enum.CursorEventType.CursorEndDrag, onRelease)
        joyTouchArea.SetActive(false)
      }

      // ---- 2. 右下角圆形弧列技能按钮（图2 风格） ----
      for (let i = 0; i < MOBILE_SKILL_SPECS.length; i++) {
        const spec = MOBILE_SKILL_SPECS[i]
        const idleRingColor = lua.Color(
          spec.ringColor[0],
          spec.ringColor[1],
          spec.ringColor[2],
          spec.ringColor[3]
        )

        const glow = ui.createSpriteIcon(
          bottomRightRoot,
          imagePrefabId,
          boxPrefabId,
          `MobSkillGlow_${spec.name}`,
          UI_REF_CONSTANTS.GLOW_SOFT_ID,
          cGlowCyan,
          ''
        )
        if (glow) {
          glow.SetTint(cGlowCyan)
          glow.SetCenterPose(spec.cx, spec.cy, spec.size * 1.28, spec.size * 1.28, 0, 1)
          glow.SetActive(false)
        }

        const disc = ui.createSpriteIcon(
          bottomRightRoot,
          imagePrefabId,
          boxPrefabId,
          `MobSkillDisc_${spec.name}`,
          UI_REF_CONSTANTS.SHAPE_CIRCLE_ID,
          cDiscIdle,
          ''
        )
        if (disc) {
          disc.SetTint(cDiscIdle)
          setCirclePose(disc, spec.cx, spec.cy, spec.size)
          disc.SetActive(false)
        }

        const ring = ui.createSpriteIcon(
          bottomRightRoot,
          imagePrefabId,
          boxPrefabId,
          `MobSkillRing_${spec.name}`,
          UI_REF_CONSTANTS.SHAPE_RING_ID,
          idleRingColor,
          ''
        )
        if (ring) {
          ring.SetTint(idleRingColor)
          setCirclePose(ring, spec.cx, spec.cy, spec.size)
          ring.SetActive(false)
        }

        let chargeRing: IconHandle | undefined = undefined
        if (spec.id === 'ult') {
          chargeRing = ui.createSpriteIcon(
            bottomRightRoot,
            imagePrefabId,
            boxPrefabId,
            'MobSkillUltChargeRing',
            UI_REF_CONSTANTS.SHAPE_RING_ID,
            cRingReady,
            ''
          )
          if (chargeRing) {
            chargeRing.SetTint(cRingReady)
            setCirclePose(chargeRing, spec.cx, spec.cy, spec.size + 4)
            chargeRing.SetFillRadial360?.(0)
            chargeRing.SetActive(false)
          }
        }

        const icon = ui.createSpriteIcon(
          bottomRightRoot,
          imagePrefabId,
          boxPrefabId,
          `MobSkillIcon_${spec.name}`,
          spec.iconId,
          c.white,
          spec.defaultLabel
        )
        if (icon) {
          icon.SetCenterPose(spec.cx, spec.cy - 9, spec.iconSize, spec.iconSize, 0, 1)
          icon.SetActive(false)
        }

        const label = ui.findOrSpawnBox(bottomRightRoot, boxPrefabId, {
          name: `MobSkillLabel_${spec.name}`,
          x: spec.cx - spec.size * 0.5,
          y: spec.cy + Math.floor(spec.size * 0.14),
          w: spec.size,
          h: 24,
          bg: c.clear,
          fontSize: spec.id === 'attack' ? 13 : 11,
          fontColor: c.white,
          hAlign: 'center',
          vAlign: 'middle',
          text: spec.defaultLabel
        })
        if (label) label.SetActive(false)

        const hitSize = spec.size + spec.hitPad * 2
        const click = ui.findOrSpawnClickable(
          bottomRightRoot,
          btnPrefabId,
          `MobSkillClick_${spec.name}`,
          spec.cx - hitSize * 0.5,
          spec.cy - hitSize * 0.5,
          hitSize,
          hitSize
        )
        if (click) {
          const specId = spec.id
          const onSkillDrag = (evt: CursorEventData): void => {
            if (editing) updateEditDrag(specId, evt)
          }
          bindCursor(click, lua.Enum.CursorEventType.CursorBeginDrag, onSkillDrag)
          bindCursor(click, lua.Enum.CursorEventType.CursorDrag, onSkillDrag)

          if (specId === 'attack') {
            bindCursor(click, lua.Enum.CursorEventType.CursorDown, (evt: CursorEventData) => {
              if (editing) {
                beginEditDrag(specId, evt)
                return
              }
              actions.onAttackDown()
            })
            bindCursor(click, lua.Enum.CursorEventType.CursorUp, (evt: CursorEventData) => {
              if (editing) endEditDrag(specId, evt)
            })
            bindCursor(click, lua.Enum.CursorEventType.CursorEndDrag, (evt: CursorEventData) => {
              if (editing) endEditDrag(specId, evt)
            })
          } else if (specId === 'jump') {
            bindCursor(click, lua.Enum.CursorEventType.CursorDown, (evt: CursorEventData) => {
              if (editing) {
                beginEditDrag(specId, evt)
                return
              }
              actions.onTouchJumpDown()
            })
            bindCursor(click, lua.Enum.CursorEventType.CursorUp, (evt: CursorEventData) => {
              if (editing) endEditDrag(specId, evt)
            })
            bindCursor(click, lua.Enum.CursorEventType.CursorEndDrag, (evt: CursorEventData) => {
              if (editing) endEditDrag(specId, evt)
            })
          } else if (specId === 'dodge') {
            bindCursor(click, lua.Enum.CursorEventType.CursorDown, (evt: CursorEventData) => {
              if (editing) {
                beginEditDrag(specId, evt)
                return
              }
              actions.onDodgeDown()
            })
            bindCursor(click, lua.Enum.CursorEventType.CursorUp, (evt: CursorEventData) => {
              if (editing) endEditDrag(specId, evt)
            })
            bindCursor(click, lua.Enum.CursorEventType.CursorEndDrag, (evt: CursorEventData) => {
              if (editing) endEditDrag(specId, evt)
            })
          } else if (specId === 'skill') {
            bindCursor(click, lua.Enum.CursorEventType.CursorDown, (evt: CursorEventData) => {
              if (editing) {
                beginEditDrag(specId, evt)
                return
              }
              actions.onSkillDown()
            })
            bindCursor(click, lua.Enum.CursorEventType.CursorUp, (evt: CursorEventData) => {
              if (editing) {
                endEditDrag(specId, evt)
                return
              }
              actions.onSkillUp()
            })
            bindCursor(click, lua.Enum.CursorEventType.CursorExit, () => {
              if (!editing) actions.onSkillUp()
            })
            bindCursor(click, lua.Enum.CursorEventType.CursorEndDrag, (evt: CursorEventData) => {
              if (editing) {
                endEditDrag(specId, evt)
                return
              }
              actions.onSkillUp()
            })
          } else {
            bindCursor(click, lua.Enum.CursorEventType.CursorDown, (evt: CursorEventData) => {
              if (editing) {
                beginEditDrag(specId, evt)
                return
              }
              actions.onUltDown()
            })
            bindCursor(click, lua.Enum.CursorEventType.CursorUp, (evt: CursorEventData) => {
              if (editing) endEditDrag(specId, evt)
            })
            bindCursor(click, lua.Enum.CursorEventType.CursorEndDrag, (evt: CursorEventData) => {
              if (editing) endEditDrag(specId, evt)
            })
          }
          click.SetActive(false)
        }

        skillIds.push(spec.id)
        skillGlows.push(glow)
        skillDiscs.push(disc)
        skillRings.push(ring)
        skillChargeRings.push(chargeRing)
        skillIcons.push(icon)
        skillLabels.push(label)
        skillClicks.push(click)
        skillIdleRingColors.push(idleRingColor)
        lastSkillLabels.push(spec.defaultLabel)
      }

      // ---- 2.5 移动端持握道具专属触发圆钮（仅持握道具时高亮浮现） ----
      mobItemGlow = ui.createSpriteIcon(
        bottomRightRoot,
        imagePrefabId,
        boxPrefabId,
        'MobItemGlow',
        UI_REF_CONSTANTS.SHAPE_CIRCLE_ID,
        cGlowGold,
        ''
      )
      mobItemGlow?.SetTint(cGlowGold)
      mobItemGlow?.SetCenterPose(942, 476, 98, 98, 0, 1)
      mobItemGlow?.SetActive(false)
      mobItemDisc = ui.createSpriteIcon(
        bottomRightRoot,
        imagePrefabId,
        boxPrefabId,
        'MobItemDisc',
        UI_REF_CONSTANTS.SHAPE_CIRCLE_ID,
        cDiscChain,
        ''
      )
      mobItemDisc?.SetTint(cDiscChain)
      mobItemDisc?.SetCenterPose(942, 476, 78, 78, 0, 1)
      mobItemDisc?.SetActive(false)
      mobItemRing = ui.createSpriteIcon(
        bottomRightRoot,
        imagePrefabId,
        boxPrefabId,
        'MobItemRing',
        UI_REF_CONSTANTS.SHAPE_RING_ID,
        cRingChain,
        ''
      )
      mobItemRing?.SetTint(cRingChain)
      mobItemRing?.SetCenterPose(942, 476, 78, 78, 0, 1)
      mobItemRing?.SetActive(false)
      mobItemLabel = ui.findOrSpawnBox(bottomRightRoot, boxPrefabId, {
        name: 'MobItemLabel',
        x: 902,
        y: 462,
        w: 80,
        h: 28,
        bg: lua.Color(0, 0, 0, 0),
        text: '道具',
        fontSize: 18,
        fontColor: lua.Color(255, 236, 150, 255),
        hAlign: 'center',
        vAlign: 'middle'
      })
      mobItemLabel?.SetActive(false)
      mobItemClick = ui.findOrSpawnClickable(
        bottomRightRoot,
        btnPrefabId,
        'MobItemClick',
        900,
        434,
        84,
        84
      )
      if (mobItemClick) {
        bindCursor(mobItemClick, lua.Enum.CursorEventType.CursorDown, () => {
          if (!editing) actionsRef?.onUseItemDown?.()
        })
        mobItemClick.SetActive(false)
      }

      // ---- 3. 自由拖拽编辑模式：选中高亮环 + 顶部紧凑控制条 ----
      editSelectRingLeft = ui.createSpriteIcon(
        bottomLeftRoot,
        imagePrefabId,
        boxPrefabId,
        'MobEditSelRingL',
        UI_REF_CONSTANTS.SHAPE_RING_ID,
        cEditSelectRing,
        ''
      )
      if (editSelectRingLeft) {
        editSelectRingLeft.SetTint(cEditSelectRing)
        editSelectRingLeft.SetActive(false)
      }

      editSelectRingRight = ui.createSpriteIcon(
        bottomRightRoot,
        imagePrefabId,
        boxPrefabId,
        'MobEditSelRingR',
        UI_REF_CONSTANTS.SHAPE_RING_ID,
        cEditSelectRing,
        ''
      )
      if (editSelectRingRight) {
        editSelectRingRight.SetTint(cEditSelectRing)
        editSelectRingRight.SetActive(false)
      }

      editBarRim = ui.findOrSpawnBox(topCenterRoot, boxPrefabId, {
        name: 'MobEditBarRim',
        x: 268,
        y: 8,
        w: 744,
        h: 102,
        bg: lua.Color(92, 212, 255, 224),
        fontSize: 12,
        fontColor: c.clear
      })
      if (editBarRim) {
        editBarRim.enableOutline = false
        editBarRim.SetActive(false)
      }

      editBarBg = ui.findOrSpawnBox(topCenterRoot, boxPrefabId, {
        name: 'MobEditBarBg',
        x: 270,
        y: 10,
        w: 740,
        h: 98,
        bg: lua.Color(14, 22, 38, 240),
        fontSize: 12,
        fontColor: c.clear
      })
      if (editBarBg) {
        editBarBg.enableOutline = false
        editBarBg.SetActive(false)
      }

      editTitleBox = ui.findOrSpawnBox(topCenterRoot, boxPrefabId, {
        name: 'MobEditTitle',
        x: 284,
        y: 16,
        w: 362,
        h: 34,
        bg: c.clear,
        fontSize: 16,
        fontColor: c.gold,
        hAlign: 'left',
        vAlign: 'middle',
        text: '✦ 触控布局编辑 · 拖拽摇杆或按键调整'
      })
      if (editTitleBox) editTitleBox.SetActive(false)

      editSelBox = ui.findOrSpawnBox(topCenterRoot, boxPrefabId, {
        name: 'MobEditSelInfo',
        x: 284,
        y: 58,
        w: 362,
        h: 34,
        bg: lua.Color(24, 38, 62, 220),
        fontSize: 15,
        fontColor: c.white,
        hAlign: 'center',
        vAlign: 'middle',
        text: '当前选中: 轻击   |   大小 100%'
      })
      if (editSelBox) editSelBox.SetActive(false)

      const spawnEditBtn = (
        namePrefix: string,
        x: number,
        y: number,
        w: number,
        h: number,
        bgCol: ReturnType<ClientGlobals['Color']>,
        text: string,
        onClick: (this: void) => void,
        onCreated: (
          this: void,
          bg: ClientUITextBoxControl | undefined,
          clk: ClickableControl | undefined
        ) => void
      ): void => {
        const bg = ui.findOrSpawnBox(topCenterRoot, boxPrefabId, {
          name: `${namePrefix}Bg`,
          x,
          y,
          w,
          h,
          bg: bgCol,
          fontSize: 15,
          fontColor: c.white,
          hAlign: 'center',
          vAlign: 'middle',
          text
        })
        if (bg) bg.SetActive(false)
        const clk = ui.findOrSpawnClickable(
          topCenterRoot,
          btnPrefabId,
          `${namePrefix}Click`,
          x,
          y,
          w,
          h
        )
        if (clk) {
          bindCursor(clk, lua.Enum.CursorEventType.CursorClick, () => {
            onClick()
          })
          clk.SetActive(false)
        }
        onCreated(bg, clk)
      }

      spawnEditBtn(
        'MobEditReset',
        656,
        16,
        112,
        34,
        lua.Color(98, 52, 32, 246),
        '恢复默认',
        () => {
          resetDraftToDefaults()
        },
        (bg, clk) => {
          editResetBg = bg
          editResetClick = clk
        }
      )
      spawnEditBtn(
        'MobEditCancel',
        778,
        16,
        100,
        34,
        lua.Color(48, 60, 82, 246),
        '取消',
        () => {
          copyCommittedToDraft()
          actions.onCloseLayoutEdit()
        },
        (bg, clk) => {
          editCancelBg = bg
          editCancelClick = clk
        }
      )
      spawnEditBtn(
        'MobEditSave',
        888,
        16,
        108,
        34,
        lua.Color(26, 118, 92, 248),
        '✓ 保存',
        () => {
          commitDraftToLayout()
          actions.onSaveLayout?.(buildLayoutProfileFromCommitted())
          actions.onLayoutToast?.('✦ 触控布局已保存（按当前英雄独立存储）')
          actions.onCloseLayoutEdit()
        },
        (bg, clk) => {
          editSaveBg = bg
          editSaveClick = clk
        }
      )
      spawnEditBtn(
        'MobEditScaleDown',
        656,
        58,
        104,
        34,
        lua.Color(34, 58, 92, 246),
        '- 缩小',
        () => {
          adjustSelectedScale(-EDIT_SCALE_STEP)
        },
        (bg, clk) => {
          editScaleDownBg = bg
          editScaleDownClick = clk
        }
      )
      spawnEditBtn(
        'MobEditScaleOne',
        770,
        58,
        106,
        34,
        lua.Color(42, 66, 98, 246),
        '100%',
        () => {
          adjustSelectedScale(0, true)
        },
        (bg, clk) => {
          editScaleResetBg = bg
          editScaleResetClick = clk
        }
      )
      spawnEditBtn(
        'MobEditScaleUp',
        886,
        58,
        110,
        34,
        lua.Color(34, 86, 118, 246),
        '+ 放大',
        () => {
          adjustSelectedScale(EDIT_SCALE_STEP)
        },
        (bg, clk) => {
          editScaleUpBg = bg
          editScaleUpClick = clk
        }
      )
    },

    resetJoystick,

    render(world, isMobile, modalOpen, heroHud, inUlt, spReady, spRatio): void {
      if (luaRef !== undefined) {
        const [cw] = luaRef.game.GetUICanvasSize()
        if (cw > 0 && world.viewW > 0) {
          cachedUiScale = cw / world.viewW
        }
      }

      const safeInsets = getSafeInsets(world.viewW, world.viewH, isMobile, world.showChatNotice)
      lastViewW = world.viewW > 0 ? world.viewW : CONFIG.SCREEN.WIDTH
      lastSafeLeft = safeInsets.left
      lastSafeRight = safeInsets.right
      if (isMobile) {
        syncJoystickSafeArea(safeInsets.bottomLeftDockW)
      }

      if (world.mobileLayoutVersion !== lastSyncedLayoutVersion) {
        lastSyncedLayoutVersion = world.mobileLayoutVersion
        loadCommittedFromProfile(world.mobileLayout)
      }

      const wantEditing = isMobile && world.mobileLayoutEditOpen
      if (wantEditing !== editing) {
        editing = wantEditing
        dragTargetId = undefined
        dragTouchId = undefined
        if (editing) {
          copyCommittedToDraft()
          resetJoystick()
          visibleMobile = true
          setJoystickGroupVisible(true)
          setSkillGroupVisible(true)
          applyAllLayouts()
          setEditToolbarVisible(true)
          syncEditSelectionRing()
          syncEditToolbarText()
          for (let i = 0; i < skillIds.length; i++) {
            const id = skillIds[i]
            const spec = MOBILE_SKILL_SPECS[i]
            const disc = skillDiscs[i]
            const ring = skillRings[i]
            const icon = skillIcons[i]
            const label = skillLabels[i]
            const click = skillClicks[i]
            const glow = skillGlows[i]
            const chargeRing = skillChargeRings[i]

            const editLabel =
              id === 'attack'
                ? heroHud.attackTitle
                : id === 'skill'
                  ? heroHud.skillTitle
                  : id === 'ult'
                    ? heroHud.ultTitle
                    : id === 'dodge'
                      ? heroHud.dodgeTitle
                      : spec.defaultLabel

            if (disc) {
              disc.SetActive(true)
              if (cDiscIdle) disc.SetTint(cDiscIdle)
            }
            if (ring) ring.SetActive(false)
            if (icon) {
              icon.SetActive(true)
              if (cClear !== undefined) icon.SetSprite(spec.iconId, cClear, editLabel)
            }
            if (label) label.SetActive(true)
            if (click) click.SetActive(true)
            if (glow) glow.SetActive(false)
            if (chargeRing) chargeRing.SetActive(false)
            setSkillLabelText(i, editLabel)
          }
        } else {
          setEditToolbarVisible(false)
          copyCommittedToDraft()
          applyAllLayouts()
          setJoystickGroupVisible(visibleMobile)
        }
      }

      if (editing) {
        syncEditToolbarText()
        return
      }

      const nextVisible = isMobile && !modalOpen
      if (nextVisible !== visibleMobile) {
        visibleMobile = nextVisible
        setJoystickGroupVisible(nextVisible)
        setSkillGroupVisible(nextVisible)
        if (!nextVisible) {
          resetJoystick()
        }
      }

      if (nextVisible) {
        for (let i = 0; i < skillIds.length; i++) {
          const id = skillIds[i]
          const glow = skillGlows[i]
          const disc = skillDiscs[i]
          const ring = skillRings[i]
          const chargeRing = skillChargeRings[i]
          const idleRingColor = skillIdleRingColors[i]
          if (id === 'attack') {
            if (disc) {
              const dCol = heroHud.inAttack ? cDiscActive : cDiscIdle
              if (dCol) disc.SetTint(dCol)
            }
            if (ring) {
              const rCol = heroHud.inAttack ? cRingReady : idleRingColor
              if (rCol) ring.SetTint(rCol)
            }
            if (glow) {
              glow.SetActive(heroHud.inAttack)
              if (heroHud.inAttack && cGlowCyan) glow.SetTint(cGlowCyan)
            }
            setSkillLabelText(i, heroHud.attackTitle)
          } else if (id === 'jump') {
            const airborne = !world.player.grounded
            if (disc) {
              const dCol = airborne ? cDiscActive : cDiscIdle
              if (dCol) disc.SetTint(dCol)
            }
            if (ring) {
              const rCol = airborne ? cRingReady : idleRingColor
              if (rCol) ring.SetTint(rCol)
            }
            if (glow) {
              glow.SetActive(airborne && world.player.jumpsLeft > 0)
              if (cGlowCyan) glow.SetTint(cGlowCyan)
            }
          } else if (id === 'dodge') {
            const p = world.player
            const lowSt = p.stamina < STAMINA_CONFIG.DODGE_COST || p.dodgeCd > 0.05
            if (disc) {
              const dCol = heroHud.inDodge ? cDiscActive : lowSt ? cDiscMuted : cDiscIdle
              if (dCol) disc.SetTint(dCol)
            }
            if (ring) {
              const rCol = heroHud.inDodge ? cRingReady : lowSt ? cRingMuted : idleRingColor
              if (rCol) ring.SetTint(rCol)
            }
            if (glow) {
              glow.SetActive(heroHud.inDodge)
              if (heroHud.inDodge && cGlowCyan) glow.SetTint(cGlowCyan)
            }
            const dText =
              p.dodgeCd > 0.05
                ? `${p.dodgeCd.toFixed(1)}s`
                : p.stamina < STAMINA_CONFIG.DODGE_COST
                  ? `${Math.floor(p.stamina)}`
                  : heroHud.dodgeTitle
            setSkillLabelText(i, dText)
          } else if (id === 'skill') {
            const onCd = heroHud.skillCd > 0.05 && !heroHud.inSkill
            const lit = heroHud.inSkill || heroHud.skillHighlighted === true
            if (disc) {
              const dCol = heroHud.inSkill
                ? cDiscActive
                : heroHud.skillHighlighted === true
                  ? cDiscChain
                  : onCd
                    ? cDiscMuted
                    : cDiscIdle
              if (dCol) disc.SetTint(dCol)
            }
            if (ring) {
              const rCol = lit ? cRingChain : onCd ? cRingMuted : idleRingColor
              if (rCol) ring.SetTint(rCol)
            }
            if (glow) {
              glow.SetActive(lit)
              if (lit && cGlowAmber) glow.SetTint(cGlowAmber)
            }
            const sText =
              heroHud.skillCd > 0.05
                ? `${heroHud.skillCd.toFixed(1)}s`
                : (heroHud.skillBadge ?? heroHud.skillTitle)
            setSkillLabelText(i, sText)
          } else {
            const ultReady = spReady
            if (disc) {
              const dCol = inUlt ? cDiscActive : ultReady ? cDiscChain : cDiscMuted
              if (dCol) disc.SetTint(dCol)
            }
            if (ring) {
              const rCol = ultReady || inUlt ? cRingReady : cRingMuted
              if (rCol) ring.SetTint(rCol)
            }
            if (chargeRing) {
              chargeRing.SetActive(spRatio > 0.01)
              if (spRatio > 0.01 && Math.abs(spRatio - lastSpRatio) >= 0.01) {
                lastSpRatio = spRatio
                chargeRing.SetFillRadial360?.(spRatio)
              }
            }
            if (glow) {
              glow.SetActive(ultReady || inUlt)
              if ((ultReady || inUlt) && cGlowGold) glow.SetTint(cGlowGold)
            }
            setSkillLabelText(i, ultReady ? heroHud.ultTitle : `${Math.floor(world.player.sp)}%`)
          }
        }
      }

      let mobHeldOrb: SmashOrbKind | '' = ''
      if (nextVisible && isArenaBattleMapId(world.currentMap.id)) {
        for (let fi = 0; fi < world.smash.fighters.length; fi++) {
          const f = world.smash.fighters[fi]
          if (f.isPlayer && f.alive) {
            mobHeldOrb = f.heldOrb
            break
          }
        }
      }
      const nextItemSig = `${nextVisible ? 1 : 0}|${mobHeldOrb}`
      if (nextItemSig !== lastMobItemSig) {
        lastMobItemSig = nextItemSig
        const showItemBtn = nextVisible && mobHeldOrb !== ''
        mobItemGlow?.SetActive(showItemBtn)
        mobItemDisc?.SetActive(showItemBtn)
        mobItemRing?.SetActive(showItemBtn)
        mobItemLabel?.SetActive(showItemBtn)
        mobItemClick?.SetActive(showItemBtn)
        if (showItemBtn && mobItemLabel !== undefined && mobHeldOrb !== '') {
          mobItemLabel.text = getSmashOrbShortVerb(mobHeldOrb)
        }
      }
    }
  }
}
