/**
 * 冒险岛风 2D RPG - 世界实体、纸娃娃部件与战斗飘字渲染器
 */

import type {
  ClientUIBaseControl,
  ClientUITextBoxControl,
  ControlPrefabIndex
} from 'genshin-ts/runtime/lua'

import {
  appendHeroEntityRig,
  DEFAULT_HERO_ID,
  getHeroCombatBehavior,
  getHeroKit,
  getHeroProto,
  getMoveDef,
  SP_CONFIG,
  STAMINA_CONFIG,
  type RigBox
} from './characters/index'
import { appendSuperArmorAuraBoxes } from './characters/rig_utils'
import { CONFIG, UI_REF_CONSTANTS } from './config'
import {
  clamp01,
  easeOutCubic,
  fxGlow,
  fxPetal,
  fxSparkBurst,
  fxStreak,
  type Rgb,
  type ShapeEmit
} from './fx_shapes'
import type { Rgba } from './maps/types'
import type { RectHandle } from './scene_renderer'
import {
  setBoxRect,
  type BoxSpec,
  type RotatedRectHandle,
  type ShapeSpriteHandle,
  type UiKit
} from './ui/ui_kit'
import { type MapleWorld } from './world'
import { getPlayerAttackDebugRect } from './world/combat'
import { isSameInstancePeer } from './world/multiplayer'
import { PVP_GLOBAL, PVP_MATCH } from './world/pvp_rules'
import { KOTH_MATCH, KOTH_ZONES } from './world/smash/koth_rules'
import {
  getSmashKnockTier,
  isArenaBattleMapId,
  KOTH_ARENA_MAP_ID,
  SMASH_BLAST
} from './world/smash/smash_rules'
import type { DebugHitboxRect, PlayerState } from './world/types'
import { clamp, measureTextDisplayUnits, truncateDisplayName } from './world/utils'
import { findZoneAtX } from './world/zones'

const FX_IMG_CIRCLE = UI_REF_CONSTANTS.SHAPE_CIRCLE_ID
const FX_IMG_TRI = UI_REF_CONSTANTS.SHAPE_TRIANGLE_ID
const FX_IMG_RING = UI_REF_CONSTANTS.SHAPE_RING_ID
const FX_IMG_RECT = UI_REF_CONSTANTS.SOLID_RECT_IMAGE_ID
const FX_IMG_STAR5 = 100005

const POOL = {
  BOSS_FX: 48,
  /** 形状特效池（圆 / 三角 / 四角星 / 圆环 / 柔光） */
  SHAPE_FX: 96,
  PLAYER_PARTS: 340,
  REMOTE_PLAYERS: 3,
  REMOTE_PLAYER_PARTS: 540,
  WAVES: 6,
  DMG_TEXTS: 20,
  DEBUG_EDGES: 16
} as const

/** 深渊流派形状特效配色 */
const FXC = {
  PETAL: [246, 150, 214] as Rgb,
  PETAL_LIGHT: [255, 218, 242] as Rgb,
  PETAL_DEEP: [214, 112, 196] as Rgb,
  ARCANE: [192, 132, 252] as Rgb,
  FUSE: [255, 170, 140] as Rgb,
  GOLD: [255, 214, 120] as Rgb,
  SHADOW: [124, 92, 200] as Rgb,
  SHADOW_GOLD: [255, 214, 110] as Rgb,
  STORM: [150, 140, 255] as Rgb,
  STORM_CORE: [224, 242, 254] as Rgb,
  FLASH: [210, 240, 255] as Rgb,
  WHITE: [255, 255, 255] as Rgb,
  HEAVY: [255, 158, 48] as Rgb,
  HEAVY_LIGHT: [255, 214, 130] as Rgb,
  BASTION: [52, 211, 153] as Rgb,
  BASTION_LIGHT: [167, 243, 208] as Rgb,
  GALE: [94, 234, 212] as Rgb,
  GALE_LIGHT: [190, 250, 240] as Rgb,
  ICE: [125, 211, 252] as Rgb,
  ICE_LIGHT: [224, 246, 255] as Rgb,
  FIRE: [255, 120, 40] as Rgb,
  FIRE_LIGHT: [255, 214, 120] as Rgb,
  BLOOD: [225, 29, 72] as Rgb,
  BLOOD_LIGHT: [254, 180, 196] as Rgb,
  THORN: [52, 211, 153] as Rgb,
  TIDE: [120, 170, 255] as Rgb,
  EMERALD: [74, 222, 128] as Rgb
} as const

const DEBUG_PLAYER_COLORS: Record<DebugHitboxRect['phase'], Rgba> = {
  ready: [80, 230, 170, 150],
  windup: [255, 220, 80, 210],
  active: [60, 255, 130, 245]
}

function fitWorldLabelWidth(
  text: string,
  fontSize: number,
  padX: number,
  minW: number,
  maxW: number
): number {
  const est = Math.ceil(measureTextDisplayUnits(text) * fontSize * 0.56) + padX
  return clamp(est, minW, maxW)
}

function writeDebugEdge(
  out: RigBox[],
  idx: number,
  cx: number,
  cy: number,
  w: number,
  h: number,
  col: Rgba
): number {
  if (idx >= out.length) {
    out.push({
      x: cx,
      y: cy,
      w,
      h,
      rot: 0,
      r: col[0],
      g: col[1],
      b: col[2],
      a: col[3]
    })
    return idx + 1
  }
  const box = out[idx]
  box.x = cx
  box.y = cy
  box.w = w
  box.h = h
  box.rot = 0
  box.r = col[0]
  box.g = col[1]
  box.b = col[2]
  box.a = col[3]
  return idx + 1
}

function appendDebugOutline(
  out: RigBox[],
  startCount: number,
  rect: DebugHitboxRect,
  col: Rgba,
  thickness: number
): number {
  const w = Math.max(thickness * 2, rect.w)
  const h = Math.max(thickness * 2, rect.h)
  const t = Math.min(thickness, w * 0.5, h * 0.5)
  let count = startCount
  count = writeDebugEdge(out, count, rect.x + w * 0.5, rect.y + t * 0.5, w, t, col)
  count = writeDebugEdge(out, count, rect.x + w * 0.5, rect.y + h - t * 0.5, w, t, col)
  count = writeDebugEdge(out, count, rect.x + t * 0.5, rect.y + h * 0.5, t, h, col)
  count = writeDebugEdge(out, count, rect.x + w - t * 0.5, rect.y + h * 0.5, t, h, col)
  return count
}

const C_MP_HP_BG: Rgba = [22, 26, 36, 220]
const C_MP_HP_DEAD: Rgba = [180, 60, 70, 230]
const C_MP_HP_HOST: Rgba = [255, 200, 70, 240]
const C_MP_HP_ALIVE: Rgba = [90, 230, 150, 240]
const C_PVP_STAMINA_BG: Rgba = [16, 20, 32, 225]
const C_PVP_DODGE_FILL: Rgba = [242, 206, 68, 245]
const C_PVP_WARN_FILL: Rgba = [244, 134, 44, 245]
const C_PVP_BROKEN_FILL: Rgba = [228, 56, 70, 245]
const C_SMASH_LETHAL: Rgba = [248, 82, 82, 255]
const C_SMASH_DANGER: Rgba = [251, 146, 60, 255]
const C_SMASH_WARN: Rgba = [250, 204, 21, 255]
const C_SMASH_SAFE: Rgba = [226, 238, 255, 255]
const C_MP_BLUE: Rgba = [80, 210, 255, 240]

/** 同步旋转骨骼池并返回本帧已用数量（下一帧作为 `prevUsed` 高水位传回，避免全池隐藏扫描） */
function syncRotatedRigPool(
  pool: RotatedRectHandle[],
  boxes: readonly RigBox[],
  count: number,
  prevUsed: number
): number {
  const maxActive = Math.min(count, pool.length)
  for (let i = 0; i < maxActive; i++) {
    const rb = boxes[i]
    const handle = pool[i]
    handle.SetActive(true)
    handle.SetTransform(rb.x, rb.y, rb.w, rb.h, rb.rot)
    handle.SetRgba(rb.r, rb.g, rb.b, rb.a)
  }
  const end = Math.min(prevUsed, pool.length)
  for (let i = maxActive; i < end; i++) {
    pool[i].SetActive(false)
  }
  return maxActive
}

function syncShapeRigPool(
  pool: ShapeSpriteHandle[],
  boxes: readonly RigBox[],
  count: number,
  prevUsed: number
): number {
  const maxActive = Math.min(count, pool.length)
  for (let i = 0; i < maxActive; i++) {
    const rb = boxes[i]
    const handle = pool[i]
    handle.SetActive(true)
    handle.SetShape(rb.img ?? 100001)
    handle.SetTransform(rb.x, rb.y, rb.w, rb.h, rb.rot)
    handle.SetRgba(rb.r, rb.g, rb.b, rb.a)
  }
  const end = Math.min(prevUsed, pool.length)
  for (let i = maxActive; i < end; i++) {
    pool[i].SetActive(false)
  }
  return maxActive
}

/** 各对象池上一帧的已用数量（高水位）。池内部件创建时均为隐藏态，故初值为 0 */
interface PoolUsage {
  playerRig: number
  remoteRig: number
  bossFx: number
  shapeFx: number
  debugBox: number
}

/** 形状特效池的单帧暂存项 */
interface ShapeBox {
  img: number
  x: number
  y: number
  w: number
  h: number
  rot: number
  rotX: number
  r: number
  g: number
  b: number
  a: number
}

/** 同步形状特效池：前 count 个按暂存项写入，其余只隐藏到上一帧高水位为止 */
function syncShapePool(
  pool: ShapeSpriteHandle[],
  boxes: readonly ShapeBox[],
  count: number,
  prevUsed: number
): number {
  const maxActive = Math.min(count, pool.length)
  for (let i = 0; i < maxActive; i++) {
    const sb = boxes[i]
    const handle = pool[i]
    handle.SetActive(true)
    handle.SetShape(sb.img)
    handle.SetTransform(sb.x, sb.y, sb.w, sb.h, sb.rot, sb.rotX, 0)
    handle.SetRgba(sb.r, sb.g, sb.b, sb.a)
  }
  const end = Math.min(prevUsed, pool.length)
  for (let i = maxActive; i < end; i++) {
    pool[i].SetActive(false)
  }
  return maxActive
}

/** 世界实体渲染器（传送门、NPC、怪物、掉落物、剑气波、刀光、角色与 Boss 骨骼及飘字） */
export interface EntityRenderer {
  /** 预创建或绑定各类实体及旋转骨骼所需的对象池 */
  initPools(
    this: void,
    ui: UiKit,
    worldLayer: ClientUIBaseControl,
    boxPrefabId: ControlPrefabIndex | undefined,
    imagePrefabId?: ControlPrefabIndex
  ): void
  /** 将当前帧全部世界实体与特效同步渲染到 UI 图层 */
  render(this: void, ui: UiKit, world: MapleWorld, blinkVisible: boolean): void
}

