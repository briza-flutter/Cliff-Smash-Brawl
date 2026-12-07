import type { ClientGlobals, KeyEventType } from 'genshin-ts/runtime/lua'

import type { ControlMode, InputDeviceKind } from '../world/types'

export type BindableActionId =
  'attack' | 'skill' | 'ult' | 'dodge' | 'jump' | 'interact' | 'charPanel' | 'toggleMode'

export type KeyCodeId =
  | 'KeyboardNormalAttackKey'
  | 'KeyboardSprintKey'
  | 'KeyboardJumpKey'
  | 'KeyboardInteractKey'
  | 'KeyboardCharacterSkill1Key'
  | 'KeyboardCharacterSkill2Key'
  | 'KeyboardCharacterSkill3Key'
  | 'KeyboardCharacterSkill4Key'
  | 'KeyboardDropKey'
  | 'KeyboardOpenShortcutWheelKey'
  | 'KeyboardSwitchToWalkOrRunKey'
  | 'KeyboardCraftspersonKey1'
  | 'KeyboardCraftspersonKey2'
  | 'KeyboardCraftspersonKey3'
  | 'KeyboardCraftspersonKey4'
  | 'KeyboardCraftspersonKey5'
  | 'KeyboardCraftspersonKey6'
  | 'KeyboardCraftspersonKey7'
  | 'KeyboardCraftspersonKey8'
  | 'KeyboardCraftspersonKey9'
  | 'KeyboardCraftspersonKey10'
  | 'KeyboardCraftspersonKey11'
  | 'KeyboardCraftspersonKey12'
  | 'KeyboardCraftspersonKey13'
  | 'KeyboardCraftspersonKey14'
  | 'KeyboardCraftspersonKey15'
  | 'KeyboardCraftspersonKey16'
  | 'KeyboardCraftspersonKey17'
  | 'KeyboardCraftspersonKey18'
  | 'KeyboardCraftspersonKey19'
  | 'KeyboardCraftspersonKey20'
  | 'KeyboardCraftspersonKey21'
  | 'KeyboardCraftspersonKey22'
  | 'KeyboardCraftspersonKey23'
  | 'KeyboardCraftspersonKey24'
  | 'KeyboardCraftspersonKey25'
  | 'KeyboardCraftspersonKey26'
  | 'KeyboardCraftspersonKey27'
  | 'KeyboardCraftspersonKey28'
  | 'KeyboardCraftspersonKey29'
  | 'KeyboardCraftspersonKey30'
  | 'KeyboardCraftspersonKey31'
  | 'KeyboardCraftspersonKey32'
  | 'KeyboardCraftspersonKey33'
  | 'KeyboardCraftspersonKey34'
  | 'KeyboardCraftspersonKey35'
  | 'KeyboardCraftspersonKey36'
  | 'KeyboardCraftspersonKey37'
  | 'KeyboardCraftspersonKey38'
  | 'KeyboardCraftspersonKey39'
  | 'KeyboardCraftspersonKey40'
  | 'KeyboardCraftspersonKey41'
  | 'KeyboardCraftspersonKey42'
  | 'KeyboardCraftspersonKey43'

export type KeybindingMap = Record<BindableActionId, KeyCodeId>
export type KeybindingProfileSet = Record<ControlMode, KeybindingMap>

export interface BindableActionMeta {
  readonly id: BindableActionId
  readonly label: string
}

export const BINDABLE_ACTIONS: ReadonlyArray<BindableActionMeta> = [
  { id: 'attack', label: '普通攻击' },
  { id: 'skill', label: '元素战技 E' },
  { id: 'ult', label: '元素爆发 Q' },
  { id: 'dodge', label: '冲刺 / 闪避' },
  { id: 'jump', label: '跳跃' },
  { id: 'interact', label: '交互 / 道具' },
  { id: 'charPanel', label: '角色信息' },
  { id: 'toggleMode', label: '切换模式' }
]

