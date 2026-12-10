/**
 * 冒险岛风 2D RPG - 千星奇域客户端控件脚本主入口 (TS -> Lua)
 * 挂载位置：界面编辑器中的根节点 MapleRoot
 *
 * 极简 UI 方案：
 * 在 MapleRoot 下配置「文本引用控件」（ID 1073741874）与「图片引用控件」（ID 1073741879），
 * 或在脚本参数 boxPrefabIndex / imagePrefabIndex 中覆盖模板索引。
 * 其余 WorldLayer、平台、怪物、掉落物、主角、刀光、剑气、飘字、HUD 与强化面板全部由脚本运行时动态生成并自动上色！
 */

import { g } from 'genshin-ts/runtime/core'
import type {
  ClientUIBaseControl,
  ClientUIContainerControl,
  ControlPrefabIndex
} from 'genshin-ts/runtime/lua'

import { Signal } from '../resources/signals'
import { createAudioDriver } from './audio'
import { DEFAULT_HERO_ID } from './characters/index'
import { CONFIG, getSafeInsets, UI_REF_CONSTANTS } from './config'
import { createEntityRenderer } from './entity_renderer'
import { buildPortalLockMask, createSceneRenderer, type SceneRendererHost } from './scene_renderer'
import { createHudView, type HudRootLayers } from './ui/hud_view'
import { bindMapleInput, type MapleInputHandle } from './ui/input_bindings'
import {
  createUiKit,
  MODAL_BACKDROP_OVERSCAN_X,
  MODAL_BACKDROP_OVERSCAN_Y,
  toTopLeft
} from './ui/ui_kit'
import { createMapleWorld, type InputSnapshot } from './world'