type LuaColor = ReturnType<UiKit['rgba']>

interface PlayerLabelCache {
  visibleState: number
  x: number
  y: number
  w: number
  text: string
  colorKey: string
}

interface WorldBoxLabelCache {
  activeState: number
  x: number
  y: number
  w: number
  h: number
  text: string
  colorKey: string
}

function syncWorldBoxLabel(
  ctrl: ClientUITextBoxControl | undefined,
  caches: WorldBoxLabelCache[],
  slot: number,
  show: boolean,
  x: number,
  y: number,
  w: number,
  h: number,
  text: string,
  colorKey: string,
  colorVal: LuaColor
): void {
  if (ctrl === undefined) return
  let cache = caches[slot]
  if (cache === undefined) {
    cache = {
      activeState: -1,
      x: Number.NaN,
      y: Number.NaN,
      w: -1,
      h: -1,
      text: '',
      colorKey: ''
    }
    caches[slot] = cache
  }
  const nextActive = show ? 1 : 0
  if (nextActive !== cache.activeState) {
    cache.activeState = nextActive
    ctrl.SetActive(show)
  }
  if (!show) return
  if (x !== cache.x || y !== cache.y || w !== cache.w || h !== cache.h) {
    cache.x = x
    cache.y = y
    cache.w = w
    cache.h = h
    setBoxRect(ctrl, x, y, w, h)
  }
  if (colorKey !== cache.colorKey) {
    cache.colorKey = colorKey
    ctrl.fontColor = colorVal
  }
  if (text !== cache.text) {
    cache.text = text
    ctrl.text = text
  }
}

interface EntityRendererState {
  readonly waveCtrls: Array<ClientUITextBoxControl | undefined>
  readonly dmgTexts: Array<ClientUITextBoxControl | undefined>
  readonly bossFxPool: RotatedRectHandle[]
  readonly shapeFxPool: ShapeSpriteHandle[]
  readonly shapeFxScratch: ShapeBox[]
  readonly playerRigPool: ShapeSpriteHandle[]
  readonly remoteRigPool: ShapeSpriteHandle[]
  readonly remoteNameCtrls: Array<ClientUITextBoxControl | undefined>
  readonly remoteHpBgPool: RectHandle[]
  readonly remoteHpFillPool: RectHandle[]
  readonly remoteStaminaBgPool: RectHandle[]
  readonly remoteStaminaFillPool: RectHandle[]
  readonly debugBoxPool: RotatedRectHandle[]
  readonly rigScratch: RigBox[]
  readonly remoteRigScratch: RigBox[]
  readonly remoteScratch: PlayerState
  readonly bossFxScratch: RigBox[]
  readonly debugScratch: RigBox[]
  readonly playerCtrls: Array<ClientUITextBoxControl | undefined>
  readonly slashFxCtrls: Array<ClientUITextBoxControl | undefined>
  readonly playerLabelCache: PlayerLabelCache
  readonly remoteLabelCaches: WorldBoxLabelCache[]
  readonly used: PoolUsage
}

function createRemotePlayerScratch(): PlayerState {
  return {
    heroId: DEFAULT_HERO_ID,
    heroName: '',
    x: 0,
    y: 0,
    w: 28,
    h: 48,
    vx: 0,
    vy: 0,
    facing: 1,
    grounded: true,
    standingOneWay: false,
    jumpsLeft: 2,
    dropThroughTimer: 0,
    invulnTimer: 0,
    hurtBlinkTimer: 0,
    knockbackTimer: 0,
    guardBlockCd: 0,
    guardHitTimer: 0,
    attackCd: 0,
    sp: 0,
    maxSp: SP_CONFIG.MAX_SP,
    stamina: STAMINA_CONFIG.MAX_STAMINA,
    maxStamina: STAMINA_CONFIG.MAX_STAMINA,
    staminaRegenDelay: 0,
    dodgeCd: 0,
    riptideTimer: 0,
    suppressCdTimer: 0,
    actionState: 'idle',
    actionTime: 0,
    comboChainContext: 0,
    postLightWindow: 0,
    heroRuntime: {},
    bufferedInput: '',
    bufferTimer: 0,
    firedHitMask: {},
    ultBaseFacing: 1,
    ultDirs: [1, 1, 1],
    trailSamples: [],
    trailAccum: 0,
    level: 1,
    combatLevel: 1,
    exp: 0,
    nextExp: 40,
    hp: 100,
    maxHp: 100,
    atk: 10,
    def: 1,
    crit: 0.1,
    critResist: 0,
    critMult: CONFIG.PLAYER.CRIT_MULT,
    atkCapBonus: 0,
    atkSpeed: 1,
    moveSpeed: 240,
    attackW: 72,
    maxTargets: 3,
    equippedWeaponId: 'tartaglia_bow',
    equippedWeaponUid: 0,
    weaponLv: 0,
    armorLv: 0
  }
}

function createEntityRendererState(): EntityRendererState {
  return {
    waveCtrls: [],
    dmgTexts: [],
    bossFxPool: [],
    shapeFxPool: [],
    shapeFxScratch: [],
    playerRigPool: [],
    remoteRigPool: [],
    remoteNameCtrls: [],
    remoteHpBgPool: [],
    remoteHpFillPool: [],
    remoteStaminaBgPool: [],
    remoteStaminaFillPool: [],
    debugBoxPool: [],
    rigScratch: [],
    remoteRigScratch: [],
    remoteScratch: createRemotePlayerScratch(),
    bossFxScratch: [],
    debugScratch: [],
    playerCtrls: [],
    slashFxCtrls: [],
    playerLabelCache: {
      visibleState: -1,
      x: Number.NaN,
      y: Number.NaN,
      w: -1,
      text: '',
      colorKey: ''
    },
    remoteLabelCaches: [],
    used: {
      playerRig: 0,
      remoteRig: 0,
      bossFx: 0,
      shapeFx: 0,
      debugBox: 0
    }
  }
}

function fillBoxPool(
  ui: UiKit,
  worldLayer: ClientUIBaseControl,
  boxPrefabId: ControlPrefabIndex | undefined,
  target: Array<ClientUITextBoxControl | undefined>,
  count: number,
  prefix: string,
  baseSpec: Omit<BoxSpec, 'name' | 'x' | 'y'>
): void {
  for (let i = 1; i <= count; i++) {
    target.push(
      ui.findOrSpawnBox(worldLayer, boxPrefabId, {
        name: `${prefix}_${i}`,
        x: 0,
        y: 0,
        w: baseSpec.w,
        h: baseSpec.h,
        bg: baseSpec.bg,
        fontSize: baseSpec.fontSize,
        fontColor: baseSpec.fontColor,
        hAlign: baseSpec.hAlign ?? 'center',
        vAlign: baseSpec.vAlign ?? 'middle'
      })
    )
  }
}

function fillPartPool(
  ui: UiKit,
  worldLayer: ClientUIBaseControl,
  boxPrefabId: ControlPrefabIndex | undefined,
  target: RectHandle[],
  count: number,
  prefix: string
): void {
  for (let i = 1; i <= count; i++) {
    const part = ui.createWorldRect(worldLayer, boxPrefabId, `${prefix}_${i}`)
    if (part) {
      part.SetActive(false)
      target.push(part)
    }
  }
}

function fillRotatedPool(
  ui: UiKit,
  worldLayer: ClientUIBaseControl,
  boxPrefabId: ControlPrefabIndex | undefined,
  target: RotatedRectHandle[],
  count: number,
  prefix: string
): void {
  for (let i = 1; i <= count; i++) {
    const part = ui.createRotatedWorldRect(worldLayer, boxPrefabId, `${prefix}_${i}`)
    if (part) {
      part.SetActive(false)
      target.push(part)
    }
  }
}

function fillShapeRigPool(
  ui: UiKit,
  worldLayer: ClientUIBaseControl,
  rectPrefabId: ControlPrefabIndex | undefined,
  target: ShapeSpriteHandle[],
  count: number,
  prefix: string
): void {
  for (let i = 1; i <= count; i++) {
    const part = ui.createShapeWorldSprite(worldLayer, rectPrefabId, `${prefix}_${i}`)
    if (part) {
      part.SetActive(false)
      target.push(part)
    }
  }
}

function initEntityPools(
  s: EntityRendererState,
  ui: UiKit,
  worldLayer: ClientUIBaseControl,
  boxPrefabId: ControlPrefabIndex | undefined,
  imagePrefabId?: ControlPrefabIndex
): void {
  const c = ui.colors
  const rectPrefabId = imagePrefabId ?? boxPrefabId
  fillShapeRigPool(ui, worldLayer, rectPrefabId, s.playerRigPool, POOL.PLAYER_PARTS, 'PlayerPart')
  fillShapeRigPool(
    ui,
    worldLayer,
    rectPrefabId,
    s.remoteRigPool,
    POOL.REMOTE_PLAYER_PARTS,
    'RemotePart'
  )
  fillPartPool(ui, worldLayer, boxPrefabId, s.remoteHpBgPool, POOL.REMOTE_PLAYERS, 'RemoteHpBg')
  fillPartPool(ui, worldLayer, boxPrefabId, s.remoteHpFillPool, POOL.REMOTE_PLAYERS, 'RemoteHpFill')
  fillPartPool(
    ui,
    worldLayer,
    boxPrefabId,
    s.remoteStaminaBgPool,
    POOL.REMOTE_PLAYERS,
    'RemoteStaminaBg'
  )
  fillPartPool(
    ui,
    worldLayer,
    boxPrefabId,
    s.remoteStaminaFillPool,
    POOL.REMOTE_PLAYERS,
    'RemoteStaminaFill'
  )
  fillBoxPool(ui, worldLayer, boxPrefabId, s.remoteNameCtrls, POOL.REMOTE_PLAYERS, 'RemoteName', {
    w: 200,
    h: 28,
    bg: c.clear,
    fontSize: 12,
    fontColor: c.white
  })
  fillRotatedPool(ui, worldLayer, rectPrefabId, s.bossFxPool, POOL.BOSS_FX, 'BossFx')
  // 形状特效必须是图片控件才能切换形状；缺少图片模板时不创建（特效自动降级为不显示）
  if (imagePrefabId !== undefined) {
    for (let i = 1; i <= POOL.SHAPE_FX; i++) {
      const sp = ui.createShapeWorldSprite(worldLayer, imagePrefabId, `ShapeFx_${i}`)
      if (sp) {
        sp.SetActive(false)
        s.shapeFxPool.push(sp)
      }
    }
  }
  s.playerCtrls.length = 0
  s.playerCtrls.push(
    ui.findOrSpawnBox(worldLayer, boxPrefabId, {
      name: 'Player',
      x: 0,
      y: 0,
      w: 120,
      h: 24,
      bg: c.clear,
      fontSize: 13,
      fontColor: c.cyan,
      hAlign: 'center'
    })
  )
  s.slashFxCtrls.length = 0
  s.slashFxCtrls.push(
    ui.findOrSpawnBox(worldLayer, boxPrefabId, {
      name: 'SlashFX',
      x: 0,
      y: 0,
      w: 84,
      h: 68,
      bg: c.slash,
      fontSize: 14,
      fontColor: c.white,
      hAlign: 'center'
    })
  )

  fillBoxPool(ui, worldLayer, boxPrefabId, s.waveCtrls, POOL.WAVES, 'Wave', {
    w: 54,
    h: 64,
    bg: c.wave,
    fontSize: 14,
    fontColor: c.white
  })
  fillBoxPool(ui, worldLayer, boxPrefabId, s.dmgTexts, POOL.DMG_TEXTS, 'DmgText', {
    w: 320,
    h: 72,
    bg: c.clear,
    fontSize: 20,
    fontColor: c.gold
  })
  fillRotatedPool(ui, worldLayer, rectPrefabId, s.debugBoxPool, POOL.DEBUG_EDGES, 'DebugHitbox')
}