export const CANDIDATE_KEY_CODES: ReadonlyArray<KeyCodeId> = [
  'KeyboardNormalAttackKey',
  'KeyboardSprintKey',
  'KeyboardJumpKey',
  'KeyboardInteractKey',
  'KeyboardCharacterSkill1Key',
  'KeyboardCharacterSkill2Key',
  'KeyboardCharacterSkill3Key',
  'KeyboardCharacterSkill4Key',
  'KeyboardDropKey',
  'KeyboardOpenShortcutWheelKey',
  'KeyboardSwitchToWalkOrRunKey',
  'KeyboardCraftspersonKey1',
  'KeyboardCraftspersonKey2',
  'KeyboardCraftspersonKey3',
  'KeyboardCraftspersonKey4',
  'KeyboardCraftspersonKey5',
  'KeyboardCraftspersonKey6',
  'KeyboardCraftspersonKey7',
  'KeyboardCraftspersonKey8',
  'KeyboardCraftspersonKey9',
  'KeyboardCraftspersonKey10',
  'KeyboardCraftspersonKey11',
  'KeyboardCraftspersonKey12',
  'KeyboardCraftspersonKey13',
  'KeyboardCraftspersonKey14',
  'KeyboardCraftspersonKey15',
  'KeyboardCraftspersonKey16',
  'KeyboardCraftspersonKey17',
  'KeyboardCraftspersonKey18',
  'KeyboardCraftspersonKey19',
  'KeyboardCraftspersonKey20',
  'KeyboardCraftspersonKey21',
  'KeyboardCraftspersonKey22',
  'KeyboardCraftspersonKey23',
  'KeyboardCraftspersonKey24',
  'KeyboardCraftspersonKey25',
  'KeyboardCraftspersonKey26',
  'KeyboardCraftspersonKey27',
  'KeyboardCraftspersonKey28',
  'KeyboardCraftspersonKey29',
  'KeyboardCraftspersonKey30',
  'KeyboardCraftspersonKey31',
  'KeyboardCraftspersonKey32',
  'KeyboardCraftspersonKey33',
  'KeyboardCraftspersonKey34',
  'KeyboardCraftspersonKey35',
  'KeyboardCraftspersonKey36',
  'KeyboardCraftspersonKey37',
  'KeyboardCraftspersonKey38',
  'KeyboardCraftspersonKey39',
  'KeyboardCraftspersonKey40',
  'KeyboardCraftspersonKey41',
  'KeyboardCraftspersonKey42',
  'KeyboardCraftspersonKey43'
]

const KEY_LABELS: Partial<Record<KeyCodeId, string>> = {
  KeyboardNormalAttackKey: '左键',
  KeyboardSprintKey: '右/Shift',
  KeyboardJumpKey: 'Space',
  KeyboardInteractKey: 'F',
  KeyboardCharacterSkill1Key: 'E',
  KeyboardCharacterSkill2Key: 'Q',
  KeyboardCharacterSkill3Key: 'R',
  KeyboardCharacterSkill4Key: 'T',
  KeyboardDropKey: '丢弃',
  KeyboardOpenShortcutWheelKey: 'Tab',
  KeyboardSwitchToWalkOrRunKey: 'Ctrl',
  KeyboardCraftspersonKey1: '1',
  KeyboardCraftspersonKey2: '2',
  KeyboardCraftspersonKey3: '3',
  KeyboardCraftspersonKey4: '4',
  KeyboardCraftspersonKey11: 'U',
  KeyboardCraftspersonKey12: 'Z',
  KeyboardCraftspersonKey14: 'G',
  KeyboardCraftspersonKey19: 'J',
  KeyboardCraftspersonKey20: 'K',
  KeyboardCraftspersonKey21: 'L',
  KeyboardCraftspersonKey22: 'V'
}

const KEY_SHORT_LABELS: Partial<Record<KeyCodeId, string>> = {
  KeyboardNormalAttackKey: '左',
  KeyboardSprintKey: '右',
  KeyboardJumpKey: '空',
  KeyboardInteractKey: 'F',
  KeyboardCharacterSkill1Key: 'E',
  KeyboardCharacterSkill2Key: 'Q',
  KeyboardCharacterSkill3Key: 'R',
  KeyboardCharacterSkill4Key: 'T',
  KeyboardDropKey: '丢',
  KeyboardOpenShortcutWheelKey: 'Tab',
  KeyboardSwitchToWalkOrRunKey: 'Ctrl',
  KeyboardCraftspersonKey1: '1',
  KeyboardCraftspersonKey2: '2',
  KeyboardCraftspersonKey3: '3',
  KeyboardCraftspersonKey4: '4',
  KeyboardCraftspersonKey11: 'U',
  KeyboardCraftspersonKey12: 'Z',
  KeyboardCraftspersonKey14: 'G',
  KeyboardCraftspersonKey19: 'J',
  KeyboardCraftspersonKey20: 'K',
  KeyboardCraftspersonKey21: 'L',
  KeyboardCraftspersonKey22: 'V'
}

export function getKeyLabel(keyId: KeyCodeId): string {
  const known = KEY_LABELS[keyId]
  if (known !== undefined) return known
  const prefix = 'KeyboardCraftspersonKey'
  if (keyId.startsWith(prefix)) {
    return `按键${keyId.slice(prefix.length)}`
  }
  return keyId
}

