/**
 * 冒险岛风 2D RPG - 千星客户端 UI 控件工厂与 SceneRendererHost 适配层
 */

import type {
  ClientGlobals,
  ClientUIBaseControl,
  ClientUICursorEventAreaControl,
  ClientUIImageControl,
  ClientUIPresetButtonControl,
  ClientUITextBoxControl,
  ControlPrefabIndex,
  CursorEventType,
  EaseType,
  TextHorizontalAlignment,
  TextVerticalAlignment,
  Tween
} from 'genshin-ts/runtime/lua'

import { CONFIG, SAFE_AREA_CONFIG, UI_REF_CONSTANTS } from '../config'
import type { Rgba } from '../maps/types'
import type { RotatedRectHandle } from '../scene_rects'
import type { LayerHandle, RectHandle, SceneRendererHost } from '../scene_renderer'

export type { RotatedRectHandle } from '../scene_rects'

/** 可点击按钮悬停高亮/缩放动效控制器 */
export interface HoverController {
  /** 为可点击区域绑定悬停放大上浮、按压回弹及外围瞄准框高亮动效 */
  attach(
    this: void,
    clickCtrl: ClickableControl | undefined,
    targetCtrl: ClientUIBaseControl | undefined,
    accentRgb?: readonly [number, number, number]
  ): void
  /** 更新已绑定控件的静态参考矩形（控件动态改位/改尺寸后同步 Hover 边框与缩放基准） */
  setRect(
    this: void,
    clickCtrl: ClickableControl | undefined,
    x: number,
    y: number,
    w: number,
    h: number
  ): void
  /** 每帧同步：清理失活按钮残留悬停状态，并驱动高亮边框呼吸闪烁 */
  sync(this: void, worldTime: number, allowHover: boolean): void
  /** 当前是否有可点击控件处于悬停状态 */
  isHovering(this: void): boolean
  /** 立即关闭当前悬停边框并复位目标控件 */
  clear(this: void): void
}

/** 支持点击/悬停事件监听的客户端 UI 控件联合类型 */
export type ClickableControl = ClientUIPresetButtonControl | ClientUICursorEventAreaControl

/** 文本框水平对齐方式 */
export type BoxAlign = 'left' | 'center'

/** UI 矩形 / 文本框控件的创建与更新配置 */
export interface BoxSpec {
  /** 控件名称（同父节点下用作复用标识） */
  name: string
  /** 左上角 X 坐标（像素） */
  x: number
  /** 左上角 Y 坐标（像素） */
  y: number
  /** 控件宽度（像素） */
  w: number
  /** 控件高度（像素） */
  h: number
  /** 背景颜色 */
  bg: ReturnType<ClientGlobals['Color']>
  /** 文本字号（无需文本时可设为 1） */
  fontSize: number
  /** 文本颜色 */
  fontColor: ReturnType<ClientGlobals['Color']>
  /** 水平对齐方式，默认 `'left'` */
  hAlign?: BoxAlign
  /** 垂直对齐方式，默认 `'top'` */
  vAlign?: 'top' | 'middle'
  /** 显示文本内容 */
  text?: string
}

/** 弹窗与 HUD 语义化字号阶梯（基于 1280×720 逻辑画布，移动端自动抬高以保障可读性） */
export const UI_FONT_SCALE = {
  PC: {
    TITLE: 20,
    SUBTITLE: 16,
    BODY: 14,
    CAPTION: 13,
    BADGE: 12
  },
  MOBILE: {
    TITLE: 22,
    SUBTITLE: 18,
    BODY: 17,
    CAPTION: 15,
    BADGE: 14
  }
} as const

/** 按设备形态选择字号（PC / 移动端分别对应不同可读性基准） */
export function pickUiFont(pcSize: number, mobileSize: number, isMobile: boolean): number {
  return isMobile ? mobileSize : pcSize
}

/** 对既有固定字号做移动端最小可读字号兜底（默认移动端正文不低于 15px） */
export function boostMobileFont(baseSize: number, isMobile: boolean, minMobile = 15): number {
  if (!isMobile) return baseSize
  return Math.max(minMobile, Math.round(baseSize * 1.18))
}

export function toTopLeft(ctrl: ClientUIBaseControl | undefined): void {
  if (!ctrl) return
  ctrl.SetAnchorMin(0, 1)
  ctrl.SetAnchorMax(0, 1)
  ctrl.SetPivot(0, 1)
}

export const MODAL_BACKDROP_OVERSCAN_X = SAFE_AREA_CONFIG.MODAL_OVERSCAN.X
export const MODAL_BACKDROP_OVERSCAN_Y = SAFE_AREA_CONFIG.MODAL_OVERSCAN.Y

export function setBoxRect(
  ctrl: ClientUIBaseControl | undefined,
  x: number,
  y: number,
  w?: number,
  h?: number
): void {
  if (!ctrl) return
  // 千星 UI (UGUI) 中正 Y 朝上，逻辑世界坐标正 Y 朝下，因此这里取 -y
  ctrl.SetAnchoredPosition(x, -y)
  if (w !== undefined && h !== undefined) {
    ctrl.SetSizeDelta(w, h)
  }
}

/**
 * 适配任意屏幕比例及移动端刘海/挖孔 SafeArea 留边的弹窗全屏暗化遮罩：
 * 以当前逻辑视口 `viewW × viewH` 为基准再向四边外扩出血边距。
 */
export function fitModalBackdropRect(
  backdrop: ClientUIBaseControl | undefined,
  viewW: number,
  viewH: number
): void {
  if (!backdrop) return
  const bx = -(viewW - CONFIG.SCREEN.WIDTH) * 0.5 - MODAL_BACKDROP_OVERSCAN_X
  const by = -(viewH - CONFIG.SCREEN.HEIGHT) * 0.5 - MODAL_BACKDROP_OVERSCAN_Y
  setBoxRect(
    backdrop,
    bx,
    by,
    viewW + MODAL_BACKDROP_OVERSCAN_X * 2,
    viewH + MODAL_BACKDROP_OVERSCAN_Y * 2
  )
}

/** 创建默认隐藏且带全屏出血边距的弹窗暗化遮罩 */
export function spawnModalDimBackdrop(
  ui: UiKit,
  parent: ClientUIBaseControl,
  boxPrefabId: ControlPrefabIndex | undefined,
  name: string,
  bg: ReturnType<ClientGlobals['Color']>
): ClientUITextBoxControl | undefined {
  const backdrop = ui.findOrSpawnBox(parent, boxPrefabId, {
    name,
    x: -MODAL_BACKDROP_OVERSCAN_X,
    y: -MODAL_BACKDROP_OVERSCAN_Y,
    w: CONFIG.SCREEN.WIDTH + MODAL_BACKDROP_OVERSCAN_X * 2,
    h: CONFIG.SCREEN.HEIGHT + MODAL_BACKDROP_OVERSCAN_Y * 2,
    bg,
    fontSize: 12,
    fontColor: ui.colors.clear
  })
  if (backdrop) {
    backdrop.enableOutline = false
    backdrop.SetActive(false)
  }
  return backdrop
}