export default g.clientControlScript((lua) => {
  const audioDriver = createAudioDriver(lua, () => {})

  const world = createMapleWorld(
    DEFAULT_HERO_ID,
    undefined,
    {
      sendSignal(fromPid, targetPid, kind, data) {
        send(Signal.MapleMpUp, fromPid, targetPid, kind, data)
      }
    },
    audioDriver
  )

  lua.onSignal(Signal.MapleMpRoster, (evt) => {
    world.onMpRoster(evt.params.your_pid, evt.params.host_pid, evt.params.pids, evt.params.names)
  })

  lua.onSignal(Signal.MapleMpDown, (evt) => {
    world.onMpPacket(evt.params.from_pid, evt.params.kind, evt.params.data)
  })

  const keyInput: InputSnapshot = {
    left: false,
    right: false,
    down: false,
    jumpPressed: false,
    attackPressed: false,
    skillPressed: false,
    skillHeld: false,
    dodgePressed: false,
    ultPressed: false,
    interactPressed: false
  }
  const touchHold = { left: false, right: false, down: false }
  const stickHold = { left: false, right: false, down: false }
  const stepInput: InputSnapshot = {
    left: false,
    right: false,
    down: false,
    jumpPressed: false,
    attackPressed: false,
    skillPressed: false,
    skillHeld: false,
    dodgePressed: false,
    ultPressed: false,
    interactPressed: false
  }
  const FIXED_STEP_DT = 1 / 60
  const MAX_FRAME_DT = 0.05
  const MAX_FIXED_STEPS_PER_FRAME = 4
  let stepAccumulator = 0
  let stickNavCd = 0

  function clearPendingEdgeInputs(): void {
    keyInput.jumpPressed = false
    keyInput.attackPressed = false
    keyInput.skillPressed = false
    keyInput.dodgePressed = false
    keyInput.ultPressed = false
    keyInput.interactPressed = false
  }

  const params = lua.helper.readParams({
    boxPrefabIndex: { type: 'number', default: 0 },
    imagePrefabIndex: { type: 'number', default: 0 },
    btnPrefabIndex: { type: 'number', default: 0 }
  })

  const root = self
  const rootContainer = self as unknown as ClientUIContainerControl
  // 允许未被 UI 遮挡的左下角原生聊天/语音区域接收点击与 Enter / Alt+N / N / Esc 按键穿透
  rootContainer.disableCursorEventPassthrough = false
  rootContainer.disableKeyEventPassthrough = false
  // 战斗期间隐藏常驻指针；当键鼠端打开弹窗时动态设为 true 以弹出鼠标点选（移动端/手柄保持 false）
  let lastShowCursor = false
  let lastModalOpen = false
  let inputHandle: MapleInputHandle | undefined
  rootContainer.showCursor = false
  const ui = createUiKit(lua, root)
  const sceneRenderer = createSceneRenderer()
  const entityRenderer = createEntityRenderer()
  const hudView = createHudView()

  let uiStage = 0
  let cachedBoxPrefabId: ControlPrefabIndex | undefined
  let cachedImagePrefabId: ControlPrefabIndex | undefined
  let cachedBtnPrefabId: ControlPrefabIndex | undefined
  let worldLayer: ClientUIBaseControl | undefined
  let hudZones: HudRootLayers | undefined
  let sceneHost: SceneRendererHost | undefined
  let bootCover: ReturnType<typeof ui.createWorldRect> | undefined
  let lastCanvasW = 0
  let lastCanvasH = 0
  let lastHudLayoutSig = ''
  let lastWorldLayerX = 0
  let lastWorldLayerY = 0
  let currentCanvasScale = 1

  function layoutHudZones(viewW: number, viewH: number): void {
    if (!hudZones) return
    const safeInsets = getSafeInsets(
      viewW,
      viewH,
      world.inputDevice === 'mobile',
      world.showChatNotice
    )
    const sig =
      `${Math.round(viewW)}:${Math.round(viewH)}:` +
      `${safeInsets.left}:${safeInsets.right}:${safeInsets.top}:${safeInsets.bottom}`
    if (sig === lastHudLayoutSig) return
    lastHudLayoutSig = sig

    const centerX = (viewW - CONFIG.SCREEN.WIDTH) * 0.5
    const rightX = viewW - CONFIG.SCREEN.WIDTH - safeInsets.right
    const topY = -safeInsets.top
    const bottomY = -(viewH - CONFIG.SCREEN.HEIGHT) + safeInsets.bottom
    const centerY = -(viewH - CONFIG.SCREEN.HEIGHT) * 0.5

    if (hudZones.topLeft !== root) hudZones.topLeft.SetAnchoredPosition(safeInsets.left, topY)
    if (hudZones.topCenter !== root) hudZones.topCenter.SetAnchoredPosition(centerX, topY)
    if (hudZones.topRight !== root) hudZones.topRight.SetAnchoredPosition(rightX, topY)
    if (hudZones.bottomLeft !== root) {
      hudZones.bottomLeft.SetAnchoredPosition(safeInsets.left, bottomY)
    }
    if (hudZones.bottomCenter !== root) hudZones.bottomCenter.SetAnchoredPosition(centerX, bottomY)
    if (hudZones.bottomRight !== root) hudZones.bottomRight.SetAnchoredPosition(rightX, bottomY)
    if (hudZones.modal !== root) hudZones.modal.SetAnchoredPosition(centerX, centerY)
  }

  function syncViewportToCanvas(): void {
    const [rawW, rawH] = lua.game.GetUICanvasSize()
    const canvasW = rawW > 0 ? rawW : CONFIG.SCREEN.WIDTH
    const canvasH = rawH > 0 ? rawH : CONFIG.SCREEN.HEIGHT
    if (Math.abs(canvasW - lastCanvasW) < 0.5 && Math.abs(canvasH - lastCanvasH) < 0.5) {
      return
    }
    lastCanvasW = canvasW
    lastCanvasH = canvasH

    const scale = Math.min(canvasW / CONFIG.SCREEN.WIDTH, canvasH / CONFIG.SCREEN.HEIGHT)
    const safeScale = scale > 0 ? scale : 1
    currentCanvasScale = safeScale
    const viewW = canvasW / safeScale
    const viewH = canvasH / safeScale

    world.viewW = viewW
    world.viewH = viewH

    toTopLeft(root)
    root.SetAnchoredPosition(0, 0)
    root.SetSizeDelta(viewW, viewH)
    root.SetLocalScale(safeScale, safeScale, 1)

    if (worldLayer) {
      worldLayer.SetSizeDelta(viewW, viewH)
    }
    layoutHudZones(viewW, viewH)
  }

  function syncControllerAndDevice(dt: number): void {
    const dev = lua.game.GetDevice()
    world.inputDevice =
      dev === lua.Enum.Device.Mobile
        ? 'mobile'
        : dev === lua.Enum.Device.Controller || dev === lua.Enum.Device.MobileController
          ? 'controller'
          : 'kbm'
    layoutHudZones(world.viewW, world.viewH)

    const modalOpen =
      world.playerDead ||
      world.pvp.phase === 'lobby' ||
      world.pvp.phase === 'match_end' ||
      world.dialog.open ||
      world.heroPanelOpen ||
      world.guidePanelOpen ||
      world.settingsPanelOpen ||
      world.mobileLayoutEditOpen ||
      world.charPanelOpen ||
      world.smash.hubOpen ||
      world.smash.rulesOpen ||
      world.smash.phase === 'lobby' ||
      world.smash.phase === 'map_roll' ||
      world.smash.phase === 'hero_pick' ||
      world.smash.phase === 'match_end'
    // 序章字幕与篝火围炉选角期间键鼠端也弹出鼠标，方便点击英雄/按钮/跳过
    const wantShowCursor =
      (modalOpen || world.intro.phase === 'cinematic' || world.intro.phase === 'select') &&
      world.inputDevice === 'kbm'
    if (wantShowCursor !== lastShowCursor) {
      lastShowCursor = wantShowCursor
      rootContainer.showCursor = wantShowCursor
    }
    if (modalOpen !== lastModalOpen) {
      lastModalOpen = modalOpen
      inputHandle?.resetHeldKeys()
    }
    if (modalOpen) {
      touchHold.left = false
      touchHold.right = false
      touchHold.down = false
    }

    if (world.inputDevice !== 'controller') {
      stickHold.left = false
      stickHold.right = false
      stickHold.down = false
      stickNavCd = 0
      return
    }

    const [sx, sy] = lua.game.GetControllerLeftStickAxis()
    stickNavCd = Math.max(0, stickNavCd - dt)

    if (
      world.dialog.open ||
      world.heroPanelOpen ||
      world.intro.phase === 'select' ||
      world.guidePanelOpen ||
      world.settingsPanelOpen ||
      world.mobileLayoutEditOpen ||
      world.smash.hubOpen ||
      world.smash.rulesOpen ||
      world.smash.phase === 'lobby' ||
      world.smash.phase === 'map_roll' ||
      world.smash.phase === 'hero_pick' ||
      world.smash.phase === 'match_end'
    ) {
      stickHold.left = false
      stickHold.right = false
      stickHold.down = false
      let delta = 0
      if (sx < -0.55 || sy > 0.55) delta = -1
      else if (sx > 0.55 || sy < -0.55) delta = 1

      if (delta === 0) {
        stickNavCd = 0
      } else if (stickNavCd <= 0) {
        if (world.dialog.open) world.selectDialogOption(delta, true)
        else if (world.heroPanelOpen || world.intro.phase === 'select') world.selectHero(delta)
        else if (world.playerDead && world.spectating) world.cycleSpectateTarget(delta)
        stickNavCd = 0.22
      }
      return
    }

    stickHold.left = sx < -0.28
    stickHold.right = sx > 0.28
    stickHold.down = sy < -0.45
  }

  function initRootUI(): void {
    syncViewportToCanvas()
    cachedBoxPrefabId = ui.resolveBoxPrefabIndex(params.boxPrefabIndex)
    cachedImagePrefabId = ui.resolveImagePrefabIndex(params.imagePrefabIndex)
    cachedBtnPrefabId = ui.resolveClickablePrefabIndex(params.btnPrefabIndex)
    const rectPrefabId = cachedImagePrefabId ?? cachedBoxPrefabId
    sceneHost = ui.createSceneHost(rectPrefabId, () => worldLayer)

    // 第一阶段：在 OnUpdate 首帧按从底到顶的顺序创建背景视差层、WorldLayer 与四边/居中分区 HUD 容器
    sceneRenderer.initRootLayers(sceneHost)
    worldLayer = ui.findOrCreateWorldLayer(rectPrefabId, world.viewW, world.viewH)
    const makeHudZone = (zoneName: string): ClientUIBaseControl =>
      ui.findOrCreateNamedLayer(
        rectPrefabId,
        zoneName,
        CONFIG.SCREEN.WIDTH,
        CONFIG.SCREEN.HEIGHT
      ) ?? root
    hudZones = {
      topLeft: makeHudZone('HudTopLeft'),
      topCenter: makeHudZone('HudTopCenter'),
      topRight: makeHudZone('HudTopRight'),
      bottomLeft: makeHudZone('HudBottomLeft'),
      bottomCenter: makeHudZone('HudBottomCenter'),
      bottomRight: makeHudZone('HudBottomRight'),
      modal: makeHudZone('HudModal')
    }
    layoutHudZones(world.viewW, world.viewH)
    if (rectPrefabId === undefined && !worldLayer) {
      console.warn(
        `[Maple2D] 未找到文本/图片引用控件（${UI_REF_CONSTANTS.TEXT_REF_CONTROL_ID} / ${UI_REF_CONSTANTS.IMAGE_REF_CONTROL_ID}），请检查编辑器控件模板绑定！`
      )
    }

    hudView.init(
      lua,
      ui,
      hudZones,
      cachedBoxPrefabId,
      cachedBtnPrefabId,
      (control, event, callback) => {
        lua.onCursor(control, event, callback)
      },
      {
        onToggleCharPanel() {
          world.toggleCharPanel()
        },
        onToggleSettingsPanel() {
          world.toggleSettingsPanel()
        },
        onCloseSettingsPanel() {
          world.closeSettingsPanel()
        },
        onToggleControlMode() {
          if (world.inputDevice === 'mobile') {
            world.openMobileLayoutEdit()
            return
          }
          if (world.inputDevice !== 'kbm') {
            world.playSfx('uiClick')
            world.showToast('当前为手柄输入模式，无需切换键鼠/全键盘', 'info', 2.0)
            return
          }
          world.toggleControlMode()
        },
        onCloseMobileLayoutEdit() {
          world.closeMobileLayoutEdit()
        },
        onSaveMobileLayout(layout) {
          world.saveMobileLayout(layout)
        },
        onMobileLayoutToast(text: string) {
          world.showToast(text, 'info', 2.0)
        },
        onAttackDown() {
          keyInput.attackPressed = true
        },
        onSkillDown() {
          keyInput.skillPressed = true
          keyInput.skillHeld = true
        },
        onSkillUp() {
          keyInput.skillHeld = false
        },
        onDodgeDown() {
          keyInput.dodgePressed = true
        },
        onUltDown() {
          keyInput.ultPressed = true
        },
        onUseItemDown() {
          keyInput.interactPressed = true
        },
        onTouchMoveState(left: boolean, right: boolean, down: boolean) {
          touchHold.left = left
          touchHold.right = right
          touchHold.down = down
        },
        onTouchJumpDown() {
          keyInput.jumpPressed = true
        },
        onRequestExitStage() {
          world.requestExitStage()
        },
        onCastExitVote(agree: boolean) {
          world.castExitVote(agree)
        },
        onNudgeChatNotice() {
          world.nudgeChatNotice()
        },
        onToggleChatNotice() {
          world.toggleChatNotice()
        },
        onToggleAudioMuted() {
          world.toggleAudioMuted()
        },
        onToggleShowMonsterHp() {
          world.toggleShowMonsterHp()
        },
        onToggleTownCameraMode() {
          world.toggleTownCameraMode()
        },
        onToggleReduceMotion() {
          world.toggleReduceMotion()
        },
        onStartRebind(action) {
          if (world.inputDevice !== 'kbm') return
          world.startRebind(action)
        },
        onCancelRebind() {
          world.cancelRebind()
        },
        onResetKeybindings() {
          if (world.inputDevice !== 'kbm') return
          world.resetKeybindings()
        },
        onSelectDialogOption(idx: number) {
          world.selectDialogOption(idx, false)
        },
        onConfirmDialogOption(idx: number) {
          world.confirmDialogOption(idx)
        },
        onCloseDialog() {
          world.closeDialog(true)
        },
        onCycleSpectate(delta: number) {
          world.cycleSpectateTarget(delta)
        },
        onOpenSpectateMenu() {
          world.openDeathDialogFromSpectate()
        },
        onSmashAction(action) {
          world.smashPanelAction(action)
        },
        onPvpAction(action) {
          world.pvpPanelAction(action)
        },
        onSelectHeroByIndex(idx: number) {
          world.selectHeroByIndex(idx)
        },
        onConfirmHeroSelect() {
          world.confirmHeroSelect()
        },
        onCloseHeroPanel() {
          world.closeHeroPanel()
        }
      },
      cachedImagePrefabId
    )
    bootCover = ui.createWorldRect(hudZones.modal, rectPrefabId, 'BootCover')
    if (bootCover) {
      const bx = -(world.viewW - CONFIG.SCREEN.WIDTH) * 0.5 - MODAL_BACKDROP_OVERSCAN_X
      const by = -(world.viewH - CONFIG.SCREEN.HEIGHT) * 0.5 - MODAL_BACKDROP_OVERSCAN_Y
      bootCover.SetAnchoredPosition(bx, -by)
      bootCover.SetSizeDelta(
        world.viewW + MODAL_BACKDROP_OVERSCAN_X * 2,
        world.viewH + MODAL_BACKDROP_OVERSCAN_Y * 2
      )
      bootCover.setFillColor([12, 16, 28, 255])
      bootCover.SetActive(true)
    }
  }

  function initWorldPool(): void {
    // 第二阶段：下一帧再往背景层与 WorldLayer 下批量创建对象池，确保父层已脱离创建期
    if (!worldLayer || !sceneHost) return
    sceneRenderer.initPools(sceneHost)
    entityRenderer.initPools(ui, worldLayer, cachedBoxPrefabId, cachedImagePrefabId)
  }

  function render(renderAlpha = 1): void {
    const savedCamX = world.camX
    const savedCamY = world.camY
    const savedPlayerX = world.player.x
    const savedPlayerY = world.player.y
    const canInterpolate =
      renderAlpha < 1 &&
      Math.abs(savedPlayerX - world.prevPlayerX) <= 120 &&
      Math.abs(savedPlayerY - world.prevPlayerY) <= 120 &&
      Math.abs(savedCamX - world.prevCamX) <= 160 &&
      Math.abs(savedCamY - world.prevCamY) <= 160
    if (canInterpolate) {
      world.camX = world.prevCamX + (savedCamX - world.prevCamX) * renderAlpha
      world.camY = world.prevCamY + (savedCamY - world.prevCamY) * renderAlpha
      world.player.x = world.prevPlayerX + (savedPlayerX - world.prevPlayerX) * renderAlpha
      world.player.y = world.prevPlayerY + (savedPlayerY - world.prevPlayerY) * renderAlpha
    }

    const worldOffsetX = Math.max(0, (world.viewW - world.currentMap.width) * 0.5)
    const worldOffsetY = Math.max(0, world.viewH - world.currentMap.height)
    sceneRenderer.renderScene(
      world.currentMap,
      world.camX,
      world.camY,
      worldOffsetX,
      world.viewW,
      world.viewH,
      world.inputDevice === 'mobile',
      world.showChatNotice,
      world.victoryPortalActive,
      buildPortalLockMask(world.currentMap.portals, () => false),
      world.worldTime,
      world.reduceMotion,
      currentCanvasScale,
      world.smash.onlineMode
    )
    if (worldLayer) {
      const rawWx = worldOffsetX - world.camX
      const rawWy = world.camY - worldOffsetY
      const wx =
        currentCanvasScale > 0
          ? Math.round(rawWx * currentCanvasScale) / currentCanvasScale
          : Math.round(rawWx)
      const wy =
        currentCanvasScale > 0
          ? Math.round(rawWy * currentCanvasScale) / currentCanvasScale
          : Math.round(rawWy)
      if (wx !== lastWorldLayerX || wy !== lastWorldLayerY) {
        lastWorldLayerX = wx
        lastWorldLayerY = wy
        worldLayer.SetAnchoredPosition(wx, wy)
      }
    }

    // 移除原本 16Hz 整人显隐消失频闪，改由骨骼层极短柔和受击染色表达受击反馈
    entityRenderer.render(ui, world, true)
    hudView.render(world)

    if (canInterpolate) {
      world.camX = savedCamX
      world.camY = savedCamY
      world.player.x = savedPlayerX
      world.player.y = savedPlayerY
    }
  }

  inputHandle = bindMapleInput(
    lua.Enum.KeyEventType,
    (event, callback) => {
      lua.onKey(self, event, () => {
        if (uiStage < 2) return false
        return callback()
      })
    },
    keyInput,
    world,
    () => hudView.isPointerOverHud()
  )

  return {
    onStart() {
      lua.script.EnableUpdate(true)
      // 在 OnStart 激活监听之后再读取玩家初始变量并发送首批信号，避免早于 RegisterServerSignalHandler 丢包
      audioDriver.setReady(true)
      world.syncMapBgm()
      send(Signal.MapleMpUp, 0, -1, 'roster', '')
    },

    onUpdate(dt) {
      if (uiStage === 0) {
        uiStage = 1
        initRootUI()
        return
      }
      const frameDt = dt > 0 ? Math.min(dt, MAX_FRAME_DT) : 0
      syncViewportToCanvas()
      syncControllerAndDevice(frameDt)
      if (uiStage === 1) {
        uiStage = 2
        initWorldPool()
        clearPendingEdgeInputs()
        return
      }

      if (bootCover) {
        bootCover.SetActive(false)
        bootCover = undefined
      }

      stepAccumulator = Math.min(
        stepAccumulator + frameDt,
        FIXED_STEP_DT * MAX_FIXED_STEPS_PER_FRAME
      )

      let steps = 0
      while (stepAccumulator >= FIXED_STEP_DT && steps < MAX_FIXED_STEPS_PER_FRAME) {
        stepAccumulator -= FIXED_STEP_DT
        steps += 1

        stepInput.left = keyInput.left || touchHold.left || stickHold.left
        stepInput.right = keyInput.right || touchHold.right || stickHold.right
        stepInput.down = keyInput.down || touchHold.down || stickHold.down
        stepInput.jumpPressed = keyInput.jumpPressed
        stepInput.attackPressed = keyInput.attackPressed
        stepInput.skillPressed = keyInput.skillPressed
        stepInput.skillHeld = keyInput.skillHeld
        stepInput.dodgePressed = keyInput.dodgePressed
        stepInput.ultPressed = keyInput.ultPressed
        stepInput.interactPressed = keyInput.interactPressed

        world.step(FIXED_STEP_DT, stepInput)
        // 仅在固定步真正消费完该次边沿按键后再清零，避免 >60Hz 空跑帧吞键、也避免单帧多步重复触发
        clearPendingEdgeInputs()
      }
      const renderAlpha = Math.min(1, Math.max(0, stepAccumulator / FIXED_STEP_DT))
      render(renderAlpha)
    }
  }
})
