/**
 * 冒险岛风 2D RPG - 严格隔离的双模式键鼠/全键盘输入 + 手柄原生按键绑定
 *
 * 按 Z（奇匠按键12）切换 PC 操作模式（world.controlMode: 'kbm' <-> 'keyboard'），两套专属键位严格隔离：
 * - PC 共用：A/D 左右移动（弹窗内切换选项），S 下穿平台/列表下移，Space 跳跃，
 *           F 交互（弹窗/面板内统一作为「确认/执行」），V（奇匠按键22）开关角色信息（引擎未开放 C 键），
 *           G（奇匠按键14）开关深渊祝福总览（非数字键），Z（奇匠按键12）切换操作模式；关闭弹窗请点击右上 [✕] 或弹窗外暗色遮罩
 * - 模式 1（键鼠 kbm，默认）：鼠标左键=轻击，冲刺键(鼠标右键/左Shift)=重击，E=滑步，Q=大招
 * - 模式 2（经典右手全键盘 keyboard）：J=轻击，K=重击，L=滑步，U=大招
 * - 手柄端（Controller / MobileController）：普攻=轻击，冲刺=重击，技能1=闪避，技能2=大招，
 *   技能3=角色面板，技能4=深渊祝福总览，跳跃=跳跃/确认，交互=F交互，菜单确认/返回=弹窗确认/关闭（左摇杆在主循环读取）
 */

import type { ClientGlobals, KeyEventType } from 'genshin-ts/runtime/lua'

import type { ControlMode, InputSnapshot, MapleWorld } from '../world'
import {
  CANDIDATE_KEY_CODES,
  findBoundAction,
  resolveKeyEventPair,
  type BindableActionId,
  type KeyCodeId
} from './keybindings'

export type KeyBinder = (
  this: void,
  event: KeyEventType,
  callback: (this: void) => boolean | void
) => void

/**
 * 绑定客户端严格隔离的双模式输入（键鼠 / 经典右手全键盘）到逻辑层状态与界面交互。
 */