function calcRigEffTime(state: string, actionTime: number, duration: number): number {
  if (state === 'idle') return Math.floor((actionTime % duration) * 15) / 15
  if (state === 'run') return actionTime % duration
  return Math.min(actionTime, duration)
}

function renderLocalPlayer(
  s: EntityRendererState,
  ui: UiKit,
  world: MapleWorld,
  blinkVisible: boolean
): void {
  const p = world.player
  const c = ui.colors
  // 篝火夜营选角场景由三位围炉英雄接管舞台，不重复绘制默认本地主角
  const hideLocalInCamp = false
  let rigCount = 0
  if (blinkVisible && !hideLocalInCamp) {
    const moveDef = getMoveDef(p.actionState, p.heroId)
    const effTime = calcRigEffTime(p.actionState, p.actionTime, moveDef.duration)
    const heroProto = getHeroProto(p.heroId)
    const behavior = getHeroCombatBehavior(p.heroId)
    rigCount = appendHeroEntityRig(
      s.rigScratch,
      rigCount,
      p,
      heroProto,
      behavior,
      moveDef,
      effTime,
      world.worldTime
    )
  }
  s.used.playerRig = syncShapeRigPool(s.playerRigPool, s.rigScratch, rigCount, s.used.playerRig)

  const playerCtrl = s.playerCtrls[0]
  if (playerCtrl) {
    const cache = s.playerLabelCache
    const showPlayerLabel = blinkVisible && !hideLocalInCamp
    const nextVisibleState = showPlayerLabel ? 1 : 0
    if (nextVisibleState !== cache.visibleState) {
      cache.visibleState = nextVisibleState
      playerCtrl.SetVisible(showPlayerLabel)
    }
    if (!showPlayerLabel) return

    const heroProto = getHeroProto(p.heroId)
    let smashPlayer: (typeof world.smash.fighters)[number] | undefined
    const inArenaBattle = isArenaBattleMapId(world.currentMap.id)
    const inKothMap = world.currentMap.id === KOTH_ARENA_MAP_ID
    if (inArenaBattle) {
      for (let fi = 0; fi < world.smash.fighters.length; fi++) {
        if (world.smash.fighters[fi].isPlayer) {
          smashPlayer = world.smash.fighters[fi]
          break
        }
      }
    }
    const smashPlayerTeamTag =
      smashPlayer !== undefined && (world.smash.matchType === 'team' || inKothMap)
        ? smashPlayer.team === 'red'
          ? '[红] '
          : '[蓝] '
        : ''
    const playerText =
      smashPlayer !== undefined
        ? inKothMap
          ? `${smashPlayerTeamTag}${heroProto.name}`
          : `${smashPlayerTeamTag}${heroProto.name} ${Math.round(smashPlayer.knockPct)}%`
        : heroProto.name
    const playerLabelW =
      smashPlayer !== undefined
        ? fitWorldLabelWidth(playerText, 13, 16, 72, 160)
        : fitWorldLabelWidth(playerText, 13, 20, 72, 260)
    const boxW = smashPlayer !== undefined ? playerLabelW : Math.max(160, playerLabelW)
    const boxX = p.x + p.w * 0.5 - boxW * 0.5
    const playerLabelY = p.y - 46
    if (boxX !== cache.x || playerLabelY !== cache.y || boxW !== cache.w) {
      cache.x = boxX
      cache.y = playerLabelY
      cache.w = boxW
      setBoxRect(playerCtrl, boxX, playerLabelY, boxW, 26)
    }
    if (playerText !== cache.text) {
      cache.text = playerText
      playerCtrl.text = playerText
    }
    const isDebugInvuln = CONFIG.DEBUG.COMBAT_HITBOX && p.invulnTimer > 0
    const smashTier =
      smashPlayer !== undefined && !inKothMap ? getSmashKnockTier(smashPlayer.knockPct) : undefined
    const kothColorKey =
      smashPlayer !== undefined && inKothMap
        ? smashPlayer.team === 'red'
          ? 'red'
          : 'cyan'
        : undefined
    const colorKey = isDebugInvuln
      ? 'debug'
      : kothColorKey !== undefined
        ? kothColorKey
        : smashTier !== undefined
          ? `smash:${smashTier}`
          : 'cyan'
    if (colorKey !== cache.colorKey) {
      cache.colorKey = colorKey
      if (isDebugInvuln) {
        playerCtrl.fontColor = c.gold
      } else if (kothColorKey !== undefined) {
        playerCtrl.fontColor = kothColorKey === 'red' ? c.red : c.cyan
      } else if (smashTier !== undefined) {
        playerCtrl.fontColor =
          smashTier === 'lethal'
            ? c.red
            : smashTier === 'danger'
              ? ui.rgba(251, 146, 60, 255)
              : smashTier === 'warn'
                ? c.gold
                : c.white
      } else {
        playerCtrl.fontColor = c.cyan
      }
    }
  }
}

function getActiveCameraZone(world: MapleWorld) {
  const px = world.player.x + world.player.w * 0.5
  const zone = findZoneAtX(world.currentMap, px)
  return zone !== undefined && zone.cameraLock === true ? zone : undefined
}

function isXInActiveZone(zone: ReturnType<typeof getActiveCameraZone>, centerX: number): boolean {
  if (zone === undefined) return true
  return centerX >= zone.x - 40 && centerX <= zone.x + zone.w + 40
}