/** 弹窗外部暗色遮罩点击关闭控制器（在弹窗矩形四侧铺设透明热区，点外侧关闭弹窗） */
export interface ModalOutsideCloser {
  sync(
    this: void,
    active: boolean,
    viewW: number,
    viewH: number,
    panelX: number,
    panelY: number,
    panelW: number,
    panelH: number
  ): void
}

export function createModalOutsideCloser(
  lua: ClientGlobals,
  ui: UiKit,
  parent: ClientUIBaseControl,
  btnPrefabId: ControlPrefabIndex | undefined,
  namePrefix: string,
  bindCursor: (
    this: void,
    control: ClickableControl,
    event: CursorEventType,
    callback: (this: void) => void
  ) => void,
  onDismiss: (this: void) => void
): ModalOutsideCloser {
  const mk = (suffix: string): ClickableControl | undefined => {
    const c = ui.findOrSpawnClickable(parent, btnPrefabId, `${namePrefix}${suffix}`, 0, 0, 1, 1)
    if (c) {
      bindCursor(c, lua.Enum.CursorEventType.CursorClick, () => {
        onDismiss()
      })
      c.SetActive(false)
    }
    return c
  }
  const topStrip = mk('OutT')
  const bottomStrip = mk('OutB')
  const leftStrip = mk('OutL')
  const rightStrip = mk('OutR')

  let lastActive = false
  let lastSig = ''

  return {
    sync(
      active: boolean,
      viewW: number,
      viewH: number,
      panelX: number,
      panelY: number,
      panelW: number,
      panelH: number
    ): void {
      if (!active) {
        if (lastActive) {
          lastActive = false
          topStrip?.SetActive(false)
          bottomStrip?.SetActive(false)
          leftStrip?.SetActive(false)
          rightStrip?.SetActive(false)
        }
        return
      }
      lastActive = true
      const sig = `${Math.round(viewW)}:${Math.round(viewH)}:${panelX}:${panelY}:${panelW}:${panelH}`
      if (sig === lastSig) {
        topStrip?.SetActive(true)
        bottomStrip?.SetActive(true)
        leftStrip?.SetActive(true)
        rightStrip?.SetActive(true)
        return
      }
      lastSig = sig

      const safeW = viewW > 0 ? viewW : CONFIG.SCREEN.WIDTH
      const safeH = viewH > 0 ? viewH : CONFIG.SCREEN.HEIGHT
      const bx = -(safeW - CONFIG.SCREEN.WIDTH) * 0.5 - MODAL_BACKDROP_OVERSCAN_X
      const by = -(safeH - CONFIG.SCREEN.HEIGHT) * 0.5 - MODAL_BACKDROP_OVERSCAN_Y
      const bw = safeW + MODAL_BACKDROP_OVERSCAN_X * 2
      const bh = safeH + MODAL_BACKDROP_OVERSCAN_Y * 2
      const bRight = bx + bw
      const bBottom = by + bh
      const pRight = panelX + panelW
      const pBottom = panelY + panelH

      const place = (
        c: ClickableControl | undefined,
        x: number,
        y: number,
        w: number,
        h: number
      ): void => {
        if (!c) return
        if (w <= 0 || h <= 0) {
          c.SetActive(false)
          return
        }
        setBoxRect(c, x, y, w, h)
        c.SetActive(true)
      }

      place(topStrip, bx, by, bw, panelY - by)
      place(bottomStrip, bx, pBottom, bw, bBottom - pBottom)
      place(leftStrip, bx, panelY, panelX - bx, panelH)
      place(rightStrip, pRight, panelY, bRight - pRight, panelH)
    }
  }
}

/** 世界掉落物/UI 图元图标控件句柄（优先使用千星静态图片，缺失模板时回退文本框） */
export interface IconHandle {
  /** 控制控件显隐 */
  SetActive(this: IconHandle, active: boolean): void
  /** 设置屏幕坐标与尺寸（左上角锚点） */
  SetRect(this: IconHandle, x: number, y: number, w: number, h: number): void
  /** 设置染色颜色（图片模式下修改 `imageColor`，回退模式下修改 `bgColor`） */
  SetTint(this: IconHandle, color: ReturnType<ClientGlobals['Color']>): void
  /** 基于几何中心定位、旋转与缩放（供熔炉动效、旋转符文与火花粒子共用） */
  SetCenterPose(
    this: IconHandle,
    cx: number,
    cy: number,
    w: number,
    h: number,
    rotDeg?: number,
    scale?: number
  ): void
  /** 切换静态图片资源 ID（并在回退文本框模式下更新底色与符号） */
  SetSprite(
    this: IconHandle,
    iconId: number,
    fallbackBg: ReturnType<ClientGlobals['Color']>,
    fallbackText: string
  ): void
  /** 设置 360 度顺时针环绕填充进度（0~1，用于大招充能环；回退模式下忽略） */
  SetFillRadial360?(this: IconHandle, ratio: number): void
}

/** 可切换内置形状（圆 / 三角 / 星 / 圆环 / 柔光）的世界特效精灵句柄 */
export interface ShapeSpriteHandle extends RotatedRectHandle {
  /** 切换静态图片资源 ID（仅在变化时调用引擎；文本框回退模式下忽略） */
  SetShape(this: ShapeSpriteHandle, imageId: number): void
}

/** 支持中心旋转的 UI 矢量色块配置 */
export interface RotatedBoxSpec {
  /** 控件名称 */
  name: string
  /** 中心 X 坐标（像素） */
  cx: number
  /** 中心 Y 坐标（像素） */
  cy: number
  /** 宽度（像素） */
  w: number
  /** 高度（像素） */
  h: number
  /** 顺时针旋转角度（度） */
  rotDeg: number
  /** 背景颜色 */
  bg: ReturnType<ClientGlobals['Color']>
}