export function bindMapleInput(
  keyEnum: ClientGlobals['Enum']['KeyEventType'],
  bindKey: KeyBinder,
  input: InputSnapshot,
  world: MapleWorld,
  isPointerOverHud?: (this: void) => boolean
): void {
  const bindEdgeAction = (
    downEvent: KeyEventType,
    upEvent: KeyEventType,
    handler: (this: void) => boolean | void,
    mode?: ControlMode,
    upHandler?: (this: void) => boolean | void
  ): void => {
    let held = false
    bindKey(downEvent, () => {
      if (mode !== undefined && world.controlMode !== mode) return false
      if (held) return true
      const handled = handler()
      if (handled !== false) held = true
      return handled
    })
    bindKey(upEvent, () => {
      held = false
      if (upHandler !== undefined) {
        return upHandler()
      }
      return false
    })
  }

  const closeActiveModal = (): boolean => {
    if (world.dialog.open) {
      if (world.dialog.config.closable !== false) {
        world.closeDialog(true)
      }
      return true
    }
    if (world.blessingDraft.open) {
      return true
    }
    if (world.heroPanelOpen) {
      world.closeHeroPanel()
      return true
    }
    if (world.guidePanelOpen) {
      world.closeGuidePanel()
      return true
    }
    if (world.settingsPanelOpen) {
      world.closeSettingsPanel()
      return true
    }
    if (world.expeditionPanelOpen) {
      world.closeExpeditionPanel()
      return true
    }
    if (world.upgradePanelOpen) {
      if (world.upgradeCast.active) {
        world.cancelUpgradeCast()
      } else {
        world.closeUpgradePanel()
      }
      return true
    }
    if (world.enchantPanelOpen) {
      if (world.enchantCast.active) {
        world.cancelEnchantCast()
      } else {
        world.closeEnchantPanel()
      }
      return true
    }
    if (world.charPanelOpen) {
      world.toggleCharPanel()
      return true
    }
    if (world.blessingPanelOpen) {
      world.closeBlessingPanel()
      return true
    }
    if (world.smash.rulesOpen) {
      world.smashPanelAction({ type: 'toggle_rules', open: false })
      return true
    }
    if (world.smash.hubOpen) {
      world.smashPanelAction({ type: 'close_hub' })
      return true
    }
    return false
  }

  const hasAnyModalOpen = (): boolean =>
    world.dialog.open ||
    world.blessingDraft.open ||
    world.playerDead ||
    world.pvp.phase === 'lobby' ||
    world.pvp.phase === 'match_end' ||
    world.upgradePanelOpen ||
    world.enchantPanelOpen ||
    world.charPanelOpen ||
    world.blessingPanelOpen ||
    world.heroPanelOpen ||
    world.intro.phase === 'select' ||
    world.guidePanelOpen ||
    world.settingsPanelOpen ||
    world.expeditionPanelOpen ||
    world.smash.hubOpen ||
    world.smash.rulesOpen ||
    world.smash.phase === 'lobby' ||
    world.smash.phase === 'match_end'

  const confirmActiveModal = (): boolean => {
    if (world.dialog.open) {
      if (world.modalGuardTimer > 0) return true
      return world.confirmDialogOption()
    }
    if (world.blessingDraft.open) {
      return world.confirmBlessingOption()
    }
    if (world.heroPanelOpen || world.intro.phase === 'select') {
      if (world.modalGuardTimer > 0) return true
      return world.confirmHeroSelect()
    }
    if (world.expeditionPanelOpen) {
      if (world.modalGuardTimer > 0) return true
      return world.departExpedition()
    }
    if (world.upgradePanelOpen) {
      if (world.modalGuardTimer > 0) return true
      if (!world.upgradeCast.active) world.confirmUpgrade()
      return true
    }
    if (world.enchantPanelOpen) {
      if (world.modalGuardTimer > 0) return true
      if (!world.enchantCast.active && world.selectedEnchantScrollId > 0) {
        world.tryApplyEnchant()
      }
      return true
    }
    if (
      world.guidePanelOpen ||
      world.settingsPanelOpen ||
      world.charPanelOpen ||
      world.blessingPanelOpen ||
      world.smash.hubOpen ||
      world.smash.rulesOpen ||
      world.smash.phase === 'lobby' ||
      world.smash.phase === 'match_end'
    ) {
      return true
    }
    return false
  }

  const onAttackDown = (): boolean => {
    if (hasAnyModalOpen()) {
      return world.inputDevice === 'controller' ? confirmActiveModal() : true
    }
    input.attackPressed = true
    return true
  }

  const onPointerAttackDown = (): boolean => {
    if (hasAnyModalOpen() || isPointerOverHud?.() === true) {
      return false
    }
    return onAttackDown()
  }

  const onSkillDown = (): boolean => {
    if (hasAnyModalOpen()) return true
    input.skillPressed = true
    input.skillHeld = true
    return true
  }

  const onSkillUp = (): boolean => {
    input.skillHeld = false
    return false
  }

  const onDodgeDown = (): boolean => {
    if (hasAnyModalOpen()) return true
    input.dodgePressed = true
    return true
  }

  const onUltDown = (): boolean => {
    if (hasAnyModalOpen()) {
      return true
    }
    input.ultPressed = true
    return true
  }

  const onInteractDown = (): boolean => {
    // PC 端交互键 F 在任何弹窗/面板内统一作为「确认/执行」（不再负责关闭面板）
    if (world.playerDead && world.spectating && !world.dialog.open) {
      world.openDeathDialogFromSpectate()
      return true
    }
    if (hasAnyModalOpen()) {
      confirmActiveModal()
      return true
    }
    input.interactPressed = true
    return true
  }

  const bindHeldDirection = (
    downEvent: KeyEventType,
    upEvent: KeyEventType,
    field: 'left' | 'right' | 'down',
    expeditionDelta: -1 | 1
  ): void => {
    bindKey(downEvent, () => {
      if (world.dialog.open) {
        world.selectDialogOption(expeditionDelta, true)
        input[field] = false
        return true
      }
      if (world.blessingDraft.open) {
        world.selectBlessingOption(expeditionDelta, true)
        input[field] = false
        return true
      }
      if (world.blessingPanelOpen) {
        world.selectBlessingInspect(expeditionDelta, true)
        input[field] = false
        return true
      }
      if (world.heroPanelOpen || world.intro.phase === 'select') {
        if (field !== 'down') {
          world.selectHero(expeditionDelta)
        }
        input[field] = false
        return true
      }
      if (world.guidePanelOpen) {
        world.selectGuideHero(expeditionDelta, true)
        input[field] = false
        return true
      }
      if (world.settingsPanelOpen) {
        input[field] = false
        return true
      }
      if (world.expeditionPanelOpen) {
        world.selectExpedition(expeditionDelta)
        input[field] = false
        return true
      }
      if (world.upgradePanelOpen) {
        world.selectUpgrade(expeditionDelta, true)
        input[field] = false
        return true
      }
      if (world.enchantPanelOpen) {
        input[field] = false
        return true
      }
      if (world.playerDead) {
        if (world.spectating && field !== 'down') {
          world.cycleSpectateTarget(expeditionDelta)
        }
        input[field] = false
        return true
      }
      input[field] = true
      return true
    })
    bindKey(upEvent, () => {
      input[field] = false
      return true
    })
  }

  // ---- 1. 双模式共用：移动 / 跳跃 / 通用交互 / 系统面板 ----
  bindHeldDirection(keyEnum.KeyboardMoveLeftKeyDown, keyEnum.KeyboardMoveLeftKeyUp, 'left', -1)
  bindHeldDirection(keyEnum.KeyboardMoveRightKeyDown, keyEnum.KeyboardMoveRightKeyUp, 'right', 1)
  bindHeldDirection(
    keyEnum.KeyboardMoveBackwardKeyDown,
    keyEnum.KeyboardMoveBackwardKeyUp,
    'down',
    1
  )

  const onJumpDown = (): boolean => {
    // PC 端跳跃键 Space 在弹窗/面板开启时不执行任何确认或跳跃，避免与跳跃/连按混淆
    if (hasAnyModalOpen()) {
      return true
    }
    input.jumpPressed = true
    return true
  }

  const onControllerJumpOrConfirm = (): boolean => {
    if (hasAnyModalOpen()) {
      confirmActiveModal()
      return true
    }
    input.jumpPressed = true
    return true
  }

  // ---- 2. PC 可自定义快捷键动态路由（支持设置弹窗内改键捕获与双模式隔离） ----
  // 开场标题幕 / 序章 / 选角 / 入场演出期间屏蔽快捷面板
  const introScripted = (): boolean =>
    world.intro.phase !== 'done' && world.intro.phase !== 'tutorial'

  const onCharPanelDown = (): boolean => {
    if (introScripted()) return true
    if (world.dialog.open || world.blessingDraft.open || world.playerDead) return true
    world.toggleCharPanel()
    return true
  }

  const onToggleModeDown = (): boolean => {
    if (introScripted()) return true
    world.toggleControlMode()
    return true
  }

  const dispatchActionDown = (action: BindableActionId, keyId: KeyCodeId): boolean | void => {
    if (action === 'attack') {
      return keyId === 'KeyboardNormalAttackKey' ? onPointerAttackDown() : onAttackDown()
    }
    if (action === 'skill') return onSkillDown()
    if (action === 'dodge') return onDodgeDown()
    if (action === 'ult') return onUltDown()
    if (action === 'jump') return onJumpDown()
    if (action === 'interact') return onInteractDown()
    if (action === 'charPanel') return onCharPanelDown()
    if (action === 'toggleMode') return onToggleModeDown()
    return false
  }

  const heldByKey: Partial<Record<KeyCodeId, boolean>> = {}
  for (let i = 0; i < CANDIDATE_KEY_CODES.length; i++) {
    const keyId = CANDIDATE_KEY_CODES[i]
    const pair = resolveKeyEventPair(keyEnum, keyId)
    if (pair === undefined) continue
    bindKey(pair.down, () => {
      if (heldByKey[keyId] === true) return true
      if (world.settingsPanelOpen && world.rebindingAction !== '') {
        if (keyId === 'KeyboardNormalAttackKey' && world.worldTime - world.rebindStartedAt < 0.15) {
          return false
        }
        world.applyRebindKey(keyId)
        heldByKey[keyId] = true
        return true
      }
      const action = findBoundAction(world.keybindings[world.controlMode], keyId)
      if (action === undefined) return false
      const handled = dispatchActionDown(action, keyId)
      if (handled !== false) heldByKey[keyId] = true
      return handled
    })
    bindKey(pair.up, () => {
      heldByKey[keyId] = false
      const action = findBoundAction(world.keybindings[world.controlMode], keyId)
      if (action === 'skill') return onSkillUp()
      return false
    })
  }

  // ---- 4. 手柄原生按键（左摇杆由主循环读取） ----
  bindEdgeAction(
    keyEnum.ControllerNormalAttackKeyDown,
    keyEnum.ControllerNormalAttackKeyUp,
    onAttackDown
  )
  bindEdgeAction(keyEnum.ControllerSprintKeyDown, keyEnum.ControllerSprintKeyUp, onDodgeDown)
  bindEdgeAction(
    keyEnum.ControllerCharacterSkill1KeyDown,
    keyEnum.ControllerCharacterSkill1KeyUp,
    onSkillDown,
    undefined,
    onSkillUp
  )
  bindEdgeAction(
    keyEnum.ControllerCharacterSkill2KeyDown,
    keyEnum.ControllerCharacterSkill2KeyUp,
    onUltDown
  )
  bindKey(keyEnum.ControllerCharacterSkill3KeyDown, () => {
    if (introScripted()) return true
    if (world.dialog.open || world.blessingDraft.open || world.playerDead) return true
    world.toggleCharPanel()
    return true
  })
  bindKey(keyEnum.ControllerCharacterSkill4KeyDown, () => {
    if (introScripted()) return true
    if (world.dialog.open || world.blessingDraft.open || world.playerDead) return true
    if (world.currentMap.id === 'endless_abyss' || world.blessingPanelOpen) {
      world.toggleBlessingPanel()
    }
    return true
  })
  bindKey(keyEnum.ControllerJumpKeyDown, onControllerJumpOrConfirm)
  bindKey(keyEnum.ControllerInteractKeyDown, onInteractDown)
  bindKey(keyEnum.ControllerMenuConfirmKeyDown, confirmActiveModal)
  bindKey(keyEnum.ControllerMenuBackKeyDown, closeActiveModal)
}