export function getKeyShortLabel(keyId: KeyCodeId): string {
  const known = KEY_SHORT_LABELS[keyId]
  if (known !== undefined) return known
  const prefix = 'KeyboardCraftspersonKey'
  if (keyId.startsWith(prefix)) {
    return `K${keyId.slice(prefix.length)}`
  }
  return getKeyLabel(keyId)
}

export function getActionLabel(actionId: BindableActionId): string {
  for (let i = 0; i < BINDABLE_ACTIONS.length; i++) {
    if (BINDABLE_ACTIONS[i].id === actionId) return BINDABLE_ACTIONS[i].label
  }
  return actionId
}

export function createDefaultKeybindingsForMode(mode: ControlMode): KeybindingMap {
  if (mode === 'keyboard') {
    return {
      attack: 'KeyboardCraftspersonKey19',
      skill: 'KeyboardCraftspersonKey20',
      dodge: 'KeyboardCraftspersonKey21',
      ult: 'KeyboardCraftspersonKey11',
      jump: 'KeyboardJumpKey',
      interact: 'KeyboardInteractKey',
      charPanel: 'KeyboardCraftspersonKey22',
      toggleMode: 'KeyboardCraftspersonKey12'
    }
  }
  return {
    attack: 'KeyboardNormalAttackKey',
    skill: 'KeyboardCharacterSkill1Key',
    ult: 'KeyboardCharacterSkill2Key',
    dodge: 'KeyboardSprintKey',
    jump: 'KeyboardJumpKey',
    interact: 'KeyboardInteractKey',
    charPanel: 'KeyboardCraftspersonKey22',
    toggleMode: 'KeyboardCraftspersonKey12'
  }
}

export function createDefaultKeybindings(): KeybindingProfileSet {
  return {
    kbm: createDefaultKeybindingsForMode('kbm'),
    keyboard: createDefaultKeybindingsForMode('keyboard')
  }
}

export function findBoundAction(
  map: KeybindingMap,
  keyId: KeyCodeId
): BindableActionId | undefined {
  for (let i = 0; i < BINDABLE_ACTIONS.length; i++) {
    const id = BINDABLE_ACTIONS[i].id
    if (map[id] === keyId) return id
  }
  return undefined
}

export function formatCombatBindingSummary(map: KeybindingMap): string {
  return `${getKeyShortLabel(map.attack)}/${getKeyShortLabel(map.skill)}/${getKeyShortLabel(map.ult)}/${getKeyShortLabel(map.dodge)}`
}

const CONTROLLER_SHORT_LABELS: Record<BindableActionId, string> = {
  attack: '攻',
  skill: 'E技',
  ult: 'Q爆',
  dodge: '闪',
  jump: '跳',
  interact: '交互/确认',
  charPanel: '技3',
  toggleMode: '模式'
}

export interface ActionHintWorldLike {
  readonly inputDevice: InputDeviceKind
  readonly controlMode: ControlMode
  readonly keybindings: KeybindingProfileSet
}

export function getDeviceActionHint(
  inputDevice: InputDeviceKind,
  controlMode: ControlMode,
  keybindings: KeybindingProfileSet,
  action: BindableActionId,
  mobileText = '点击',
  short = true
): string {
  if (inputDevice === 'mobile') return mobileText
  if (inputDevice === 'controller') return CONTROLLER_SHORT_LABELS[action]
  const keyId = keybindings[controlMode][action]
  return short ? getKeyShortLabel(keyId) : getKeyLabel(keyId)
}

export function getWorldActionHint(
  world: ActionHintWorldLike,
  action: BindableActionId,
  mobileText = '点击',
  short = true
): string {
  return getDeviceActionHint(
    world.inputDevice,
    world.controlMode,
    world.keybindings,
    action,
    mobileText,
    short
  )
}

export function getWorldConfirmHint(world: ActionHintWorldLike, mobileText = '点击'): string {
  if (world.inputDevice === 'mobile') return mobileText
  if (world.inputDevice === 'controller') return '确认'
  return getKeyLabel(world.keybindings[world.controlMode].interact)
}

export function resolveKeyEventPair(
  keyEnum: ClientGlobals['Enum']['KeyEventType'],
  keyId: KeyCodeId
): { down: KeyEventType; up: KeyEventType } | undefined {
  const table = keyEnum as unknown as Record<string, KeyEventType | undefined>
  const down = table[`${keyId}Down`]
  const up = table[`${keyId}Up`]
  if (down === undefined || up === undefined) return undefined
  return { down, up }
}