/** 客户端 UI 工具集（调色板、通用控件生成与世界图元工厂） */
export interface UiKit {
  /** 预定义 UI 与世界图元公共调色板 */
  readonly colors: {
    /** 全透明色 */
    readonly clear: ReturnType<ClientGlobals['Color']>
    /** 纯白色 */
    readonly white: ReturnType<ClientGlobals['Color']>
    /** 亮金色 */
    readonly gold: ReturnType<ClientGlobals['Color']>
    /** 警示/伤害红色 */
    readonly red: ReturnType<ClientGlobals['Color']>
    /** 冰青/SP 高亮色 */
    readonly cyan: ReturnType<ClientGlobals['Color']>
    /** 翡翠绿色 */
    readonly emerald: ReturnType<ClientGlobals['Color']>
    /** HUD 半透明深色底板 */
    readonly hudBg: ReturnType<ClientGlobals['Color']>
    /** 金币掉落色 */
    readonly coin: ReturnType<ClientGlobals['Color']>
    /** 强化石掉落色 */
    readonly stone: ReturnType<ClientGlobals['Color']>
    /** 石块/地面辅助色 */
    readonly slash: ReturnType<ClientGlobals['Color']>
    /** 剑气波主色 */
    readonly wave: ReturnType<ClientGlobals['Color']>
    /** 面板容器背景色 */
    readonly panelBg: ReturnType<ClientGlobals['Color']>
    /** 暴击伤害炽橙色 */
    readonly critOrange: ReturnType<ClientGlobals['Color']>
    /** 暴击伤害深赤描边 */
    readonly critOutline: ReturnType<ClientGlobals['Color']>
    /** 弱点伤害亮紫色 */
    readonly weakPurple: ReturnType<ClientGlobals['Color']>
    /** 弱点伤害深紫描边 */
    readonly weakOutline: ReturnType<ClientGlobals['Color']>
    /** 弱点暴击璀璨金色 */
    readonly weakCritGold: ReturnType<ClientGlobals['Color']>
    /** 弱点暴击烈红重描边 */
    readonly weakCritOutline: ReturnType<ClientGlobals['Color']>
    /** 默认黑色文本描边 */
    readonly defaultOutline: ReturnType<ClientGlobals['Color']>
  }
  /** 构造指定 RGBA 颜色（0~255） */
  rgba(this: void, r: number, g: number, b: number, a: number): ReturnType<ClientGlobals['Color']>
  /** 解析文本框模板 ID（读取脚本参数 boxPrefabIndex、文本引用控件 ID 或场景引用控件） */
  resolveBoxPrefabIndex(this: void, paramIndex: number): ControlPrefabIndex | undefined
  /** 解析图片模板 ID（读取脚本参数 imagePrefabIndex、图片引用控件 ID 或场景引用控件） */
  resolveImagePrefabIndex(this: void, paramIndex: number): ControlPrefabIndex | undefined
  /** 解析可点击区域模板 ID（读取脚本参数 btnPrefabIndex 或场景引用 BtnRef / BtnTpl） */
  resolveClickablePrefabIndex(this: void, paramIndex: number): ControlPrefabIndex | undefined
  /** 查找或实例化可点击热区控件（优先复用编辑器内已有同名可点击控件） */
  findOrSpawnClickable(
    this: void,
    parent: ClientUIBaseControl,
    btnPrefabId: ControlPrefabIndex | undefined,
    name: string,
    x: number,
    y: number,
    w: number,
    h: number
  ): ClickableControl | undefined
  /** 按名称查找或实例化支持中心旋转的矩形控件（用于绘制精细 HUD 武器/徽章图标） */
  findOrSpawnRotatedBox(
    this: void,
    parent: ClientUIBaseControl,
    boxPrefabId: ControlPrefabIndex | undefined,
    spec: RotatedBoxSpec
  ): ClientUITextBoxControl | undefined
  /** 按名称查找或实例化文本框/矩形控件，并应用给定布局与样式 */
  findOrSpawnBox(
    this: void,
    parent: ClientUIBaseControl,
    boxPrefabId: ControlPrefabIndex | undefined,
    spec: BoxSpec
  ): ClientUITextBoxControl | undefined
  /** 查找或创建全屏世界绘制图层容器 */
  findOrCreateWorldLayer(
    this: void,
    boxPrefabId: ControlPrefabIndex | undefined,
    width?: number,
    height?: number
  ): ClientUIBaseControl | undefined
  /** 查找或创建自适应居中的 HUD 顶层容器 */
  findOrCreateHudLayer(
    this: void,
    boxPrefabId: ControlPrefabIndex | undefined,
    width?: number,
    height?: number
  ): ClientUIBaseControl | undefined
  /** 按名称查找或创建顶层透明分组容器（用于四边/中心分区锚定） */
  findOrCreateNamedLayer(
    this: void,
    boxPrefabId: ControlPrefabIndex | undefined,
    name: string,
    width?: number,
    height?: number
  ): ClientUIBaseControl | undefined
  /** 创建供地图场景渲染器使用的宿主容器 */
  createSceneHost(
    this: void,
    boxPrefabId: ControlPrefabIndex | undefined,
    getWorldLayer: (this: void) => ClientUIBaseControl | undefined
  ): SceneRendererHost
  /** 创建轴对齐的世界矩形图元句柄 */
  createWorldRect(
    this: void,
    worldLayer: ClientUIBaseControl,
    boxPrefabId: ControlPrefabIndex | undefined,
    name: string
  ): RectHandle | undefined
  /** 创建支持中心旋转的世界矩形图元句柄 */
  createRotatedWorldRect(
    this: void,
    worldLayer: ClientUIBaseControl,
    boxPrefabId: ControlPrefabIndex | undefined,
    name: string
  ): RotatedRectHandle | undefined
  /** 创建可切换内置形状的世界特效精灵（中心定位 + 旋转 + RGBA，全部字段写前比对） */
  createShapeWorldSprite(
    this: void,
    worldLayer: ClientUIBaseControl,
    imagePrefabId: ControlPrefabIndex | undefined,
    name: string
  ): ShapeSpriteHandle | undefined
  /** 创建或复用静态图标控件（优先 ClientUIImageControl，缺失图片模板时回退文本框） */
  createSpriteIcon(
    this: void,
    parent: ClientUIBaseControl,
    imagePrefabId: ControlPrefabIndex | undefined,
    boxPrefabId: ControlPrefabIndex | undefined,
    name: string,
    initialIconId: number,
    fallbackBg?: ReturnType<ClientGlobals['Color']>,
    fallbackText?: string
  ): IconHandle | undefined
  /** 创建指定父容器内的鼠标 Hover 动效控制器（外框聚焦收缩 + 呼吸闪烁 + 按钮 Q 弹缩放） */
  createHoverController(
    this: void,
    parent: ClientUIBaseControl,
    boxPrefabId: ControlPrefabIndex | undefined,
    bindCursor: (
      this: void,
      control: ClickableControl,
      event: CursorEventType,
      callback: (this: void) => void
    ) => void,
    namePrefix: string
  ): HoverController
}