function renderRemotePlayers(s: EntityRendererState, ui: UiKit, world: MapleWorld): void {
  const c = ui.colors
  const activeZone = getActiveCameraZone(world)
  let remoteRigCount = 0
  let remoteSlot = 0

  const inSmashArena = isArenaBattleMapId(world.currentMap.id)
  const inKothArena = world.currentMap.id === KOTH_ARENA_MAP_ID
  const remotes = world.mp.remotes
  for (let i = 0; i < remotes.length && remoteSlot < POOL.REMOTE_PLAYERS; i++) {
    const r = remotes[i]
    if (!isSameInstancePeer(world, r)) continue
    if (!isXInActiveZone(activeZone, r.x + r.w * 0.5)) continue

    let smashRemote: (typeof world.smash.fighters)[number] | undefined
    if (inSmashArena) {
      for (let fi = 0; fi < world.smash.fighters.length; fi++) {
        if (world.smash.fighters[fi].pid === r.pid) {
          smashRemote = world.smash.fighters[fi]
          break
        }
      }
      if (
        smashRemote !== undefined &&
        (world.smash.phase === 'countdown' || world.smash.phase === 'fighting') &&
        !smashRemote.alive
      ) {
        continue
      }
    }

    const heroProto = getHeroProto(r.heroId)
    const remoteState = r.dead ? 'defeat' : r.actionState
    const remoteActionTime = r.dead
      ? r.actionState === 'defeat'
        ? r.actionTime
        : 0.45
      : r.actionTime
    const moveDef = getMoveDef(remoteState, r.heroId)
    const effTime = calcRigEffTime(remoteState, remoteActionTime, moveDef.duration)
    const behavior = getHeroCombatBehavior(r.heroId)

    const rs = s.remoteScratch
    rs.heroId = r.heroId
    rs.heroName = r.name
    rs.x = r.x
    rs.y = r.y
    rs.w = r.w
    rs.h = r.h
    rs.vx = r.vx
    rs.vy = r.vy
    rs.facing = r.facing
    rs.grounded = r.grounded
    rs.actionState = remoteState
    rs.actionTime = remoteActionTime
    rs.hurtBlinkTimer = r.dead ? 0 : r.hurtBlinkTimer
    rs.invulnTimer = 0
    rs.weaponLv = r.weaponLv
    rs.equippedWeaponId = r.equippedWeaponId

    if (!r.dead && r.pvpStatusTag === 4) {
      remoteRigCount = appendSuperArmorAuraBoxes(
        s.remoteRigScratch,
        remoteRigCount,
        r.x + r.w * 0.5,
        r.y + r.h,
        world.worldTime
      )
    }

    remoteRigCount = appendHeroEntityRig(
      s.remoteRigScratch,
      remoteRigCount,
      rs,
      heroProto,
      behavior,
      moveDef,
      effTime,
      world.worldTime
    )

    const rcx = r.x + r.w * 0.5
    const isHostPeer = r.pid === world.mp.hostPid
    const inPvpMatch = world.pvp.phase !== 'none' && world.pvp.phase !== 'training'
    let pvpSlot: 'red' | 'blue' | 'ffa' | 'spec' | undefined
    if (inPvpMatch) {
      for (let mi = 0; mi < world.pvp.match.members.length; mi++) {
        if (world.pvp.match.members[mi].pid === r.pid) {
          pvpSlot = world.pvp.match.members[mi].slot
          break
        }
      }
    }
    const nameCtrl = s.remoteNameCtrls[remoteSlot]
    const inSmashMatch =
      inSmashArena &&
      smashRemote !== undefined &&
      (world.smash.phase === 'countdown' || world.smash.phase === 'fighting')
    const inSmashOnlyMatch = inSmashMatch && !inKothArena
    if (nameCtrl) {
      const rawName = r.name !== '' ? r.name : `P${r.pid}`
      if (inSmashMatch && smashRemote !== undefined) {
        const shortName = truncateDisplayName(rawName, 8)
        const pctVal = Math.round(smashRemote.knockPct)
        const tier = getSmashKnockTier(pctVal)
        const smashTeamTag =
          world.smash.matchType === 'team' || inKothArena
            ? smashRemote.team === 'red'
              ? '[红] '
              : '[蓝] '
            : ''
        const labelText = inKothArena
          ? `${smashTeamTag}${shortName}`
          : `${smashTeamTag}${shortName} ${pctVal}%`
        const cKey =
          smashRemote.respawnInvulnTimer > 0
            ? 'cyan'
            : inKothArena
              ? smashRemote.team === 'red'
                ? 'red'
                : 'cyan'
              : tier === 'lethal'
                ? 'red'
                : tier === 'danger'
                  ? 'orange'
                  : tier === 'warn'
                    ? 'gold'
                    : 'white'
        const cVal =
          cKey === 'cyan'
            ? c.cyan
            : cKey === 'red'
              ? c.red
              : cKey === 'orange'
                ? c.critOrange
                : cKey === 'gold'
                  ? c.gold
                  : c.white
        syncWorldBoxLabel(
          nameCtrl,
          s.remoteLabelCaches,
          remoteSlot,
          true,
          rcx - 88,
          r.y - 44,
          176,
          26,
          labelText,
          cKey,
          cVal
        )
      } else {
        const shortName = truncateDisplayName(rawName, r.dead ? 10 : 12)
        let labelText: string
        let cKey: string
        let cVal: LuaColor
        if (inPvpMatch && pvpSlot !== undefined) {
          const tag =
            pvpSlot === 'red'
              ? '[红]'
              : pvpSlot === 'blue'
                ? '[蓝]'
                : pvpSlot === 'spec'
                  ? '[观战]'
                  : '[战]'
          const pvpSuffix =
            r.pvpStatusTag === 1
              ? ' [无敌]'
              : r.pvpStatusTag === 2
                ? ' [破盾]'
                : r.pvpStatusTag === 4
                  ? ' [霸体]'
                  : r.pvpStatusTag === 3
                    ? ' [疲惫]'
                    : ''
          labelText = r.dead ? `[KO] ${shortName}` : `${tag} ${shortName}${pvpSuffix}`
          cKey =
            r.dead || r.pvpStatusTag === 2
              ? 'red'
              : r.pvpStatusTag === 1
                ? 'emerald'
                : r.pvpStatusTag === 4
                  ? 'gold'
                  : pvpSlot === 'red'
                    ? 'red'
                    : pvpSlot === 'blue'
                      ? 'cyan'
                      : pvpSlot === 'spec'
                        ? 'white'
                        : 'gold'
          cVal =
            cKey === 'red'
              ? c.red
              : cKey === 'emerald'
                ? c.emerald
                : cKey === 'cyan'
                  ? c.cyan
                  : cKey === 'white'
                    ? c.white
                    : c.gold
        } else {
          labelText = r.dead ? `[战败] ${shortName}` : shortName
          cKey = r.dead ? 'red' : isHostPeer ? 'gold' : 'white'
          cVal = cKey === 'red' ? c.red : cKey === 'gold' ? c.gold : c.white
        }
        syncWorldBoxLabel(
          nameCtrl,
          s.remoteLabelCaches,
          remoteSlot,
          true,
          rcx - 108,
          r.y - 46,
          216,
          28,
          labelText,
          cKey,
          cVal
        )
      }
    }
    const hpBg = s.remoteHpBgPool[remoteSlot]
    const hpFill = s.remoteHpFillPool[remoteSlot]
    const barW = inSmashMatch ? 54 : 46
    const barH = 5
    const smashPctVal =
      inSmashOnlyMatch && smashRemote !== undefined ? Math.round(smashRemote.knockPct) : 0
    const smashTier = inSmashOnlyMatch ? getSmashKnockTier(smashPctVal) : 'safe'
    const ratio = inSmashOnlyMatch
      ? clamp(smashPctVal / 200, 0, 1)
      : r.maxHp > 0
        ? Math.max(0, Math.min(1, r.hp / r.maxHp))
        : 0
    if (hpBg !== undefined) {
      hpBg.SetActive(true)
      hpBg.SetAnchoredPosition(rcx - barW * 0.5, -(r.y - 12))
      hpBg.SetSizeDelta(barW, barH)
      hpBg.setFillColor(C_MP_HP_BG)
    }
    if (hpFill !== undefined) {
      hpFill.SetActive(ratio > 0)
      hpFill.SetAnchoredPosition(rcx - barW * 0.5 + 1, -(r.y - 11))
      hpFill.SetSizeDelta(Math.max(inSmashMatch ? 2 : 1, (barW - 2) * ratio), barH - 2)
      const hpColor = inSmashOnlyMatch
        ? smashTier === 'lethal'
          ? C_SMASH_LETHAL
          : smashTier === 'danger'
            ? C_SMASH_DANGER
            : smashTier === 'warn'
              ? C_SMASH_WARN
              : C_SMASH_SAFE
        : inKothArena && smashRemote !== undefined
          ? smashRemote.team === 'red'
            ? C_MP_HP_DEAD
            : C_MP_BLUE
          : r.dead || (inPvpMatch && pvpSlot === 'red')
            ? C_MP_HP_DEAD
            : inPvpMatch && pvpSlot === 'blue'
              ? C_MP_BLUE
              : isHostPeer
                ? C_MP_HP_HOST
                : C_MP_HP_ALIVE
      hpFill.setFillColor(hpColor)
    }
    const rHpRatio = r.maxHp > 0 ? clamp(r.hp / r.maxHp, 0, 1) : 0
    const stBgR = s.remoteStaminaBgPool[remoteSlot]
    const stFillR = s.remoteStaminaFillPool[remoteSlot]
    if (inSmashOnlyMatch) {
      stBgR?.SetActive(true)
      stBgR?.SetAnchoredPosition(rcx - barW * 0.5, -(r.y - 6))
      stBgR?.SetSizeDelta(barW, 3)
      stBgR?.setFillColor(C_PVP_STAMINA_BG)
      stFillR?.SetActive(rHpRatio > 0)
      stFillR?.SetAnchoredPosition(rcx - barW * 0.5 + 1, -(r.y - 5))
      stFillR?.SetSizeDelta(Math.max(1, (barW - 2) * rHpRatio), 2)
      stFillR?.setFillColor(rHpRatio <= 0.3 ? C_PVP_BROKEN_FILL : C_MP_HP_ALIVE)
    } else {
      stBgR?.SetActive(false)
      stFillR?.SetActive(false)
    }
    remoteSlot += 1
  }
  const remoteRigCountBeforeAi = remoteRigCount
  // 若开启了竞技场 AI 对练，则用完整英雄骨骼渲染 AI 对手
  if (world.pvp.phase === 'training' && world.pvp.ai.active && remoteSlot < POOL.REMOTE_PLAYERS) {
    const ai = world.pvp.ai
    const aiActor = ai.actor
    const heroProto = getHeroProto(aiActor.heroId)
    const aiMoveDef = getMoveDef(aiActor.actionState, aiActor.heroId)
    const effTime = calcRigEffTime(aiActor.actionState, aiActor.actionTime, aiMoveDef.duration)
    const behavior = getHeroCombatBehavior(aiActor.heroId)
    remoteRigCount = appendHeroEntityRig(
      s.remoteRigScratch,
      remoteRigCountBeforeAi,
      aiActor,
      heroProto,
      behavior,
      aiMoveDef,
      effTime,
      world.worldTime
    )
    const acx = aiActor.x + aiActor.w * 0.5
    const d = world.pvp.dummy
    const diffBadge = ai.difficulty === 'master' ? 'AI·精通' : 'AI·入门'
    const aiFatigued = ai.dodgeChainCount >= PVP_MATCH.DODGE_DECAY_MULTS.length
    const aiSuperArmor =
      !d.downed && getHeroKit(aiActor.heroId).hooks.isHurtSuperArmor?.(aiActor) === true
    const stateBadge = d.downed
      ? ' [KO]'
      : d.protectTimer > 0
        ? ' [受身无敌]'
        : d.guardBrokenTimer > 0
          ? ' [破盾]'
          : aiSuperArmor
            ? ' [霸体]'
            : aiFatigued
              ? ' [疲惫]'
              : ''
    const nameCtrl = s.remoteNameCtrls[remoteSlot]
    if (nameCtrl) {
      const labelText = `[${diffBadge}] ${heroProto.name}${stateBadge}`
      const cKey =
        d.protectTimer > 0
          ? 'cyan'
          : d.guardBrokenTimer > 0
            ? 'red'
            : aiSuperArmor || ai.difficulty === 'master'
              ? 'gold'
              : 'emerald'
      const cVal =
        cKey === 'cyan' ? c.cyan : cKey === 'red' ? c.red : cKey === 'gold' ? c.gold : c.emerald
      syncWorldBoxLabel(
        nameCtrl,
        s.remoteLabelCaches,
        remoteSlot,
        true,
        acx - 108,
        aiActor.y - 46,
        216,
        30,
        labelText,
        cKey,
        cVal
      )
    }
    const hpBg = s.remoteHpBgPool[remoteSlot]
    const hpFill = s.remoteHpFillPool[remoteSlot]
    const barW = 54
    const barH = 5
    const ratio = aiActor.maxHp > 0 ? Math.max(0, Math.min(1, aiActor.hp / aiActor.maxHp)) : 0
    if (hpBg !== undefined) {
      hpBg.SetActive(true)
      hpBg.SetAnchoredPosition(acx - barW * 0.5, -(aiActor.y - 12))
      hpBg.SetSizeDelta(barW, barH)
      hpBg.setFillColor(C_MP_HP_BG)
    }
    if (hpFill !== undefined) {
      hpFill.SetActive(ratio > 0)
      hpFill.SetAnchoredPosition(acx - barW * 0.5 + 1, -(aiActor.y - 11))
      hpFill.SetSizeDelta(Math.max(1, (barW - 2) * ratio), barH - 2)
      hpFill.setFillColor(ai.difficulty === 'master' ? C_MP_HP_DEAD : C_MP_HP_ALIVE)
    }
    const stBg = s.remoteStaminaBgPool[remoteSlot]
    const stFill = s.remoteStaminaFillPool[remoteSlot]
    const aiBroken = d.guardBrokenTimer > 0
    const stRatio = aiBroken
      ? clamp(d.guardBrokenTimer / PVP_GLOBAL.GUARD.BREAK_STUN_SEC, 0, 1)
      : clamp(d.guardStamina / PVP_GLOBAL.GUARD.MAX_STAMINA, 0, 1)
    const stBarH = 3
    if (stBg !== undefined) {
      stBg.SetActive(true)
      stBg.SetAnchoredPosition(acx - barW * 0.5, -(aiActor.y - 6))
      stBg.SetSizeDelta(barW, stBarH)
      stBg.setFillColor(C_PVP_STAMINA_BG)
    }
    if (stFill !== undefined) {
      stFill.SetActive(stRatio > 0)
      stFill.SetAnchoredPosition(acx - barW * 0.5 + 1, -(aiActor.y - 5))
      stFill.SetSizeDelta(Math.max(1, (barW - 2) * stRatio), stBarH - 1)
      const stCol = aiBroken
        ? C_PVP_BROKEN_FILL
        : aiFatigued || d.guardStamina < PVP_MATCH.DODGE_STAMINA_COST
          ? C_PVP_WARN_FILL
          : C_PVP_DODGE_FILL
      stFill.setFillColor(stCol)
    }
    remoteSlot += 1
  }

  // 悬崖击飞大乱斗 / 矿脉抢点：复用 REMOTE_PLAYERS 槽位渲染最多 3 名 AI 参战者
  if (inSmashArena) {
    for (let fi = 0; fi < world.smash.fighters.length && remoteSlot < POOL.REMOTE_PLAYERS; fi++) {
      const f = world.smash.fighters[fi]
      const aiActor = f.actor
      if (f.isPlayer || f.isRemote || !f.alive || aiActor === undefined) continue
      const heroProto = getHeroProto(aiActor.heroId)
      const aiMoveDef = getMoveDef(aiActor.actionState, aiActor.heroId)
      const effTime = calcRigEffTime(aiActor.actionState, aiActor.actionTime, aiMoveDef.duration)
      const behavior = getHeroCombatBehavior(aiActor.heroId)
      remoteRigCount = appendHeroEntityRig(
        s.remoteRigScratch,
        remoteRigCount,
        aiActor,
        heroProto,
        behavior,
        aiMoveDef,
        effTime,
        world.worldTime
      )
      const acx = aiActor.x + aiActor.w * 0.5
      const pctVal = Math.round(f.knockPct)
      const tier = getSmashKnockTier(pctVal)
      const dotIdx = f.name.indexOf('·')
      const aiTag = dotIdx > 0 ? f.name.slice(0, dotIdx) : `AI${f.slot}`
      const nameCtrl = s.remoteNameCtrls[remoteSlot]
      if (nameCtrl) {
        const aiTeamTag =
          world.smash.matchType === 'team' || inKothArena
            ? f.team === 'red'
              ? '[红] '
              : '[蓝] '
            : ''
        const labelText = inKothArena ? `${aiTeamTag}${aiTag}` : `${aiTeamTag}${aiTag} ${pctVal}%`
        const cKey =
          f.respawnInvulnTimer > 0
            ? 'cyan'
            : inKothArena
              ? f.team === 'red'
                ? 'red'
                : 'cyan'
              : tier === 'lethal'
                ? 'red'
                : tier === 'danger'
                  ? 'orange'
                  : tier === 'warn'
                    ? 'gold'
                    : 'white'
        const cVal =
          cKey === 'cyan'
            ? c.cyan
            : cKey === 'red'
              ? c.red
              : cKey === 'orange'
                ? c.critOrange
                : cKey === 'gold'
                  ? c.gold
                  : c.white
        syncWorldBoxLabel(
          nameCtrl,
          s.remoteLabelCaches,
          remoteSlot,
          true,
          acx - 80,
          aiActor.y - 44,
          160,
          26,
          labelText,
          cKey,
          cVal
        )
      }
      const barW = 54
      const barH = 5
      const aiHpRatio = aiActor.maxHp > 0 ? clamp(aiActor.hp / aiActor.maxHp, 0, 1) : 0
      const primaryRatio = inKothArena ? aiHpRatio : clamp(pctVal / 200, 0, 1)
      const hpBg = s.remoteHpBgPool[remoteSlot]
      const hpFill = s.remoteHpFillPool[remoteSlot]
      if (hpBg !== undefined) {
        hpBg.SetActive(true)
        hpBg.SetAnchoredPosition(acx - barW * 0.5, -(aiActor.y - 12))
        hpBg.SetSizeDelta(barW, barH)
        hpBg.setFillColor(C_MP_HP_BG)
      }
      if (hpFill !== undefined) {
        hpFill.SetActive(primaryRatio > 0)
        hpFill.SetAnchoredPosition(acx - barW * 0.5 + 1, -(aiActor.y - 11))
        hpFill.SetSizeDelta(Math.max(2, (barW - 2) * primaryRatio), barH - 2)
        hpFill.setFillColor(
          inKothArena
            ? f.team === 'red'
              ? C_MP_HP_DEAD
              : C_MP_BLUE
            : tier === 'lethal'
              ? C_SMASH_LETHAL
              : tier === 'danger'
                ? C_SMASH_DANGER
                : tier === 'warn'
                  ? C_SMASH_WARN
                  : C_SMASH_SAFE
        )
      }
      const stBg = s.remoteStaminaBgPool[remoteSlot]
      const stFill = s.remoteStaminaFillPool[remoteSlot]
      if (!inKothArena) {
        if (stBg !== undefined) {
          stBg.SetActive(true)
          stBg.SetAnchoredPosition(acx - barW * 0.5, -(aiActor.y - 6))
          stBg.SetSizeDelta(barW, 3)
          stBg.setFillColor(C_PVP_STAMINA_BG)
        }
        if (stFill !== undefined) {
          stFill.SetActive(aiHpRatio > 0)
          stFill.SetAnchoredPosition(acx - barW * 0.5 + 1, -(aiActor.y - 5))
          stFill.SetSizeDelta(Math.max(1, (barW - 2) * aiHpRatio), 2)
          stFill.setFillColor(aiHpRatio <= 0.3 ? C_PVP_BROKEN_FILL : C_MP_HP_ALIVE)
        }
      } else {
        stBg?.SetActive(false)
        stFill?.SetActive(false)
      }
      remoteSlot += 1
    }
  }

  for (let i = remoteSlot; i < POOL.REMOTE_PLAYERS; i++) {
    syncWorldBoxLabel(
      s.remoteNameCtrls[i],
      s.remoteLabelCaches,
      i,
      false,
      0,
      0,
      0,
      0,
      '',
      '',
      c.white
    )
    s.remoteHpBgPool[i]?.SetActive(false)
    s.remoteHpFillPool[i]?.SetActive(false)
    s.remoteStaminaBgPool[i]?.SetActive(false)
    s.remoteStaminaFillPool[i]?.SetActive(false)
  }
  s.used.remoteRig = syncShapeRigPool(
    s.remoteRigPool,
    s.remoteRigScratch,
    remoteRigCount,
    s.used.remoteRig
  )
}

function renderSmashAndHeroFx(s: EntityRendererState, _ui: UiKit, world: MapleWorld): void {
  let bossFxCount = 0
  let shapeFxCount = 0
  const emitShape: ShapeEmit = (img, x, y, w, h, rot, r, g, b, a, rotX = 0) => {
    if (shapeFxCount >= POOL.SHAPE_FX) return
    if (shapeFxCount >= s.shapeFxScratch.length) {
      s.shapeFxScratch.push({ img, x, y, w, h, rot, rotX, r, g, b, a })
    } else {
      const slot = s.shapeFxScratch[shapeFxCount]
      slot.img = img
      slot.x = x
      slot.y = y
      slot.w = w
      slot.h = h
      slot.rot = rot
      slot.rotX = rotX
      slot.r = r
      slot.g = g
      slot.b = b
      slot.a = a
    }
    shapeFxCount += 1
  }
  const emitFxBox = (
    x: number,
    y: number,
    w: number,
    h: number,
    rot: number,
    r: number,
    g: number,
    b: number,
    a: number
  ): void => {
    if (bossFxCount >= s.bossFxScratch.length) {
      s.bossFxScratch.push({ x, y, w, h, rot, r, g, b, a })
    } else {
      const slot = s.bossFxScratch[bossFxCount]
      slot.x = x
      slot.y = y
      slot.w = w
      slot.h = h
      slot.rot = rot
      slot.r = r
      slot.g = g
      slot.b = b
      slot.a = a
    }
    bossFxCount += 1
  }
  for (let wi = 0; wi < world.waves.length; wi++) {
    const wave = world.waves[wi]
    const cx = wave.x + wave.w * 0.5
    const cy = wave.y + wave.h * 0.5
    const f = wave.facing
    const alpha = clamp(wave.life * 4.5, 0.25, 1)
    const pulse = 1 + Math.sin(world.worldTime * 36 + wi) * 0.08
    const halfH = wave.h * 0.48 * pulse
    const emit = (
      ox: number,
      oy: number,
      w: number,
      h: number,
      rot: number,
      r: number,
      g: number,
      b: number,
      a: number
    ): void => {
      if (bossFxCount >= s.bossFxScratch.length) {
        s.bossFxScratch.push({ x: cx + f * ox, y: cy + oy, w, h, rot: f * rot, r, g, b, a })
      } else {
        const slot = s.bossFxScratch[bossFxCount]
        slot.x = cx + f * ox
        slot.y = cy + oy
        slot.w = w
        slot.h = h
        slot.rot = f * rot
        slot.r = r
        slot.g = g
        slot.b = b
        slot.a = a
      }
      bossFxCount += 1
    }
    // 外层青蓝月牙光弧（上翼 + 中锋 + 下翼）
    emit(4, 0, 14, halfH * 1.12, 0, 56, 218, 255, Math.round(165 * alpha))
    emit(-4, -halfH * 0.58, 11, halfH * 0.78, -28, 56, 218, 255, Math.round(150 * alpha))
    emit(-4, halfH * 0.58, 11, halfH * 0.78, 28, 56, 218, 255, Math.round(150 * alpha))
    // 内层高亮白青刃锋
    emit(7, 0, 6, halfH * 0.98, 0, 232, 252, 255, Math.round(235 * alpha))
    emit(0, -halfH * 0.54, 5, halfH * 0.68, -28, 232, 252, 255, Math.round(220 * alpha))
    emit(0, halfH * 0.54, 5, halfH * 0.68, 28, 232, 252, 255, Math.round(220 * alpha))
    // 尾迹风痕
    emit(-16, -halfH * 0.26, 22, 3, -6, 125, 240, 255, Math.round(140 * alpha))
    emit(-20, halfH * 0.24, 18, 3, 6, 125, 240, 255, Math.round(140 * alpha))
  }

  // PVP 对局缩圈毒雾边界幕墙
  if (world.pvp.phase === 'fighting' && world.pvp.match.shrinkInset > 5) {
    const inset = world.pvp.match.shrinkInset
    const mapW = world.currentMap.width
    const mapH = world.currentMap.height
    const pulseA = Math.round(70 + 25 * Math.sin(world.worldTime * 6))
    emitFxBox(inset * 0.5, mapH * 0.5, inset, mapH, 0, 196, 36, 52, pulseA)
    emitFxBox(inset - 2, mapH * 0.5, 4, mapH, 0, 255, 110, 96, 210)
    emitFxBox(mapW - inset * 0.5, mapH * 0.5, inset, mapH, 0, 196, 36, 52, pulseA)
    emitFxBox(mapW - inset + 2, mapH * 0.5, 4, mapH, 0, 255, 110, 96, 210)
  }

  if (isArenaBattleMapId(world.currentMap.id)) {
    const smash = world.smash
    const smNow = world.worldTime
    const isKothFx = world.currentMap.id === KOTH_ARENA_MAP_ID
    // 1. 苍风弹簧垫：金属底座 + 发光风能条 + 交错上升双风标
    for (let si = 0; si < smash.springs.length; si++) {
      const sp = smash.springs[si]
      const ready = sp.cdTimer <= 0
      emitFxBox(sp.x, sp.y - 2, sp.w + 4, 8, 0, 26, 36, 52, 235)
      const barCol = ready ? FXC.GALE : [96, 108, 128]
      emitFxBox(sp.x, sp.y - 5, sp.w - 4, 4, 0, barCol[0], barCol[1], barCol[2], ready ? 245 : 150)
      if (ready) {
        const lift1 = ((smNow * 1.4 + si * 0.4) % 1) * 16
        const lift2 = ((smNow * 1.4 + si * 0.4 + 0.5) % 1) * 16
        emitShape(
          FX_IMG_TRI,
          sp.x,
          sp.y - 12 - lift1,
          20,
          10,
          0,
          FXC.GALE_LIGHT[0],
          FXC.GALE_LIGHT[1],
          FXC.GALE_LIGHT[2],
          Math.round(230 * (1 - lift1 / 18))
        )
        emitShape(
          FX_IMG_TRI,
          sp.x,
          sp.y - 12 - lift2,
          16,
          8,
          0,
          FXC.GALE[0],
          FXC.GALE[1],
          FXC.GALE[2],
          Math.round(210 * (1 - lift2 / 18))
        )
      }
    }
    // 2. 乱斗道具（分类型清晰像素剪影：高爆炎弹 / 雷晶飞矛 / 狂风战魂 / 圣泉宝瓶）
    for (let oi = 0; oi < smash.orbs.length; oi++) {
      const orb = smash.orbs[oi]
      const oy = orb.y + Math.sin(orb.bobPhase) * 5
      const col =
        orb.kind === 'gale'
          ? FXC.GOLD
          : orb.kind === 'bomb'
            ? FXC.BLOOD
            : orb.kind === 'lance'
              ? FXC.ARCANE
              : FXC.EMERALD
      const core =
        orb.kind === 'gale'
          ? FXC.GALE_LIGHT
          : orb.kind === 'bomb'
            ? FXC.FIRE_LIGHT
            : orb.kind === 'lance'
              ? [168, 132, 255]
              : FXC.BASTION_LIGHT
      // 地面柔光柱 + 外圈微光，提高辨识度
      emitShape(FX_IMG_CIRCLE, orb.x, oy, 50, 50, 0, col[0], col[1], col[2], 74)
      emitShape(FX_IMG_RING, orb.x, oy, 42, 42, (smNow * 80) % 360, core[0], core[1], core[2], 165)

      if (orb.kind === 'gale') {
        emitFxBox(orb.x, oy, 22, 22, 45, 22, 24, 34, 245)
        emitFxBox(orb.x, oy, 18, 18, 45, 250, 204, 21, 255)
        emitFxBox(orb.x, oy, 10, 10, 45, 190, 250, 240, 255)
        for (let wi = 0; wi < 2; wi++) {
          const ang = smNow * 3.8 + wi * Math.PI
          emitShape(
            FX_IMG_TRI,
            orb.x + Math.cos(ang) * 21,
            oy + Math.sin(ang) * 14,
            10,
            12,
            (ang * 180) / Math.PI + 90,
            FXC.GALE_LIGHT[0],
            FXC.GALE_LIGHT[1],
            FXC.GALE_LIGHT[2],
            235
          )
        }
      } else if (orb.kind === 'lance') {
        // 雷晶飞矛：菱形枪身 + 青紫电芒枪尖 + 脉冲星芒
        emitShape(FX_IMG_RECT, orb.x - 2, oy, 30, 7, -28, 30, 34, 68, 255)
        emitShape(FX_IMG_RECT, orb.x - 2, oy, 26, 4, -28, 148, 198, 255, 255)
        emitShape(FX_IMG_TRI, orb.x + 11, oy - 7, 13, 13, 62, 216, 180, 255, 255)
        emitShape(
          FX_IMG_STAR5,
          orb.x + 12,
          oy - 8,
          12 + 3 * Math.sin(smNow * 18),
          12 + 3 * Math.sin(smNow * 18),
          (smNow * 220) % 360,
          196,
          244,
          255,
          245
        )
      } else if (orb.kind === 'bomb') {
        emitShape(FX_IMG_CIRCLE, orb.x, oy + 2, 28, 28, 0, 18, 20, 28, 255)
        emitShape(FX_IMG_CIRCLE, orb.x, oy + 2, 22, 22, 0, 56, 62, 78, 255)
        emitShape(FX_IMG_CIRCLE, orb.x - 5, oy - 3, 6, 6, 0, 186, 198, 220, 230)
        emitFxBox(orb.x + 6, oy - 11, 4, 10, 32, 214, 166, 72, 255)
        const sparkSz = 11 + 4 * Math.sin(smNow * 22)
        emitShape(
          FX_IMG_STAR5,
          orb.x + 10,
          oy - 16,
          sparkSz,
          sparkSz,
          (smNow * 260) % 360,
          255,
          112,
          54,
          255
        )
      } else {
        emitFxBox(orb.x, oy - 12, 10, 8, 0, 22, 32, 28, 255)
        emitFxBox(orb.x, oy - 14, 7, 4, 0, 182, 132, 74, 255)
        emitShape(FX_IMG_CIRCLE, orb.x, oy + 3, 26, 24, 0, 16, 48, 34, 255)
        emitShape(FX_IMG_CIRCLE, orb.x, oy + 3, 20, 18, 0, 52, 211, 153, 255)
        emitShape(FX_IMG_CIRCLE, orb.x, oy + 5, 13, 10, 0, 167, 243, 208, 255)
        emitShape(FX_IMG_CIRCLE, orb.x - 4, oy - 1, 4, 4, 0, 255, 255, 255, 235)
      }
    }
    // 3. 持有道具随身光环/漂浮物 + 狂风/圣泉主动状态特效 + 击飞晕眩星标 + 边界红色警戒环
    if (smash.phase === 'fighting') {
      for (let fi = 0; fi < smash.fighters.length; fi++) {
        const f = smash.fighters[fi]
        if (!f.alive) continue
        let fBox:
          { x: number; y: number; w: number; h: number; facing: number; hurt: boolean } | undefined
        if (f.isPlayer) {
          fBox = {
            x: world.player.x,
            y: world.player.y,
            w: world.player.w,
            h: world.player.h,
            facing: world.player.facing,
            hurt: world.player.actionState === 'hurt' && world.player.knockbackTimer > 0.12
          }
        } else if (f.isRemote && f.pid !== undefined) {
          for (let ri = 0; ri < world.mp.remotes.length; ri++) {
            const rm = world.mp.remotes[ri]
            if (rm.pid === f.pid && !rm.dead) {
              fBox = {
                x: rm.x,
                y: rm.y,
                w: rm.w,
                h: rm.h,
                facing: rm.facing,
                hurt: rm.actionState === 'hurt'
              }
              break
            }
          }
        } else if (f.actor !== undefined) {
          fBox = {
            x: f.actor.x,
            y: f.actor.y,
            w: f.actor.w,
            h: f.actor.h,
            facing: f.actor.facing,
            hurt: f.actor.actionState === 'hurt' && f.actor.knockbackTimer > 0.12
          }
        }
        if (fBox === undefined) continue
        const fcx = fBox.x + fBox.w * 0.5
        const fcy = fBox.y + fBox.h * 0.5

        // 3.1 持握道具随身可见光环 + 绕身道具投影
        if (f.heldOrb !== '') {
          const ho = f.heldOrb
          const orbitX = fcx + Math.cos(smNow * 3.6 + fi) * 28
          const orbitY = fBox.y - 6 + Math.sin(smNow * 5.2 + fi) * 5
          if (ho === 'bomb') {
            emitShape(FX_IMG_RING, fcx, fBox.y + fBox.h - 2, 54, 18, 0, 249, 115, 22, 165)
            emitShape(FX_IMG_CIRCLE, orbitX, orbitY, 17, 17, 0, 28, 30, 40, 245)
            emitShape(
              FX_IMG_STAR5,
              orbitX + 4,
              orbitY - 7,
              9,
              9,
              (smNow * 240) % 360,
              255,
              130,
              48,
              255
            )
          } else if (ho === 'lance') {
            emitShape(FX_IMG_RING, fcx, fBox.y + fBox.h - 2, 54, 18, 0, 125, 211, 252, 165)
            const spX = fcx - fBox.facing * 20
            emitShape(FX_IMG_RECT, spX, fcy - 6, 26, 5, fBox.facing * -22, 148, 198, 255, 245)
            emitShape(
              FX_IMG_TRI,
              spX + fBox.facing * 11,
              fcy - 10,
              10,
              10,
              fBox.facing > 0 ? 68 : -68,
              216,
              180,
              255,
              255
            )
          } else if (ho === 'gale') {
            emitShape(
              FX_IMG_RING,
              fcx,
              fBox.y + fBox.h - 2,
              58,
              20,
              (smNow * 140) % 360,
              110,
              231,
              183,
              195
            )
            emitFxBox(orbitX, orbitY, 12, 12, 45, 250, 204, 21, 245)
            emitFxBox(orbitX, orbitY, 7, 7, 45, 167, 243, 208, 255)
          } else {
            emitShape(
              FX_IMG_RING,
              fcx,
              fBox.y + fBox.h - 2,
              58,
              20,
              (-smNow * 110) % 360,
              52,
              211,
              153,
              195
            )
            emitShape(FX_IMG_CIRCLE, orbitX, orbitY, 15, 15, 0, 52, 211, 153, 245)
            emitShape(FX_IMG_STAR5, orbitX, orbitY, 9, 9, (smNow * 180) % 360, 254, 240, 138, 245)
          }
        }

        // 3.2 解放后强效状态：狂风超载翼 / 圣泉减伤光环
        if (f.galeBuffTimer > 0) {
          emitShape(FX_IMG_RING, fcx, fcy, 74, 74, (smNow * 220) % 360, 110, 231, 183, 175)
          emitShape(FX_IMG_RING, fcx, fcy, 58, 58, (-smNow * 260) % 360, 250, 204, 21, 155)
          const wFlap = Math.sin(smNow * 18) * 10
          emitShape(
            FX_IMG_RECT,
            fcx - fBox.facing * 20,
            fcy - 10,
            28,
            8,
            fBox.facing * (-32 + wFlap),
            167,
            243,
            208,
            215
          )
          emitShape(
            FX_IMG_RECT,
            fcx - fBox.facing * 20,
            fcy + 6,
            24,
            7,
            fBox.facing * (28 - wFlap),
            250,
            204,
            21,
            200
          )
        }
        if (f.nectarBuffTimer > 0) {
          emitShape(FX_IMG_CIRCLE, fcx, fcy, 62, 62, 0, 52, 211, 153, 44)
          emitShape(FX_IMG_RING, fcx, fcy, 66, 66, (smNow * 120) % 360, 253, 224, 71, 175)
        }

        if (fBox.hurt) {
          const fy = fBox.y - 12
          for (let di = 0; di < 2; di++) {
            const ang = smNow * 7.5 + di * Math.PI
            emitShape(
              FX_IMG_STAR5,
              fcx + Math.cos(ang) * 14,
              fy + Math.sin(ang) * 4,
              9,
              9,
              (smNow * 220) % 360,
              250,
              204,
              21,
              240
            )
          }
        }
      }
      const pcx = world.player.x + world.player.w * 0.5
      const pcy = world.player.y + world.player.h * 0.5
      if (
        !isKothFx &&
        (pcx < SMASH_BLAST.LEFT + 95 ||
          pcx > SMASH_BLAST.RIGHT - 95 ||
          world.player.y + world.player.h > SMASH_BLAST.BOTTOM - 95 ||
          pcy < SMASH_BLAST.TOP + 95)
      ) {
        const warnA = Math.round(140 + 90 * Math.sin(smNow * 16))
        emitShape(FX_IMG_RING, pcx, pcy, 76, 76, (smNow * 180) % 360, 248, 82, 82, warnA)
      }
    }
    // 4. 矿脉抢点：当前激活矿区光圈 + 切换前 5 秒下一个矿点预告框
    if (isKothFx && (smash.phase === 'countdown' || smash.phase === 'fighting')) {
      const k = smash.koth
      const az = KOTH_ZONES[k.activeZoneIdx]
      const zPulse = 0.72 + 0.28 * Math.sin(smNow * 5.2)
      const zCol =
        k.zoneState === 'red'
          ? [239, 68, 68]
          : k.zoneState === 'blue'
            ? [56, 189, 248]
            : k.zoneState === 'contested'
              ? [250, 204, 21]
              : [94, 234, 212]
      const azCx = az.x + az.w * 0.5
      const azBottom = az.y + az.h
      emitFxBox(
        azCx,
        azBottom - az.h * 0.5,
        az.w,
        az.h,
        0,
        zCol[0],
        zCol[1],
        zCol[2],
        Math.round(32 * zPulse)
      )
      emitFxBox(azCx, azBottom - 4, az.w, 6, 0, zCol[0], zCol[1], zCol[2], 230)
      emitFxBox(az.x + 3, azBottom - az.h * 0.5, 5, az.h, 0, zCol[0], zCol[1], zCol[2], 210)
      emitFxBox(az.x + az.w - 3, azBottom - az.h * 0.5, 5, az.h, 0, zCol[0], zCol[1], zCol[2], 210)
      emitShape(
        FX_IMG_STAR5,
        azCx,
        az.y - 16,
        18,
        18,
        (smNow * 90) % 360,
        zCol[0],
        zCol[1],
        zCol[2],
        240
      )
      if (k.zoneTimer <= KOTH_MATCH.ZONE_PREVIEW_SEC) {
        const nz = KOTH_ZONES[k.nextZoneIdx]
        const preA = Math.round(80 + 70 * Math.sin(smNow * 10))
        const nzCx = nz.x + nz.w * 0.5
        const nzBottom = nz.y + nz.h
        emitFxBox(nzCx, nzBottom - 3, nz.w, 4, 0, 253, 224, 71, preA)
        emitFxBox(nz.x + 2, nzBottom - 48, 3, 96, 0, 253, 224, 71, preA)
        emitFxBox(nz.x + nz.w - 2, nzBottom - 48, 3, 96, 0, 253, 224, 71, preA)
      }
    }
  }

  for (let pi = 0; pi < world.heroProjectiles.length; pi++) {
    const pr = world.heroProjectiles[pi]
    const cx = pr.x + pr.w * 0.5
    const cy = pr.y + pr.h * 0.5
    if (pr.kind === 'dawn_phoenix') {
      const f = pr.facing
      const sc = 1.08
      const flap = Math.sin(pr.age * 24) * 20
      const fade = pr.age > pr.maxAge - 0.25 ? clamp01((pr.maxAge - pr.age) / 0.25) : 1
      emitShape(
        FX_IMG_CIRCLE,
        cx - f * 4 * sc,
        cy,
        72 * sc,
        46 * sc,
        0,
        249,
        115,
        22,
        Math.round(66 * fade)
      )
      emitShape(
        FX_IMG_RECT,
        cx - f * 8 * sc,
        cy - 18 * sc,
        42 * sc,
        14 * sc,
        f * (-26 + flap),
        220,
        38,
        38,
        Math.round(224 * fade)
      )
      emitShape(
        FX_IMG_RECT,
        cx - f * 6 * sc,
        cy - 18 * sc,
        34 * sc,
        7.5 * sc,
        f * (-26 + flap),
        254,
        240,
        138,
        Math.round(245 * fade)
      )
      emitShape(
        FX_IMG_RECT,
        cx - f * 8 * sc,
        cy + 18 * sc,
        42 * sc,
        14 * sc,
        f * (26 - flap),
        220,
        38,
        38,
        Math.round(224 * fade)
      )
      emitShape(
        FX_IMG_RECT,
        cx - f * 6 * sc,
        cy + 18 * sc,
        34 * sc,
        7.5 * sc,
        f * (26 - flap),
        254,
        240,
        138,
        Math.round(245 * fade)
      )
      emitShape(
        FX_IMG_RECT,
        cx + f * 4 * sc,
        cy,
        48 * sc,
        18 * sc,
        0,
        249,
        115,
        22,
        Math.round(235 * fade)
      )
      emitShape(
        FX_IMG_RECT,
        cx + f * 8 * sc,
        cy,
        36 * sc,
        9 * sc,
        0,
        254,
        240,
        138,
        Math.round(250 * fade)
      )
      emitShape(
        FX_IMG_RECT,
        cx + f * 28 * sc,
        cy - 2 * sc,
        12 * sc,
        10 * sc,
        f * 14,
        254,
        240,
        138,
        Math.round(250 * fade)
      )
      emitShape(
        FX_IMG_RECT,
        cx - f * 28 * sc,
        cy - 5 * sc,
        26 * sc,
        6 * sc,
        f * -10,
        249,
        115,
        22,
        Math.round(204 * fade)
      )
      emitShape(
        FX_IMG_RECT,
        cx - f * 28 * sc,
        cy + 5 * sc,
        26 * sc,
        6 * sc,
        f * 10,
        220,
        38,
        38,
        Math.round(204 * fade)
      )
    } else if (pr.kind === 'item_bomb') {
      const spin = (pr.age * 420) % 360
      emitShape(FX_IMG_CIRCLE, cx, cy, 40, 40, 0, 249, 115, 22, 95)
      emitShape(FX_IMG_CIRCLE, cx, cy, 26, 26, 0, 24, 26, 36, 255)
      emitShape(FX_IMG_CIRCLE, cx, cy, 18, 18, 0, 249, 115, 22, 235)
      emitShape(FX_IMG_STAR5, cx - pr.facing * 12, cy - 6, 15, 15, spin, 254, 240, 138, 250)
    } else if (pr.kind === 'item_lance') {
      const pf = pr.facing
      emitShape(FX_IMG_CIRCLE, cx, cy, 46, 28, 0, 125, 211, 252, 130)
      emitShape(FX_IMG_RECT, cx - pf * 14, cy, 56, 10, 0, 168, 132, 255, 225)
      emitShape(FX_IMG_RECT, cx - pf * 6, cy, 48, 5, 0, 224, 248, 255, 255)
      emitShape(FX_IMG_TRI, cx + pf * 22, cy, 18, 18, pf > 0 ? 90 : -90, 255, 255, 255, 255)
    } else {
      const isBurst = pr.kind === 'burst_arrow'
      const isRip = pr.kind === 'riptide_arrow'
      const ang = (Math.atan2(pr.vy, pr.vx) * 180) / Math.PI
      const r = isBurst ? 186 : 56
      const g = isBurst ? 230 : isRip ? 225 : 189
      const b = 255
      emitShape(
        FX_IMG_CIRCLE,
        cx,
        cy,
        isBurst ? 56 : isRip ? 28 : 20,
        isBurst ? 56 : isRip ? 28 : 20,
        0,
        r,
        g,
        b,
        isBurst ? 170 : 120
      )
      emitShape(
        FX_IMG_RECT,
        cx - pr.facing * 8,
        cy,
        isBurst ? 34 : 22,
        isBurst ? 8 : 4,
        ang,
        224,
        248,
        255,
        245
      )
      emitShape(
        FX_IMG_TRI,
        cx + pr.facing * (isBurst ? 12 : 8),
        cy,
        isBurst ? 22 : 12,
        isBurst ? 22 : 12,
        ang + 90,
        255,
        255,
        255,
        250
      )
    }
  }

  for (let fi = 0; fi < world.heroFields.length; fi++) {
    const f = world.heroFields[fi]
    const p = clamp01(f.age / Math.max(0.01, f.maxAge))
    const fade = 1 - p
    if (f.kind === 'dandelion_field') {
      const d = f.radius * 2
      emitShape(FX_IMG_CIRCLE, f.x, f.y - 4, d, d, 0, 52, 211, 153, Math.round(52 * fade), 68)
      emitShape(
        FX_IMG_RING,
        f.x,
        f.y - 4,
        d,
        d,
        (world.worldTime * 42) % 360,
        167,
        243,
        208,
        Math.round(185 * fade),
        68
      )
      emitShape(
        FX_IMG_RING,
        f.x,
        f.y - 4,
        d * 0.72,
        d * 0.72,
        (-world.worldTime * 56) % 360,
        110,
        231,
        183,
        Math.round(125 * fade),
        68
      )
      for (let si = 0; si < 4; si++) {
        const a = world.worldTime * 2.1 + si * 1.57
        const mx = f.x + Math.cos(a) * f.radius * 0.65
        const my = f.y - 18 - ((world.worldTime * 26 + si * 15) % 44)
        emitShape(
          FX_IMG_STAR5,
          mx,
          my,
          10,
          10,
          (world.worldTime * 140 + si * 40) % 360,
          220,
          255,
          238,
          Math.round(210 * fade)
        )
      }
    } else if (f.kind === 'item_bomb_blast') {
      const eased = easeOutCubic(p)
      const sz = f.radius * 2 * (0.28 + 0.78 * eased)
      fxGlow(emitShape, f.x, f.y, sz * 0.68, FXC.FIRE, 185 * fade, 0.48)
      emitShape(
        FX_IMG_RING,
        f.x,
        f.y,
        sz,
        sz,
        (p * 150) % 360,
        254,
        215,
        102,
        Math.round(230 * fade)
      )
      emitShape(
        FX_IMG_RING,
        f.x,
        f.y,
        sz * 0.66,
        sz * 0.66,
        (-p * 120) % 360,
        255,
        120,
        40,
        Math.round(210 * fade)
      )
      const flameR = f.radius * (0.24 + 0.64 * eased)
      const flameSize = 26 * (0.45 + 0.55 * fade)
      for (let bi = 0; bi < 6; bi++) {
        const ang = (bi / 6) * Math.PI * 2 + 0.35
        const deg = (ang * 180) / Math.PI + 90
        emitShape(
          FX_IMG_TRI,
          f.x + Math.cos(ang) * flameR,
          f.y + Math.sin(ang) * flameR,
          flameSize * 0.65,
          flameSize,
          deg,
          255,
          140,
          48,
          Math.round(215 * fade)
        )
      }
      fxSparkBurst(emitShape, f.x, f.y, p, 8, f.radius * 0.95, 3.1, FXC.FIRE_LIGHT, 245, 18, 55)
    } else if (f.kind === 'item_gale_burst') {
      const eased = easeOutCubic(p)
      const sz = f.radius * 2 * (0.26 + 0.78 * eased)
      fxGlow(emitShape, f.x, f.y, sz * 0.56, FXC.GALE, 145 * fade, 0.4)
      emitShape(
        FX_IMG_RING,
        f.x,
        f.y,
        sz,
        sz,
        (p * 240) % 360,
        167,
        243,
        208,
        Math.round(225 * fade)
      )
      emitShape(
        FX_IMG_RING,
        f.x,
        f.y,
        sz * 0.7,
        sz * 0.7,
        (-p * 280) % 360,
        250,
        204,
        21,
        Math.round(190 * fade)
      )
      const swirlR = f.radius * (0.25 + 0.68 * eased)
      for (let wi = 0; wi < 6; wi++) {
        const a0 = (wi / 6) * Math.PI * 2 + p * 3.1
        const a1 = a0 + 0.46
        fxStreak(
          emitShape,
          f.x + Math.cos(a0) * swirlR,
          f.y + Math.sin(a0) * swirlR,
          f.x + Math.cos(a1) * (swirlR + 18),
          f.y + Math.sin(a1) * (swirlR + 18),
          6 * (0.4 + 0.6 * fade),
          wi % 2 === 0 ? FXC.GALE_LIGHT : FXC.GOLD,
          225 * fade
        )
      }
      fxSparkBurst(emitShape, f.x, f.y, p, 6, f.radius * 0.92, 5.7, FXC.GALE_LIGHT, 235, 16, 0)
    } else if (f.kind === 'item_nectar_aura') {
      const eased = easeOutCubic(p)
      const sz = f.radius * 2 * (0.25 + 0.76 * eased)
      fxGlow(emitShape, f.x, f.y, sz * 0.54, FXC.BASTION, 140 * fade, 0.42)
      emitShape(
        FX_IMG_RING,
        f.x,
        f.y,
        sz,
        sz,
        (p * 140) % 360,
        52,
        211,
        153,
        Math.round(215 * fade)
      )
      emitShape(
        FX_IMG_RING,
        f.x,
        f.y,
        sz * 0.68,
        sz * 0.68,
        (-p * 110) % 360,
        254,
        240,
        138,
        Math.round(205 * fade)
      )
      const petalR = f.radius * (0.3 + 0.58 * eased)
      for (let pi = 0; pi < 6; pi++) {
        const ang = (pi / 6) * Math.PI * 2 + p * 1.4
        const px = f.x + Math.cos(ang) * petalR
        const py = f.y + Math.sin(ang) * petalR * 0.72 - p * 34
        fxPetal(
          emitShape,
          px,
          py,
          16 * (0.5 + 0.5 * fade),
          (ang * 180) / Math.PI + 90,
          pi % 2 === 0 ? FXC.BASTION_LIGHT : FXC.GOLD,
          230 * fade
        )
      }
      fxSparkBurst(emitShape, f.x, f.y, p, 6, f.radius * 0.78, 8.3, FXC.GOLD, 220, 12, -45)
    } else {
      const eased = easeOutCubic(p)
      const sz = f.radius * 2 * (0.34 + 0.72 * eased)
      fxGlow(emitShape, f.x, f.y, sz * 0.56, FXC.ICE, 145 * fade, 0.4)
      emitShape(
        FX_IMG_RING,
        f.x,
        f.y,
        sz,
        sz,
        (p * 180) % 360,
        186,
        230,
        255,
        Math.round(230 * fade)
      )
      emitShape(
        FX_IMG_RING,
        f.x,
        f.y,
        sz * 0.64,
        sz * 0.64,
        (-p * 140) % 360,
        56,
        189,
        248,
        Math.round(195 * fade)
      )
      fxSparkBurst(emitShape, f.x, f.y, p, 6, f.radius * 0.9, 2.4, FXC.ICE_LIGHT, 235, 15, 40)
    }
  }

  for (let fi = 0; fi < world.smash.fighters.length; fi++) {
    const sf = world.smash.fighters[fi]
    if (!sf.alive || sf.riptideTimer <= 0) continue
    const fa = sf.isPlayer ? world.player : sf.actor
    if (fa === undefined) continue
    const rcx = fa.x + fa.w * 0.5
    const rcy = fa.y + fa.h * 0.42
    emitShape(FX_IMG_RING, rcx, rcy, 34, 34, (world.worldTime * 150) % 360, 56, 189, 248, 175)
    emitShape(FX_IMG_STAR5, rcx, rcy, 22, 22, (world.worldTime * 210) % 360, 186, 242, 255, 235)
  }
  if (world.pvp.phase === 'training' && world.pvp.ai.active) {
    const aiActor = world.pvp.ai.actor
    if (aiActor.riptideTimer > 0) {
      const rcx = aiActor.x + aiActor.w * 0.5
      const rcy = aiActor.y + aiActor.h * 0.42
      emitShape(FX_IMG_RING, rcx, rcy, 34, 34, (world.worldTime * 150) % 360, 56, 189, 248, 175)
      emitShape(FX_IMG_STAR5, rcx, rcy, 22, 22, (world.worldTime * 210) % 360, 186, 242, 255, 235)
    }
    if (world.player.riptideTimer > 0) {
      const rcx = world.player.x + world.player.w * 0.5
      const rcy = world.player.y + world.player.h * 0.42
      emitShape(FX_IMG_RING, rcx, rcy, 34, 34, (world.worldTime * 150) % 360, 56, 189, 248, 175)
      emitShape(FX_IMG_STAR5, rcx, rcy, 22, 22, (world.worldTime * 210) % 360, 186, 242, 255, 235)
    }
  }

  s.used.bossFx = syncRotatedRigPool(s.bossFxPool, s.bossFxScratch, bossFxCount, s.used.bossFx)
  s.used.shapeFx = syncShapePool(s.shapeFxPool, s.shapeFxScratch, shapeFxCount, s.used.shapeFx)
}