export function createUiKit(lua: ClientGlobals, root: ClientUIBaseControl): UiKit {
  const colors = {
    clear: lua.Color(0, 0, 0, 0),
    white: lua.Color(255, 255, 255, 255),
    gold: lua.Color(255, 224, 96, 255),
    red: lua.Color(255, 96, 96, 255),
    cyan: lua.Color(120, 240, 255, 255),
    emerald: lua.Color(82, 235, 165, 255),
    hudBg: lua.Color(12, 18, 28, 175),
    coin: lua.Color(255, 215, 40, 255),
    stone: lua.Color(80, 230, 255, 255),
    slash: lua.Color(255, 255, 210, 190),
    wave: lua.Color(80, 240, 255, 220),
    panelBg: lua.Color(16, 22, 34, 225),
    critOrange: lua.Color(255, 118, 28, 255),
    critOutline: lua.Color(98, 16, 4, 255),
    weakPurple: lua.Color(226, 132, 255, 255),
    weakOutline: lua.Color(48, 10, 76, 245),
    weakCritGold: lua.Color(255, 212, 48, 255),
    weakCritOutline: lua.Color(176, 20, 44, 255),
    defaultOutline: lua.Color(0, 0, 0, 220)
  }

  const alignMidH: TextHorizontalAlignment = lua.Enum.TextHorizontalAlignment.Middle
  const alignLeft: TextHorizontalAlignment = lua.Enum.TextHorizontalAlignment.Left
  const alignMidV: TextVerticalAlignment = lua.Enum.TextVerticalAlignment.Middle
  const alignTop: TextVerticalAlignment = lua.Enum.TextVerticalAlignment.Top

  const layerByName: Record<string, ClientUIBaseControl> = {}

  /** 安全设置静态图片，并在支持切片的图元上尝试开启拉伸模式 */
  function setStaticImageStretch(img: ClientUIImageControl, imageId: number): void {
    img.SetImage(lua.Enum.ImageSource.StaticReference, imageId)
    if (imageId <= 100006) return
    try {
      img.imageType = lua.Enum.ImageType.Stretch
    } catch {
      // 基础图元或不支持切片的图片不暴露 imageType 字段
    }
  }

  function spawnBox(
    parent: ClientUIBaseControl,
    boxPrefabId: ControlPrefabIndex | undefined,
    spec: BoxSpec
  ): ClientUITextBoxControl | undefined {
    if (boxPrefabId === undefined) return undefined
    const raw = lua.game.InstantiateClientUIControl(boxPrefabId, parent)
    if (!raw) return undefined
    raw.name = spec.name
    toTopLeft(raw)
    setBoxRect(raw, spec.x, spec.y, spec.w, spec.h)
    raw.SetActive(true)
    if (lua.helper.isControl(raw, 'ClientUITextBoxControl')) {
      const clampedFontSize = Math.max(
        UI_REF_CONSTANTS.MIN_FONT_SIZE,
        Math.min(UI_REF_CONSTANTS.MAX_FONT_SIZE, Math.round(spec.fontSize))
      )
      raw.bgColor = spec.bg
      raw.fontColor = spec.fontColor
      raw.fontSize = clampedFontSize
      raw.horizontalAlignment = spec.hAlign === 'center' ? alignMidH : alignLeft
      raw.verticalAlignment = spec.vAlign === 'top' ? alignTop : alignMidV
      raw.enableOutline = true
      raw.outlineColor = lua.Color(0, 0, 0, 220)
      raw.adaptiveFontSize = false
      raw.text = spec.text ?? ''
      return raw
    }
    return undefined
  }

  function findOrSpawnBox(
    parent: ClientUIBaseControl,
    boxPrefabId: ControlPrefabIndex | undefined,
    spec: BoxSpec
  ): ClientUITextBoxControl | undefined {
    return (
      lua.helper.findControl(parent, spec.name, 'ClientUITextBoxControl') ??
      spawnBox(parent, boxPrefabId, spec)
    )
  }

  function findOrSpawnRotatedBox(
    parent: ClientUIBaseControl,
    boxPrefabId: ControlPrefabIndex | undefined,
    spec: RotatedBoxSpec
  ): ClientUITextBoxControl | undefined {
    const ctrl = findOrSpawnBox(parent, boxPrefabId, {
      name: spec.name,
      x: 0,
      y: 0,
      w: spec.w,
      h: spec.h,
      bg: spec.bg,
      fontSize: 12,
      fontColor: colors.clear
    })
    if (!ctrl) return undefined
    ctrl.enableOutline = false
    ctrl.SetPivot(0.5, 0.5)
    ctrl.SetAnchoredPosition(spec.cx, -spec.cy)
    ctrl.SetSizeDelta(spec.w, spec.h)
    ctrl.SetLocalRotation(0, 0, -spec.rotDeg)
    return ctrl
  }

  function asClickable(ctrl: ClientUIBaseControl | undefined): ClickableControl | undefined {
    if (!ctrl) return undefined
    if (lua.helper.isControl(ctrl, 'ClientUICursorEventAreaControl')) {
      ctrl.raycastTarget = true
      return ctrl
    }
    if (lua.helper.isControl(ctrl, 'ClientUIPresetButtonControl')) {
      ctrl.interactable = true
      ctrl.raycastTarget = true
      return ctrl
    }
    return undefined
  }

  function findOrSpawnClickable(
    parent: ClientUIBaseControl,
    btnPrefabId: ControlPrefabIndex | undefined,
    name: string,
    x: number,
    y: number,
    w: number,
    h: number
  ): ClickableControl | undefined {
    const existing = asClickable(lua.helper.findControl(parent, name, 'ClientUIBaseControl'))
    if (existing) {
      toTopLeft(existing)
      setBoxRect(existing, x, y, w, h)
      existing.SetActive(true)
      return existing
    }
    if (btnPrefabId === undefined) return undefined
    const raw = lua.game.InstantiateClientUIControl(btnPrefabId, parent)
    const clickable = asClickable(raw)
    if (!clickable) return undefined
    clickable.name = name
    toTopLeft(clickable)
    setBoxRect(clickable, x, y, w, h)
    clickable.SetActive(true)
    return clickable
  }

  interface SolidRectControl {
    readonly ctrl: ClientUIBaseControl
    setColor(this: void, r: number, g: number, b: number, a: number): void
  }

  function spawnSolidRect(
    parent: ClientUIBaseControl,
    prefabId: ControlPrefabIndex | undefined,
    name: string
  ): SolidRectControl | undefined {
    const existing = parent.GetChild(name)
    const raw =
      existing ??
      (prefabId !== undefined ? lua.game.InstantiateClientUIControl(prefabId, parent) : undefined)
    if (!raw) return undefined
    raw.name = name
    toTopLeft(raw)
    raw.SetAnchoredPosition(0, 0)
    raw.SetSizeDelta(10, 10)
    raw.SetActive(true)
    if (lua.helper.isControl(raw, 'ClientUIImageControl')) {
      const img = raw
      setStaticImageStretch(img, UI_REF_CONSTANTS.SOLID_RECT_IMAGE_ID)
      img.imageColor = colors.clear
      return {
        ctrl: img,
        setColor(r: number, g: number, b: number, a: number) {
          img.imageColor = lua.Color(r, g, b, a)
        }
      }
    }
    if (lua.helper.isControl(raw, 'ClientUITextBoxControl')) {
      const box = raw
      box.enableOutline = false
      box.bgColor = colors.clear
      box.text = ''
      return {
        ctrl: box,
        setColor(r: number, g: number, b: number, a: number) {
          box.bgColor = lua.Color(r, g, b, a)
        }
      }
    }
    return undefined
  }

  function createRect(
    parent: ClientUIBaseControl,
    rectPrefabId: ControlPrefabIndex | undefined,
    name: string
  ): RectHandle | undefined {
    const rect = spawnSolidRect(parent, rectPrefabId, name)
    if (!rect) return undefined
    // 句柄级状态缓存：对象池每帧会对整池重复写入相同的显隐/坐标/尺寸/颜色，
    // 这里只在值真正变化时才跨脚本边界调用引擎（初值与 spawnSolidRect 的落地状态一致）
    let curActive = true
    let curX = 0
    let curY = 0
    let curW = 10
    let curH = 10
    let curR = -1
    let curG = -1
    let curB = -1
    let curA = -1
    return {
      SetActive(active: boolean) {
        if (active === curActive) return
        curActive = active
        rect.ctrl.SetActive(active)
      },
      SetAnchoredPosition(x: number, y: number) {
        if (x === curX && y === curY) return
        curX = x
        curY = y
        rect.ctrl.SetAnchoredPosition(x, y)
      },
      SetSizeDelta(w: number, h: number) {
        if (w === curW && h === curH) return
        curW = w
        curH = h
        rect.ctrl.SetSizeDelta(w, h)
      },
      setFillColor(rgba: Rgba) {
        const r = rgba[0]
        const g = rgba[1]
        const b = rgba[2]
        const a = rgba[3]
        if (r === curR && g === curG && b === curB && a === curA) return
        curR = r
        curG = g
        curB = b
        curA = a
        rect.setColor(r, g, b, a)
      }
    }
  }

  function readPrefabIndexFromControl(
    ctrl: ClientUIBaseControl | undefined
  ): ControlPrefabIndex | undefined {
    if (!ctrl) return undefined
    if (lua.helper.isControl(ctrl, 'ClientUIReferenceControl')) {
      const idx = ctrl.referencedPrefabIndex
      ctrl.SetActive(false)
      if (idx > 0) return idx
      return undefined
    }
    const idx = ctrl.prefabIndex
    ctrl.SetActive(false)
    if (idx > 0) return idx
    return undefined
  }

  function findControlByIdOrChildren(id: number): ClientUIBaseControl | undefined {
    if (id <= 0) return undefined
    const byRuntimeId = lua.game.GetClientUIControl(id)
    if (byRuntimeId) return byRuntimeId
    const children = root.GetChildren()
    for (let i = 0; i < children.length; i++) {
      const child = children[i]
      if ((child.id as number) === id || (child.prefabIndex as number) === id) {
        return child
      }
    }
    return undefined
  }

  function resolveControlPrefabIndex(
    paramIndex: number,
    refControlId: number,
    candidateNames: readonly string[]
  ): ControlPrefabIndex | undefined {
    if (paramIndex > 0) {
      return paramIndex
    }
    // 1) 优先尝试按配置常量 ID（运行时 ID / 子节点 ID）获取引用控件并读取 referencedPrefabIndex
    const byId = readPrefabIndexFromControl(findControlByIdOrChildren(refControlId))
    if (byId !== undefined) return byId
    // 2) 若编辑器的控件 ID 与运行时 ID 不一致，则按引用控件名称回退定位并读取模板索引
    for (let i = 0; i < candidateNames.length; i++) {
      const child = root.GetChild(candidateNames[i])
      const idx = readPrefabIndexFromControl(child)
      if (idx !== undefined) return idx
    }
    return undefined
  }

  function findOrCreateLayer(
    layerPrefabId: ControlPrefabIndex | undefined,
    name: string,
    width: number = CONFIG.SCREEN.WIDTH,
    height: number = CONFIG.SCREEN.HEIGHT
  ): ClientUIBaseControl | undefined {
    const existing = root.GetChild(name)
    const raw =
      existing ??
      (layerPrefabId !== undefined
        ? lua.game.InstantiateClientUIControl(layerPrefabId, root)
        : undefined)
    if (!raw) return undefined
    raw.name = name
    toTopLeft(raw)
    setBoxRect(raw, 0, 0, width, height)
    raw.SetActive(true)
    if (lua.helper.isControl(raw, 'ClientUIImageControl')) {
      setStaticImageStretch(raw, UI_REF_CONSTANTS.SOLID_RECT_IMAGE_ID)
      raw.imageColor = colors.clear
      return raw
    }
    if (lua.helper.isControl(raw, 'ClientUITextBoxControl')) {
      raw.enableOutline = false
      raw.bgColor = colors.clear
      raw.fontColor = colors.white
      raw.fontSize = 14
      raw.text = ''
      return raw
    }
    return raw
  }

  function createRotatedRect(
    parent: ClientUIBaseControl,
    rectPrefabId: ControlPrefabIndex | undefined,
    name: string
  ): RotatedRectHandle | undefined {
    const rect = spawnSolidRect(parent, rectPrefabId, name)
    if (!rect) return undefined
    rect.ctrl.SetPivot(0.5, 0.5)
    rect.ctrl.SetLocalRotation(0, 0, 0)
    // 句柄级状态缓存：骨骼部件每帧全量回写，绝大多数尺寸/颜色/旋转并未变化，仅在变化时调用引擎
    // （上方已把旋转显式归零，保证缓存初值与控件真实状态一致）
    let curActive = true
    let curX = 0
    let curY = 0
    let curW = 10
    let curH = 10
    let curRot = 0
    let curRotX = 0
    let curRotY = 0
    let curR = -1
    let curG = -1
    let curB = -1
    let curA = -1
    return {
      SetActive(active: boolean) {
        if (active === curActive) return
        curActive = active
        rect.ctrl.SetActive(active)
      },
      SetTransform(
        cx: number,
        cy: number,
        w: number,
        h: number,
        rotDeg: number,
        rotX = 0,
        rotY = 0
      ) {
        if (cx !== curX || cy !== curY) {
          curX = cx
          curY = cy
          rect.ctrl.SetAnchoredPosition(cx, -cy)
        }
        if (w !== curW || h !== curH) {
          curW = w
          curH = h
          rect.ctrl.SetSizeDelta(w, h)
        }
        if (rotDeg !== curRot || rotX !== curRotX || rotY !== curRotY) {
          curRot = rotDeg
          curRotX = rotX
          curRotY = rotY
          rect.ctrl.SetLocalRotation(rotX, rotY, -rotDeg)
        }
      },
      SetRgba(r: number, g: number, b: number, a: number) {
        if (r === curR && g === curG && b === curB && a === curA) return
        curR = r
        curG = g
        curB = b
        curA = a
        rect.setColor(r, g, b, a)
      }
    }
  }

  return {
    colors,

    rgba(r: number, g: number, b: number, a: number) {
      return lua.Color(r, g, b, a)
    },

    resolveBoxPrefabIndex(paramIndex: number): ControlPrefabIndex | undefined {
      return resolveControlPrefabIndex(paramIndex, UI_REF_CONSTANTS.TEXT_REF_CONTROL_ID, [
        UI_REF_CONSTANTS.TEXT_REF_NAME,
        'BoxRef',
        '引用文本框',
        'BoxTpl'
      ])
    },

    resolveImagePrefabIndex(paramIndex: number): ControlPrefabIndex | undefined {
      return resolveControlPrefabIndex(paramIndex, UI_REF_CONSTANTS.IMAGE_REF_CONTROL_ID, [
        UI_REF_CONSTANTS.IMAGE_REF_NAME,
        'ImgRef',
        '引用图片',
        'ImgTpl'
      ])
    },

    resolveClickablePrefabIndex(paramIndex: number): ControlPrefabIndex | undefined {
      return resolveControlPrefabIndex(paramIndex, 0, [
        'BtnRef',
        'BtnTpl',
        '按钮引用控件',
        '点击引用控件',
        '光标检测引用控件',
        '引用按钮',
        '引用光标检测区域'
      ])
    },

    findOrSpawnClickable,

    findOrSpawnRotatedBox,

    findOrSpawnBox,

    findOrCreateWorldLayer(
      layerPrefabId: ControlPrefabIndex | undefined,
      width?: number,
      height?: number
    ): ClientUIBaseControl | undefined {
      return findOrCreateLayer(layerPrefabId, 'WorldLayer', width, height)
    },

    findOrCreateHudLayer(
      layerPrefabId: ControlPrefabIndex | undefined,
      width?: number,
      height?: number
    ): ClientUIBaseControl | undefined {
      return findOrCreateLayer(layerPrefabId, 'HudLayer', width, height)
    },

    findOrCreateNamedLayer(
      layerPrefabId: ControlPrefabIndex | undefined,
      name: string,
      width?: number,
      height?: number
    ): ClientUIBaseControl | undefined {
      return findOrCreateLayer(layerPrefabId, name, width, height)
    },

    createSceneHost(
      rectPrefabId: ControlPrefabIndex | undefined,
      getWorldLayer: (this: void) => ClientUIBaseControl | undefined
    ): SceneRendererHost {
      return {
        createLayer(name: string): LayerHandle | undefined {
          const layer = findOrCreateLayer(rectPrefabId, name)
          if (!layer) return undefined
          layerByName[name] = layer
          let curX = 0
          let curY = 0
          let curW: number = CONFIG.SCREEN.WIDTH
          let curH: number = CONFIG.SCREEN.HEIGHT
          return {
            name,
            SetAnchoredPosition(x: number, y: number) {
              if (x === curX && y === curY) return
              curX = x
              curY = y
              layer.SetAnchoredPosition(x, y)
            },
            SetSizeDelta(w: number, h: number) {
              if (w === curW && h === curH) return
              curW = w
              curH = h
              layer.SetSizeDelta(w, h)
            }
          }
        },
        createLayerRect(layer: LayerHandle, name: string): RectHandle | undefined {
          const parentCtrl: ClientUIBaseControl | undefined = layerByName[layer.name]
          if (parentCtrl === undefined) return undefined
          return createRect(parentCtrl, rectPrefabId, name)
        },
        createWorldRect(name: string): RectHandle | undefined {
          const worldLayer = getWorldLayer()
          if (!worldLayer) return undefined
          return createRect(worldLayer, rectPrefabId, name)
        },
        createWorldRotatedRect(name: string): RotatedRectHandle | undefined {
          const worldLayer = getWorldLayer()
          if (!worldLayer) return undefined
          return createRotatedRect(worldLayer, rectPrefabId, name)
        }
      }
    },

    createWorldRect(
      worldLayer: ClientUIBaseControl,
      boxPrefabId: ControlPrefabIndex | undefined,
      name: string
    ): RectHandle | undefined {
      return createRect(worldLayer, boxPrefabId, name)
    },

    createRotatedWorldRect(
      worldLayer: ClientUIBaseControl,
      rectPrefabId: ControlPrefabIndex | undefined,
      name: string
    ): RotatedRectHandle | undefined {
      return createRotatedRect(worldLayer, rectPrefabId, name)
    },

    createShapeWorldSprite(
      worldLayer: ClientUIBaseControl,
      imagePrefabId: ControlPrefabIndex | undefined,
      name: string
    ): ShapeSpriteHandle | undefined {
      const rect = spawnSolidRect(worldLayer, imagePrefabId, name)
      if (!rect) return undefined
      rect.ctrl.SetPivot(0.5, 0.5)
      rect.ctrl.SetLocalRotation(0, 0, 0)
      const img = lua.helper.isControl(rect.ctrl, 'ClientUIImageControl') ? rect.ctrl : undefined
      // 句柄级状态缓存（初值与 spawnSolidRect 落地状态一致：纯色矩形、10×10、无旋转、透明）
      let curActive = true
      let curShape = UI_REF_CONSTANTS.SOLID_RECT_IMAGE_ID as number
      let curX = 0
      let curY = 0
      let curW = 10
      let curH = 10
      let curRot = 0
      let curRotX = 0
      let curRotY = 0
      let curR = -1
      let curG = -1
      let curB = -1
      let curA = -1
      return {
        SetActive(active: boolean) {
          if (active === curActive) return
          curActive = active
          rect.ctrl.SetActive(active)
        },
        SetShape(imageId: number) {
          if (imageId === curShape || img === undefined) return
          curShape = imageId
          img.SetImage(lua.Enum.ImageSource.StaticReference, imageId)
        },
        SetTransform(
          cx: number,
          cy: number,
          w: number,
          h: number,
          rotDeg: number,
          rotX = 0,
          rotY = 0
        ) {
          if (cx !== curX || cy !== curY) {
            curX = cx
            curY = cy
            rect.ctrl.SetAnchoredPosition(cx, -cy)
          }
          if (w !== curW || h !== curH) {
            curW = w
            curH = h
            rect.ctrl.SetSizeDelta(w, h)
          }
          if (rotDeg !== curRot || rotX !== curRotX || rotY !== curRotY) {
            curRot = rotDeg
            curRotX = rotX
            curRotY = rotY
            rect.ctrl.SetLocalRotation(rotX, rotY, -rotDeg)
          }
        },
        SetRgba(r: number, g: number, b: number, a: number) {
          if (r === curR && g === curG && b === curB && a === curA) return
          curR = r
          curG = g
          curB = b
          curA = a
          rect.setColor(r, g, b, a)
        }
      }
    },

    createSpriteIcon(
      parent: ClientUIBaseControl,
      imagePrefabId: ControlPrefabIndex | undefined,
      boxPrefabId: ControlPrefabIndex | undefined,
      name: string,
      initialIconId: number,
      fallbackBg?: ReturnType<ClientGlobals['Color']>,
      fallbackText?: string
    ): IconHandle | undefined {
      const existing = parent.GetChild(name)
      const prefabId = imagePrefabId ?? boxPrefabId
      const raw =
        existing ??
        (prefabId !== undefined ? lua.game.InstantiateClientUIControl(prefabId, parent) : undefined)
      if (!raw) return undefined
      raw.name = name
      toTopLeft(raw)
      raw.SetAnchoredPosition(0, 0)
      raw.SetSizeDelta(24, 24)
      raw.SetActive(true)

      raw.SetLocalRotation(0, 0, 0)
      raw.SetLocalScale(1, 1, 1)
      // 句柄级状态缓存：图标每帧重复写入相同的轴心/坐标/尺寸/旋转/缩放/染色，仅在变化时调用引擎
      // （初值与上方 toTopLeft + 坐标/尺寸/旋转/缩放显式归位后的落地状态一致）
      let curActive = true
      let curCentered = false
      let curX = 0
      let curY = 0
      let curW = 24
      let curH = 24
      let curRot = 0
      let curScale = 1
      const applyPose = (
        ctrl: ClientUIBaseControl,
        centered: boolean,
        x: number,
        y: number,
        w: number,
        h: number,
        rot: number,
        scale: number
      ): void => {
        if (centered !== curCentered) {
          curCentered = centered
          if (centered) {
            ctrl.SetPivot(0.5, 0.5)
          } else {
            ctrl.SetPivot(0, 1)
          }
        }
        if (x !== curX || y !== curY) {
          curX = x
          curY = y
          ctrl.SetAnchoredPosition(x, y)
        }
        if (w !== curW || h !== curH) {
          curW = w
          curH = h
          ctrl.SetSizeDelta(w, h)
        }
        if (rot !== curRot) {
          curRot = rot
          ctrl.SetLocalRotation(0, 0, rot)
        }
        if (scale !== curScale) {
          curScale = scale
          ctrl.SetLocalScale(scale, scale, 1)
        }
      }

      if (lua.helper.isControl(raw, 'ClientUIImageControl')) {
        const img = raw
        let lastIconId = initialIconId
        let curTint: ReturnType<ClientGlobals['Color']> = colors.white
        let curFill = -1
        setStaticImageStretch(img, initialIconId)
        img.imageColor = colors.white
        return {
          SetActive(active: boolean) {
            if (active === curActive) return
            curActive = active
            img.SetActive(active)
          },
          SetRect(x: number, y: number, w: number, h: number) {
            applyPose(img, false, x, -y, w, h, 0, 1)
          },
          SetTint(color: ReturnType<ClientGlobals['Color']>) {
            if (color === curTint) return
            curTint = color
            img.imageColor = color
          },
          SetCenterPose(
            cx: number,
            cy: number,
            w: number,
            h: number,
            rotDeg?: number,
            scale?: number
          ) {
            applyPose(img, true, cx, -cy, w, h, -(rotDeg ?? 0), scale ?? 1)
          },
          SetSprite(iconId: number) {
            if (iconId !== lastIconId) {
              lastIconId = iconId
              img.SetImage(lua.Enum.ImageSource.StaticReference, iconId)
            }
          },
          SetFillRadial360(ratio: number) {
            const clamped = ratio < 0 ? 0 : ratio > 1 ? 1 : ratio
            if (clamped === curFill) return
            curFill = clamped
            img.enableMask = true
            img.SetFillRadial360(lua.Enum.ImageFillRadialType.Top, clamped)
          }
        }
      }

      if (lua.helper.isControl(raw, 'ClientUITextBoxControl')) {
        const box = raw
        let curBg: ReturnType<ClientGlobals['Color']> = fallbackBg ?? colors.coin
        let curText = fallbackText ?? '$'
        box.bgColor = curBg
        box.fontColor = colors.white
        box.fontSize = 14
        box.horizontalAlignment = alignMidH
        box.verticalAlignment = alignMidV
        box.enableOutline = true
        box.outlineColor = lua.Color(0, 0, 0, 220)
        box.text = curText
        return {
          SetActive(active: boolean) {
            if (active === curActive) return
            curActive = active
            box.SetActive(active)
          },
          SetRect(x: number, y: number, w: number, h: number) {
            applyPose(box, false, x, -y, w, h, 0, 1)
          },
          SetTint(color: ReturnType<ClientGlobals['Color']>) {
            if (color === curBg) return
            curBg = color
            box.bgColor = color
          },
          SetCenterPose(
            cx: number,
            cy: number,
            w: number,
            h: number,
            rotDeg?: number,
            scale?: number
          ) {
            applyPose(box, true, cx, -cy, w, h, -(rotDeg ?? 0), scale ?? 1)
          },
          SetSprite(_iconId: number, nextBg: ReturnType<ClientGlobals['Color']>, nextText: string) {
            if (nextBg !== curBg) {
              curBg = nextBg
              box.bgColor = nextBg
            }
            if (nextText !== curText) {
              curText = nextText
              box.text = nextText
            }
          }
        }
      }

      return undefined
    },

    createHoverController(
      parent: ClientUIBaseControl,
      boxPrefabId: ControlPrefabIndex | undefined,
      bindCursor: (
        this: void,
        control: ClickableControl,
        event: CursorEventType,
        callback: (this: void) => void
      ) => void,
      namePrefix: string
    ): HoverController {
      const frameBars: ClientUITextBoxControl[] = []
      const makeFrameBar = (suffix: string): ClientUITextBoxControl | undefined => {
        const bar = findOrSpawnBox(parent, boxPrefabId, {
          name: `${namePrefix}_HoverRim_${suffix}`,
          x: 0,
          y: 0,
          w: 10,
          h: 3,
          bg: colors.gold,
          fontSize: 10,
          fontColor: colors.clear
        })
        if (bar) {
          bar.enableOutline = false
          bar.SetActive(false)
          frameBars.push(bar)
        }
        return bar
      }

      const rimTop = makeFrameBar('Top')
      const rimBot = makeFrameBar('Bot')
      const rimLeft = makeFrameBar('Left')
      const rimRight = makeFrameBar('Right')

      interface HoverEntry {
        readonly clickCtrl: ClickableControl
        readonly targetCtrl: ClientUIBaseControl
        reset(this: void, immediate: boolean): void
        setRect(this: void, x: number, y: number, w: number, h: number): void
      }

      const entries: HoverEntry[] = []
      let activeEntry: HoverEntry | undefined
      let activeAccent: readonly [number, number, number] = [255, 224, 96]
      let hoverAllowed = true
      const frameTweens: Tween[] = []

      const killFrameTweens = (): void => {
        for (let i = 0; i < frameTweens.length; i++) {
          frameTweens[i].Kill(false)
        }
        frameTweens.length = 0
      }

      const hideFrame = (): void => {
        killFrameTweens()
        for (let i = 0; i < frameBars.length; i++) {
          frameBars[i].SetActive(false)
        }
      }

      const showFrameForRect = (
        fx: number,
        fy: number,
        fw: number,
        fh: number,
        accent: readonly [number, number, number]
      ): void => {
        if (!rimTop && !rimBot && !rimLeft && !rimRight) return
        killFrameTweens()
        activeAccent = accent
        const t = 3
        const expand = 8
        const dur = 0.11
        const ease = lua.Enum.EaseType.OutQuad
        const initColor = lua.Color(accent[0], accent[1], accent[2], 245)

        const animateBar = (
          bar: ClientUITextBoxControl | undefined,
          sx: number,
          sy: number,
          sw: number,
          sh: number,
          tx: number,
          ty: number,
          tw: number,
          th: number
        ): void => {
          if (!bar) return
          bar.bgColor = initColor
          setBoxRect(bar, sx, sy, sw, sh)
          bar.SetActive(true)
          bar.SetAsLastSibling()
          const twAnim = lua.game
            .Tween(
              bar,
              {
                anchoredPositionX: tx,
                anchoredPositionY: -ty,
                sizeDeltaX: tw,
                sizeDeltaY: th
              },
              dur
            )
            .SetEase(ease)
            .Play()
          frameTweens.push(twAnim)
        }

        animateBar(rimTop, fx - expand, fy - expand, fw + expand * 2, t, fx, fy, fw, t)
        animateBar(
          rimBot,
          fx - expand,
          fy + fh - t + expand,
          fw + expand * 2,
          t,
          fx,
          fy + fh - t,
          fw,
          t
        )
        animateBar(
          rimLeft,
          fx - expand,
          fy - expand + t,
          t,
          fh + expand * 2 - t * 2,
          fx,
          fy + t,
          t,
          Math.max(2, fh - t * 2)
        )
        animateBar(
          rimRight,
          fx + fw - t + expand,
          fy - expand + t,
          t,
          fh + expand * 2 - t * 2,
          fx + fw - t,
          fy + t,
          t,
          Math.max(2, fh - t * 2)
        )
      }

      const clearActive = (): void => {
        if (activeEntry) {
          activeEntry.reset(true)
          activeEntry = undefined
        }
        hideFrame()
      }

      return {
        attach(
          clickCtrl: ClickableControl | undefined,
          targetCtrl: ClientUIBaseControl | undefined,
          accentRgb?: readonly [number, number, number]
        ): void {
          if (!clickCtrl || !targetCtrl) return
          const liftY = 2
          const accent = accentRgb ?? [255, 224, 96]

          let baseX = 0
          let baseY = 0
          let w = 8
          let h = 8
          let hoverScale = 1.04
          let pressScale = 0.95
          let fx = 0
          let fy = 0
          let fw = 8
          let fh = 8

          const computeGeometry = (bx: number, topY: number, bw: number, bh: number): void => {
            baseX = bx
            baseY = -topY
            w = Math.max(8, bw)
            h = Math.max(8, bh)
            hoverScale = w >= 280 ? 1.018 : w >= 120 ? 1.04 : 1.06
            pressScale = w >= 280 ? 0.992 : 0.95
            const halfGrowX = w * (hoverScale - 1) * 0.5
            const halfGrowY = h * (hoverScale - 1) * 0.5
            // 确保外围高亮框严格位于热区矩形外侧，不遮挡内部点击检测
            fx = baseX - halfGrowX - 4
            fy = Math.min(topY, topY - liftY - halfGrowY) - 4
            fw = w + (halfGrowX + 4) * 2
            const botEdge = Math.max(topY + h, topY + h - liftY + halfGrowY) + 4
            fh = botEdge - fy
          }

          const [initX, initY] = targetCtrl.GetAnchoredPosition()
          const [initW, initH] = targetCtrl.GetSizeDelta()
          computeGeometry(initX, -initY, initW, initH)

          let isHovered = false
          let isPressed = false
          let targetTween: Tween | undefined

          const applyPose = (
            scale: number,
            yShift: number,
            dur: number,
            ease: EaseType | undefined
          ): void => {
            if (!targetCtrl.alive) return
            const tx = baseX - w * (scale - 1) * 0.5
            const ty = baseY + h * (scale - 1) * 0.5 + yShift
            if (targetTween) {
              targetTween.Kill(false)
              targetTween = undefined
            }
            if (dur <= 0 || !ease) {
              targetCtrl.SetLocalScale(scale, scale, 1)
              targetCtrl.SetAnchoredPosition(tx, ty)
              return
            }
            targetTween = lua.game
              .Tween(
                targetCtrl,
                {
                  localScaleX: scale,
                  localScaleY: scale,
                  anchoredPositionX: tx,
                  anchoredPositionY: ty
                },
                dur
              )
              .SetEase(ease)
              .Play()
          }

          const entry: HoverEntry = {
            clickCtrl,
            targetCtrl,
            reset(immediate: boolean): void {
              isHovered = false
              isPressed = false
              if (immediate) {
                applyPose(1, 0, 0, undefined)
              } else {
                applyPose(1, 0, 0.1, lua.Enum.EaseType.OutQuad)
              }
            },
            setRect(x: number, y: number, width: number, height: number): void {
              const nw = Math.max(8, width)
              const nh = Math.max(8, height)
              if (baseX === x && baseY === -y && w === nw && h === nh) {
                return
              }
              computeGeometry(x, y, nw, nh)
              if (isPressed) {
                applyPose(pressScale, -1, 0, undefined)
              } else if (isHovered && activeEntry === entry && hoverAllowed) {
                applyPose(hoverScale, liftY, 0, undefined)
                showFrameForRect(fx, fy, fw, fh, accent)
              } else {
                applyPose(1, 0, 0, undefined)
              }
            }
          }
          entries.push(entry)

          bindCursor(clickCtrl, lua.Enum.CursorEventType.CursorEnter, () => {
            if (!hoverAllowed) return
            // 若目标控件在静止期由外部直接改过坐标/尺寸，进入悬停前先同步真实静止矩形
            if (!isHovered && !isPressed && !targetTween) {
              const [curX, curY] = targetCtrl.GetAnchoredPosition()
              const [curW, curH] = targetCtrl.GetSizeDelta()
              if (curW > 0 && curH > 0) {
                computeGeometry(curX, -curY, curW, curH)
              }
            }
            isHovered = true
            isPressed = false
            activeEntry = entry
            applyPose(hoverScale, liftY, 0.12, lua.Enum.EaseType.OutBack)
            showFrameForRect(fx, fy, fw, fh, accent)
          })

          bindCursor(clickCtrl, lua.Enum.CursorEventType.CursorExit, () => {
            isHovered = false
            isPressed = false
            applyPose(1, 0, 0.1, lua.Enum.EaseType.OutQuad)
            if (activeEntry === entry) {
              activeEntry = undefined
              hideFrame()
            }
          })

          bindCursor(clickCtrl, lua.Enum.CursorEventType.CursorDown, () => {
            isPressed = true
            applyPose(pressScale, -1, 0.06, lua.Enum.EaseType.OutQuad)
          })

          bindCursor(clickCtrl, lua.Enum.CursorEventType.CursorUp, () => {
            if (!isPressed) return
            isPressed = false
            if (hoverAllowed && isHovered) {
              applyPose(hoverScale, liftY, 0.08, lua.Enum.EaseType.OutQuad)
            } else {
              applyPose(1, 0, 0.08, lua.Enum.EaseType.OutQuad)
            }
          })
        },

        setRect(
          clickCtrl: ClickableControl | undefined,
          x: number,
          y: number,
          w: number,
          h: number
        ): void {
          if (!clickCtrl) return
          for (let i = 0; i < entries.length; i++) {
            if (entries[i].clickCtrl === clickCtrl) {
              entries[i].setRect(x, y, w, h)
              return
            }
          }
        },

        sync(worldTime: number, allowHover: boolean): void {
          hoverAllowed = allowHover
          if (!allowHover) {
            if (activeEntry) clearActive()
            return
          }
          if (!activeEntry) return
          const c = activeEntry.clickCtrl
          const t = activeEntry.targetCtrl
          if (!c.alive || !t.alive || !c.activeInHierarchy || !t.activeInHierarchy) {
            clearActive()
            return
          }
          const pulse = 0.5 + 0.5 * Math.sin(worldTime * 7.5)
          const r = Math.min(
            255,
            Math.round(activeAccent[0] + (255 - activeAccent[0]) * pulse * 0.45)
          )
          const g = Math.min(
            255,
            Math.round(activeAccent[1] + (255 - activeAccent[1]) * pulse * 0.45)
          )
          const b = Math.min(
            255,
            Math.round(activeAccent[2] + (255 - activeAccent[2]) * pulse * 0.45)
          )
          const alpha = Math.round(188 + 67 * pulse)
          const glowColor = lua.Color(r, g, b, alpha)
          for (let i = 0; i < frameBars.length; i++) {
            frameBars[i].bgColor = glowColor
          }
        },

        isHovering(): boolean {
          if (!hoverAllowed || !activeEntry) return false
          const c = activeEntry.clickCtrl
          const t = activeEntry.targetCtrl
          if (!c.alive || !t.alive || !c.activeInHierarchy || !t.activeInHierarchy) {
            clearActive()
            return false
          }
          return true
        },

        clear(): void {
          clearActive()
        }
      }
    }
  }
}