function renderWavesAndDmgTexts(s: EntityRendererState, ui: UiKit, world: MapleWorld): void {
  const c = ui.colors
  const slashFxCtrl = s.slashFxCtrls[0]
  if (slashFxCtrl) {
    const fx = world.slashEffects[world.slashEffects.length - 1]
    slashFxCtrl.SetActive(fx !== undefined)
    if (fx !== undefined) {
      setBoxRect(slashFxCtrl, fx.x, fx.y, fx.w, fx.h)
      slashFxCtrl.text = fx.facing > 0 ? '》' : '《'
    }
  }

  for (let i = 0; i < POOL.WAVES; i++) {
    s.waveCtrls[i]?.SetActive(false)
  }

  for (let i = 0; i < POOL.DMG_TEXTS; i++) {
    const ctrl = s.dmgTexts[i]
    const ft = world.floatingTexts[i]
    if (ctrl) {
      ctrl.SetActive(ft !== undefined)
      if (ft !== undefined) {
        ctrl.enableOutline = true
        ctrl.text = ft.text
        const elapsed = ft.maxLife > 0 ? Math.max(0, ft.maxLife - ft.life) : 1
        const burstBoost = elapsed < 0.14 ? Math.round((1 - elapsed / 0.14) * 2) : 0
        let fontSize: number
        if (ft.kind === 'weakCrit') {
          ctrl.fontColor = c.weakCritGold
          ctrl.outlineColor = c.weakCritOutline
          fontSize = 21 + burstBoost
        } else if (ft.kind === 'weak') {
          ctrl.fontColor = c.weakPurple
          ctrl.outlineColor = c.weakOutline
          fontSize = 18 + Math.floor(burstBoost * 0.5)
        } else if (ft.kind === 'crit') {
          ctrl.fontColor = c.critOrange
          ctrl.outlineColor = c.critOutline
          fontSize = 19 + burstBoost
        } else if (ft.kind === 'playerHit') {
          ctrl.fontColor = c.red
          ctrl.outlineColor = c.defaultOutline
          fontSize = 20
        } else if (ft.kind === 'sp') {
          ctrl.fontColor = c.emerald
          ctrl.outlineColor = c.defaultOutline
          fontSize = 16
        } else if (ft.kind === 'highLoot') {
          ctrl.fontColor = c.gold
          ctrl.outlineColor = c.defaultOutline
          fontSize = elapsed < 0.14 ? 17 : 16
        } else if (ft.kind === 'loot') {
          ctrl.fontColor = c.cyan
          ctrl.outlineColor = c.defaultOutline
          fontSize = 15
        } else if (ft.kind === 'info') {
          ctrl.fontColor = c.white
          ctrl.outlineColor = c.defaultOutline
          fontSize = 16
        } else {
          ctrl.fontColor = c.white
          ctrl.outlineColor = c.defaultOutline
          fontSize = 17
        }
        ctrl.fontSize = fontSize
        const isBannerKind = ft.kind === 'highLoot' || ft.kind === 'loot' || ft.kind === 'info'
        const boxW = isBannerKind
          ? clamp(Math.ceil(measureTextDisplayUnits(ft.text) * fontSize * 0.56) + 64, 320, 560)
          : 320
        const boxX = isBannerKind
          ? clamp(ft.x - boxW * 0.5, 8, Math.max(8, world.currentMap.width - boxW - 8))
          : ft.x - 160
        // 引用文本框存在约 14px 上下内边距，高度设为 72px 以防止大字号暴击文本被 UGUI 垂直截断隐身
        setBoxRect(ctrl, boxX, ft.y - 16, boxW, 72)
      }
    }
  }
}

function renderDebugHitboxes(s: EntityRendererState, world: MapleWorld): void {
  let debugEdgeCount = 0
  if (CONFIG.DEBUG.COMBAT_HITBOX) {
    const playerAtkRect = getPlayerAttackDebugRect(world.player)
    if (playerAtkRect !== undefined) {
      debugEdgeCount = appendDebugOutline(
        s.debugScratch,
        debugEdgeCount,
        playerAtkRect,
        DEBUG_PLAYER_COLORS[playerAtkRect.phase],
        2
      )
    }
  }
  s.used.debugBox = syncRotatedRigPool(
    s.debugBoxPool,
    s.debugScratch,
    debugEdgeCount,
    s.used.debugBox
  )
}

export function createEntityRenderer(): EntityRenderer {
  const s = createEntityRendererState()

  return {
    initPools(
      ui: UiKit,
      worldLayer: ClientUIBaseControl,
      boxPrefabId: ControlPrefabIndex | undefined,
      imagePrefabId?: ControlPrefabIndex
    ): void {
      initEntityPools(s, ui, worldLayer, boxPrefabId, imagePrefabId)
    },

    render(ui: UiKit, world: MapleWorld, blinkVisible: boolean): void {
      renderLocalPlayer(s, ui, world, blinkVisible)
      renderRemotePlayers(s, ui, world)
      renderSmashAndHeroFx(s, ui, world)
      renderWavesAndDmgTexts(s, ui, world)
      renderDebugHitboxes(s, world)
    }
  }
}
