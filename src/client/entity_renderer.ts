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
  getWeaponProto,
  SP_CONFIG,
  STAMINA_CONFIG,
  type RigBox,
  type SpritePart
} from './characters/index'
import { appendSuperArmorAuraBoxes } from './characters/rig_utils'
import { CONFIG, UI_REF_CONSTANTS } from './config'
import {
  clamp01,
  easeOutCubic,
  fxGlow,
  fxLightningBolt,
  fxRing,
  fxSparkBurst,
  fxStarFlash,
  type Rgb,
  type ShapeEmit
} from './fx_shapes'
import type { Rgba } from './maps/types'
import type { RectHandle } from './scene_renderer'
import {
  setBoxRect,
  type BoxSpec,
  type IconHandle,
  type RotatedRectHandle,
  type ShapeSpriteHandle,
  type UiKit
} from './ui/ui_kit'
import { type MapleWorld } from './world'
import { getPlayerAttackDebugRect } from './world/combat'
import { isSameInstancePeer } from './world/multiplayer'
import { PVP_GLOBAL, PVP_MATCH } from './world/pvp_rules'
import {
  getSmashKnockTier,
  SMASH_ARENA_MAP_ID,
  SMASH_BLAST,
  SMASH_MATCH
} from './world/smash/smash_rules'
import type { DebugHitboxRect, PlayerState } from './world/types'
import {
  clamp,
  isBossPortal as isBossPortalDef,
  measureTextDisplayUnits,
  truncateDisplayName
} from './world/utils'
import { findZoneAtX } from './world/zones'

const FX_IMG_CIRCLE = UI_REF_CONSTANTS.SHAPE_CIRCLE_ID
const FX_IMG_TRI = UI_REF_CONSTANTS.SHAPE_TRIANGLE_ID
const FX_IMG_RING = UI_REF_CONSTANTS.SHAPE_RING_ID
const FX_IMG_RECT = UI_REF_CONSTANTS.SOLID_RECT_IMAGE_ID
const FX_IMG_STAR5 = 100005

const POOL = {
  MONSTERS: 20,
  MONSTER_PARTS: 160,
  BOSS_TELEGRAPHS: 64,
  BOSS_PARTS: 420,
  BOSS_FX: 200,
  /** 形状特效池（圆 / 三角 / 四角星 / 圆环 / 柔光），深渊流派与词缀特效专用 */
  SHAPE_FX: 160,
  LOOTS: 24,
  LOOT_BURSTS: 4,
  PORTALS: 4,
  NPCS: 8,
  NPC_PARTS: 180,
  PLAYER_PARTS: 520,
  REMOTE_PLAYERS: 3,
  REMOTE_PLAYER_PARTS: 640,
  WAVES: 6,
  DMG_TEXTS: 20,
  DEBUG_EDGES: 64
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

const tintScratch: [number, number, number, number] = [0, 0, 0, 255]
const C_MP_HP_BG: Rgba = [22, 26, 36, 220]
const C_MP_HP_DEAD: Rgba = [180, 60, 70, 230]
const C_MP_HP_HOST: Rgba = [255, 200, 70, 240]
const C_MP_HP_ALIVE: Rgba = [90, 230, 150, 240]
const C_PVP_STAMINA_BG: Rgba = [16, 20, 32, 225]
const C_PVP_GUARD_FILL: Rgba = [76, 194, 255, 245]
const C_PVP_DODGE_FILL: Rgba = [242, 206, 68, 245]
const C_PVP_WARN_FILL: Rgba = [244, 134, 44, 245]
const C_PVP_BROKEN_FILL: Rgba = [228, 56, 70, 245]

function drawEntityParts(
  pool: RectHandle[],
  startIdx: number,
  x: number,
  y: number,
  w: number,
  facing: 1 | -1,
  parts: readonly SpritePart[],
  visible: boolean,
  h = 0,
  scaleX = 1,
  scaleY = 1,
  tint?: Rgba,
  tintMix = 0
): number {
  let idx = startIdx
  if (!visible) return idx
  const scaledW = w * scaleX
  const baseX = x + (w - scaledW) * 0.5
  const baseY = h > 0 ? y + h * (1 - scaleY) : y
  for (const part of parts) {
    if (idx >= pool.length) break
    const handle = pool[idx]
    idx += 1
    const pw = part.w * scaleX
    const ph = part.h * scaleY
    const px = facing > 0 ? baseX + part.dx * scaleX : baseX + scaledW - part.dx * scaleX - pw
    const py = baseY + part.dy * scaleY
    handle.SetActive(true)
    handle.SetAnchoredPosition(px, -py)
    handle.SetSizeDelta(pw, ph)
    if (tint !== undefined && tintMix > 0) {
      const isDark = part.color[0] + part.color[1] + part.color[2] < 135
      const effMix = isDark ? tintMix * 0.22 : tintMix
      const inv = 1 - effMix
      tintScratch[0] = Math.round(part.color[0] * inv + tint[0] * effMix)
      tintScratch[1] = Math.round(part.color[1] * inv + tint[1] * effMix)
      tintScratch[2] = Math.round(part.color[2] * inv + tint[2] * effMix)
      tintScratch[3] = part.color[3]
      handle.setFillColor(tintScratch)
    } else {
      handle.setFillColor(part.color)
    }
  }
  return idx
}

function fitWorldLabelWidth(
  text: string,
  fontSize: number,
  pad = 24,
  minW = 64,
  maxW = 260
): number {
  const units = measureTextDisplayUnits(text)
  return clamp(Math.ceil(units * fontSize * 0.56) + pad, minW, maxW)
}

/**
 * 隐藏对象池中本帧未使用的尾段，并返回本帧已用数量作为下一帧的高水位。
 * 只回收 `[fromIdx, prevUsed)` 区间：高水位之后的部件上一帧已是隐藏态，无需每帧全池扫描。
 */
function hidePartPoolFrom(pool: RectHandle[], fromIdx: number, prevUsed: number): number {
  const end = Math.min(prevUsed, pool.length)
  for (let i = fromIdx; i < end; i++) {
    pool[i].SetActive(false)
  }
  return fromIdx
}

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
  npcPart: number
  monsterPart: number
  playerRig: number
  remoteRig: number
  bossRig: number
  bossTele: number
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
    handle.SetTransform(sb.x, sb.y, sb.w, sb.h, sb.rot)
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

interface NpcLabelCache {
  activeState: number
  x: number
  y: number
  w: number
  text: string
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
  readonly portalCtrls: Array<ClientUITextBoxControl | undefined>
  readonly npcPartPool: RectHandle[]
  readonly npcCtrls: Array<ClientUITextBoxControl | undefined>
  readonly monsterPartPool: RectHandle[]
  readonly monsterCtrls: Array<ClientUITextBoxControl | undefined>
  readonly lootVeilBeams: Array<IconHandle | undefined>
  readonly lootVeilOuters: Array<IconHandle | undefined>
  readonly lootVeilRings: Array<IconHandle | undefined>
  readonly lootIcons: Array<IconHandle | undefined>
  readonly lootVeilInners: Array<IconHandle | undefined>
  readonly lootBurstRings: Array<IconHandle | undefined>
  readonly lootBurstIcons: Array<IconHandle | undefined>
  readonly waveCtrls: Array<ClientUITextBoxControl | undefined>
  readonly dmgTexts: Array<ClientUITextBoxControl | undefined>
  readonly bossTelePool: RotatedRectHandle[]
  readonly bossRigPool: RotatedRectHandle[]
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
  readonly dummyGuardBgPool: RectHandle[]
  readonly dummyGuardFillPool: RectHandle[]
  readonly debugBoxPool: RotatedRectHandle[]
  readonly rigScratch: RigBox[]
  readonly remoteRigScratch: RigBox[]
  readonly remoteScratch: PlayerState
  readonly bossTeleScratch: RigBox[]
  readonly bossRigScratch: RigBox[]
  readonly bossFxScratch: RigBox[]
  readonly debugScratch: RigBox[]
  readonly bossDebugRectsScratch: DebugHitboxRect[]
  readonly playerCtrls: Array<ClientUITextBoxControl | undefined>
  readonly slashFxCtrls: Array<ClientUITextBoxControl | undefined>
  readonly veilRingColors: LuaColor[]
  readonly burstGoldHaloRamp: LuaColor[]
  readonly burstCyanHaloRamp: LuaColor[]
  readonly burstGoldIconRamp: LuaColor[]
  readonly burstCyanIconRamp: LuaColor[]
  readonly playerLabelCache: PlayerLabelCache
  readonly npcLabelCaches: NpcLabelCache[]
  readonly portalLabelCaches: WorldBoxLabelCache[]
  readonly monsterLabelCaches: WorldBoxLabelCache[]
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
    coins: 0,
    stones: 0,
    protectStones: { 10: 0, 11: 0, 12: 0, 13: 0, 14: 0, 15: 0 },
    upgradeScrolls: { 10: 0, 11: 0, 12: 0, 13: 0, 14: 0, 15: 0 },
    equippedWeaponId: 'tartaglia_bow',
    equippedWeaponUid: 0,
    weaponLvs: { tartaglia_bow: 0 },
    weaponLv: 0,
    weaponPrefixId: 0,
    weaponSuffixId: 0,
    armorLv: 0,
    armorPrefixId: 0,
    armorSuffixId: 0
  }
}

function createEntityRendererState(): EntityRendererState {
  return {
    portalCtrls: [],
    npcPartPool: [],
    npcCtrls: [],
    monsterPartPool: [],
    monsterCtrls: [],
    lootVeilBeams: [],
    lootVeilOuters: [],
    lootVeilRings: [],
    lootIcons: [],
    lootVeilInners: [],
    lootBurstRings: [],
    lootBurstIcons: [],
    waveCtrls: [],
    dmgTexts: [],
    bossTelePool: [],
    bossRigPool: [],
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
    dummyGuardBgPool: [],
    dummyGuardFillPool: [],
    debugBoxPool: [],
    rigScratch: [],
    remoteRigScratch: [],
    remoteScratch: createRemotePlayerScratch(),
    bossTeleScratch: [],
    bossRigScratch: [],
    bossFxScratch: [],
    debugScratch: [],
    bossDebugRectsScratch: [],
    playerCtrls: [],
    slashFxCtrls: [],
    veilRingColors: [],
    burstGoldHaloRamp: [],
    burstCyanHaloRamp: [],
    burstGoldIconRamp: [],
    burstCyanIconRamp: [],
    playerLabelCache: {
      visibleState: -1,
      x: Number.NaN,
      y: Number.NaN,
      w: -1,
      text: '',
      colorKey: ''
    },
    npcLabelCaches: [],
    portalLabelCaches: [],
    monsterLabelCaches: [],
    used: {
      npcPart: 0,
      monsterPart: 0,
      playerRig: 0,
      remoteRig: 0,
      bossRig: 0,
      bossTele: 0,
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
  s.veilRingColors.length = 0
  s.veilRingColors.push(ui.rgba(255, 218, 108, 125), ui.rgba(110, 232, 255, 110))
  s.burstGoldHaloRamp.length = 0
  s.burstCyanHaloRamp.length = 0
  s.burstGoldIconRamp.length = 0
  s.burstCyanIconRamp.length = 0
  for (let step = 0; step < 12; step++) {
    const k = 1 - step / 11
    s.burstGoldHaloRamp.push(ui.rgba(255, 224, 124, Math.round(145 * k)))
    s.burstCyanHaloRamp.push(ui.rgba(110, 234, 255, Math.round(125 * k)))
    s.burstGoldIconRamp.push(ui.rgba(255, 224, 96, Math.round(255 * k)))
    s.burstCyanIconRamp.push(ui.rgba(120, 240, 255, Math.round(255 * k)))
  }

  fillPartPool(ui, worldLayer, rectPrefabId, s.npcPartPool, POOL.NPC_PARTS, 'NpcPart')
  fillRotatedPool(
    ui,
    worldLayer,
    rectPrefabId,
    s.bossTelePool,
    POOL.BOSS_TELEGRAPHS,
    'BossTelegraph'
  )
  fillPartPool(ui, worldLayer, rectPrefabId, s.monsterPartPool, POOL.MONSTER_PARTS, 'MonsterPart')
  fillRotatedPool(ui, worldLayer, rectPrefabId, s.bossRigPool, POOL.BOSS_PARTS, 'BossPart')
  fillBoxPool(ui, worldLayer, boxPrefabId, s.monsterCtrls, POOL.MONSTERS, 'Monster', {
    w: 180,
    h: 36,
    bg: c.clear,
    fontSize: 12,
    fontColor: c.white
  })
  for (let i = 1; i <= POOL.LOOTS; i++) {
    const beam = ui.createSpriteIcon(
      worldLayer,
      imagePrefabId,
      boxPrefabId,
      `LootVeilBeam_${i}`,
      UI_REF_CONSTANTS.GLOW_SOFT_ID,
      c.gold,
      ''
    )
    if (beam) beam.SetActive(false)
    s.lootVeilBeams.push(beam)

    const outer = ui.createSpriteIcon(
      worldLayer,
      imagePrefabId,
      boxPrefabId,
      `LootVeilOuter_${i}`,
      UI_REF_CONSTANTS.GLOW_SOFT_ID,
      c.weakPurple,
      ''
    )
    if (outer) outer.SetActive(false)
    s.lootVeilOuters.push(outer)

    const ring = ui.createSpriteIcon(
      worldLayer,
      imagePrefabId,
      boxPrefabId,
      `LootVeilRing_${i}`,
      UI_REF_CONSTANTS.CIRCLE_RING_THIN_ID,
      c.gold,
      ''
    )
    if (ring) ring.SetActive(false)
    s.lootVeilRings.push(ring)
  }
  for (let i = 1; i <= POOL.LOOTS; i++) {
    const icon = ui.createSpriteIcon(
      worldLayer,
      imagePrefabId,
      boxPrefabId,
      `Loot_${i}`,
      UI_REF_CONSTANTS.LOOT_COIN_ICON_ID,
      c.coin,
      '$'
    )
    if (icon) {
      icon.SetActive(false)
      s.lootIcons.push(icon)
    }
  }
  for (let i = 1; i <= POOL.LOOTS; i++) {
    const inner = ui.createSpriteIcon(
      worldLayer,
      imagePrefabId,
      boxPrefabId,
      `LootVeilInner_${i}`,
      UI_REF_CONSTANTS.GLOW_SOFT_ID,
      c.cyan,
      ''
    )
    if (inner) inner.SetActive(false)
    s.lootVeilInners.push(inner)
  }
  for (let i = 1; i <= POOL.LOOT_BURSTS; i++) {
    const bRing = ui.createSpriteIcon(
      worldLayer,
      imagePrefabId,
      boxPrefabId,
      `LootBurstRing_${i}`,
      UI_REF_CONSTANTS.GLOW_SOFT_ID,
      c.gold,
      ''
    )
    if (bRing) bRing.SetActive(false)
    s.lootBurstRings.push(bRing)

    const bIcon = ui.createSpriteIcon(
      worldLayer,
      imagePrefabId,
      boxPrefabId,
      `LootBurstIcon_${i}`,
      UI_REF_CONSTANTS.LOOT_PROTECT_STONE_ICON_ID,
      c.gold,
      '✦'
    )
    if (bIcon) bIcon.SetActive(false)
    s.lootBurstIcons.push(bIcon)
  }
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
  fillPartPool(ui, worldLayer, boxPrefabId, s.dummyGuardBgPool, 1, 'DummyGuardBg')
  fillPartPool(ui, worldLayer, boxPrefabId, s.dummyGuardFillPool, 1, 'DummyGuardFill')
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
  fillBoxPool(ui, worldLayer, boxPrefabId, s.portalCtrls, POOL.PORTALS, 'Portal', {
    w: 184,
    h: 26,
    bg: c.hudBg,
    fontSize: 12,
    fontColor: c.cyan
  })
  fillBoxPool(ui, worldLayer, boxPrefabId, s.npcCtrls, POOL.NPCS, 'Npc', {
    w: 160,
    h: 26,
    bg: c.hudBg,
    fontSize: 12,
    fontColor: c.gold
  })
  s.npcLabelCaches.length = 0
  for (let i = 0; i < POOL.NPCS; i++) {
    s.npcLabelCaches.push({
      activeState: -1,
      x: Number.NaN,
      y: Number.NaN,
      w: -1,
      text: ''
    })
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
    const effTime =
      p.actionState === 'idle' || p.actionState === 'run'
        ? p.actionTime % moveDef.duration
        : Math.min(p.actionTime, moveDef.duration)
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
    if (world.currentMap.id === SMASH_ARENA_MAP_ID) {
      for (let fi = 0; fi < world.smash.fighters.length; fi++) {
        if (world.smash.fighters[fi].isPlayer) {
          smashPlayer = world.smash.fighters[fi]
          break
        }
      }
    }
    const smashPlayerTeamTag =
      smashPlayer !== undefined && world.smash.matchType === 'team'
        ? smashPlayer.team === 'red'
          ? '[红] '
          : '[蓝] '
        : ''
    const playerText =
      smashPlayer !== undefined
        ? `${smashPlayerTeamTag}${heroProto.name} ${Math.round(smashPlayer.knockPct)}%`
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
      smashPlayer !== undefined ? getSmashKnockTier(smashPlayer.knockPct) : undefined
    const colorKey = isDebugInvuln
      ? 'debug'
      : smashTier !== undefined
        ? `smash:${smashTier}`
        : 'cyan'
    if (colorKey !== cache.colorKey) {
      cache.colorKey = colorKey
      if (isDebugInvuln) {
        playerCtrl.fontColor = c.gold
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

  const inSmashArena = world.currentMap.id === SMASH_ARENA_MAP_ID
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
    const effTime =
      remoteState === 'idle' || remoteState === 'run'
        ? remoteActionTime % moveDef.duration
        : Math.min(remoteActionTime, moveDef.duration)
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
    if (nameCtrl) {
      nameCtrl.SetActive(true)
      const rawName = r.name !== '' ? r.name : `P${r.pid}`
      if (inSmashMatch && smashRemote !== undefined) {
        setBoxRect(nameCtrl, rcx - 88, r.y - 44, 176, 26)
        const shortName = truncateDisplayName(rawName, 8)
        const pctVal = Math.round(smashRemote.knockPct)
        const tier = getSmashKnockTier(pctVal)
        const smashTeamTag =
          world.smash.matchType === 'team' ? (smashRemote.team === 'red' ? '[红] ' : '[蓝] ') : ''
        nameCtrl.text = `${smashTeamTag}${shortName} ${pctVal}%`
        nameCtrl.fontColor =
          smashRemote.respawnInvulnTimer > 0
            ? c.cyan
            : tier === 'lethal'
              ? c.red
              : tier === 'danger'
                ? ui.rgba(251, 146, 60, 255)
                : tier === 'warn'
                  ? c.gold
                  : c.white
      } else {
        setBoxRect(nameCtrl, rcx - 108, r.y - 46, 216, 28)
        const shortName = truncateDisplayName(rawName, r.dead ? 10 : 12)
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
          nameCtrl.text = r.dead ? `[KO] ${shortName}` : `${tag} ${shortName}${pvpSuffix}`
          nameCtrl.fontColor =
            r.dead || r.pvpStatusTag === 2
              ? c.red
              : r.pvpStatusTag === 1
                ? c.emerald
                : r.pvpStatusTag === 4
                  ? c.gold
                  : pvpSlot === 'red'
                    ? c.red
                    : pvpSlot === 'blue'
                      ? c.cyan
                      : pvpSlot === 'spec'
                        ? c.white
                        : c.gold
        } else {
          nameCtrl.text = r.dead ? `[战败] ${shortName}` : shortName
          nameCtrl.fontColor = r.dead ? c.red : isHostPeer ? c.gold : c.white
        }
      }
    }
    const hpBg = s.remoteHpBgPool[remoteSlot]
    const hpFill = s.remoteHpFillPool[remoteSlot]
    const barW = inSmashMatch ? 54 : 46
    const barH = 5
    const smashPctVal =
      inSmashMatch && smashRemote !== undefined ? Math.round(smashRemote.knockPct) : 0
    const smashTier = inSmashMatch ? getSmashKnockTier(smashPctVal) : 'safe'
    const ratio = inSmashMatch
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
      const hpColor = inSmashMatch
        ? smashTier === 'lethal'
          ? ([248, 82, 82, 255] as const)
          : smashTier === 'danger'
            ? ([251, 146, 60, 255] as const)
            : smashTier === 'warn'
              ? ([250, 204, 21, 255] as const)
              : ([226, 238, 255, 255] as const)
        : r.dead || (inPvpMatch && pvpSlot === 'red')
          ? C_MP_HP_DEAD
          : inPvpMatch && pvpSlot === 'blue'
            ? ([80, 210, 255, 240] as const)
            : isHostPeer
              ? C_MP_HP_HOST
              : C_MP_HP_ALIVE
      hpFill.setFillColor(hpColor)
    }
    s.remoteStaminaBgPool[remoteSlot]?.SetActive(false)
    s.remoteStaminaFillPool[remoteSlot]?.SetActive(false)
    remoteSlot += 1
  }
  const remoteRigCountBeforeAi = remoteRigCount
  // 若开启了竞技场 AI 对练，则用完整英雄骨骼渲染 AI 对手
  if (world.pvp.phase === 'training' && world.pvp.ai.active && remoteSlot < POOL.REMOTE_PLAYERS) {
    const ai = world.pvp.ai
    const aiActor = ai.actor
    const heroProto = getHeroProto(aiActor.heroId)
    const aiMoveDef = getMoveDef(aiActor.actionState, aiActor.heroId)
    const effTime =
      aiActor.actionState === 'idle' || aiActor.actionState === 'run'
        ? aiActor.actionTime % aiMoveDef.duration
        : Math.min(aiActor.actionTime, aiMoveDef.duration)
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
      nameCtrl.SetActive(true)
      setBoxRect(nameCtrl, acx - 108, aiActor.y - 46, 216, 30)
      nameCtrl.text = `[${diffBadge}] ${heroProto.name}${stateBadge}`
      nameCtrl.fontColor =
        d.protectTimer > 0
          ? c.cyan
          : d.guardBrokenTimer > 0
            ? c.red
            : aiSuperArmor
              ? c.gold
              : ai.difficulty === 'master'
                ? c.gold
                : c.emerald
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

  // 悬崖击飞大乱斗：复用 REMOTE_PLAYERS 槽位渲染最多 3 名 AI 参战者与头顶击飞值
  if (world.currentMap.id === SMASH_ARENA_MAP_ID) {
    for (let fi = 0; fi < world.smash.fighters.length && remoteSlot < POOL.REMOTE_PLAYERS; fi++) {
      const f = world.smash.fighters[fi]
      const aiActor = f.actor
      if (f.isPlayer || f.isRemote || !f.alive || aiActor === undefined) continue
      const heroProto = getHeroProto(aiActor.heroId)
      const aiMoveDef = getMoveDef(aiActor.actionState, aiActor.heroId)
      const effTime =
        aiActor.actionState === 'idle' || aiActor.actionState === 'run'
          ? aiActor.actionTime % aiMoveDef.duration
          : Math.min(aiActor.actionTime, aiMoveDef.duration)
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
        nameCtrl.SetActive(true)
        setBoxRect(nameCtrl, acx - 80, aiActor.y - 44, 160, 26)
        const aiTeamTag =
          world.smash.matchType === 'team' ? (f.team === 'red' ? '[红] ' : '[蓝] ') : ''
        nameCtrl.text = `${aiTeamTag}${aiTag} ${pctVal}%`
        nameCtrl.fontColor =
          f.respawnInvulnTimer > 0
            ? c.cyan
            : tier === 'lethal'
              ? c.red
              : tier === 'danger'
                ? ui.rgba(251, 146, 60, 255)
                : tier === 'warn'
                  ? c.gold
                  : c.white
      }
      const barW = 54
      const barH = 5
      const pctRatio = clamp(pctVal / 200, 0, 1)
      const hpBg = s.remoteHpBgPool[remoteSlot]
      const hpFill = s.remoteHpFillPool[remoteSlot]
      if (hpBg !== undefined) {
        hpBg.SetActive(true)
        hpBg.SetAnchoredPosition(acx - barW * 0.5, -(aiActor.y - 12))
        hpBg.SetSizeDelta(barW, barH)
        hpBg.setFillColor(C_MP_HP_BG)
      }
      if (hpFill !== undefined) {
        hpFill.SetActive(pctRatio > 0)
        hpFill.SetAnchoredPosition(acx - barW * 0.5 + 1, -(aiActor.y - 11))
        hpFill.SetSizeDelta(Math.max(2, (barW - 2) * pctRatio), barH - 2)
        hpFill.setFillColor(
          tier === 'lethal'
            ? [248, 82, 82, 255]
            : tier === 'danger'
              ? [251, 146, 60, 255]
              : tier === 'warn'
                ? [250, 204, 21, 255]
                : [226, 238, 255, 255]
        )
      }
      const stBg = s.remoteStaminaBgPool[remoteSlot]
      const stFill = s.remoteStaminaFillPool[remoteSlot]
      const aiBroken = f.guardBrokenTimer > 0
      const stRatio = aiBroken
        ? clamp(f.guardBrokenTimer / SMASH_MATCH.GUARD_BREAK_STUN_SEC, 0, 1)
        : clamp(f.guardStamina / SMASH_MATCH.GUARD_MAX_STAMINA, 0, 1)
      if (stBg !== undefined) {
        stBg.SetActive(true)
        stBg.SetAnchoredPosition(acx - barW * 0.5, -(aiActor.y - 6))
        stBg.SetSizeDelta(barW, 3)
        stBg.setFillColor(C_PVP_STAMINA_BG)
      }
      if (stFill !== undefined) {
        stFill.SetActive(stRatio > 0)
        stFill.SetAnchoredPosition(acx - barW * 0.5 + 1, -(aiActor.y - 5))
        stFill.SetSizeDelta(Math.max(1, (barW - 2) * stRatio), 2)
        stFill.setFillColor(aiBroken ? C_PVP_BROKEN_FILL : C_PVP_DODGE_FILL)
      }
      remoteSlot += 1
    }
  }

  for (let i = remoteSlot; i < POOL.REMOTE_PLAYERS; i++) {
    s.remoteNameCtrls[i]?.SetActive(false)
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

function renderPortalsAndNpcs(s: EntityRendererState, ui: UiKit, world: MapleWorld): void {
  const c = ui.colors
  const activeZone = getActiveCameraZone(world)
  const portals = world.currentMap.portals
  const victoryPortals =
    world.currentMap.victoryPortals !== undefined && world.currentMap.victoryPortals.length > 0
      ? world.currentMap.victoryPortals
      : world.currentMap.victoryPortal !== undefined
        ? [world.currentMap.victoryPortal]
        : []
  for (let i = 0; i < POOL.PORTALS; i++) {
    const ctrl = s.portalCtrls[i]
    const isVictorySlot = i >= portals.length && i < portals.length + victoryPortals.length
    const rawData =
      i < portals.length
        ? portals[i]
        : isVictorySlot
          ? victoryPortals[i - portals.length]
          : undefined
    const data =
      rawData !== undefined && isXInActiveZone(activeZone, rawData.x) ? rawData : undefined
    if (ctrl) {
      if (data === undefined) {
        syncWorldBoxLabel(ctrl, s.portalLabelCaches, i, false, 0, 0, 0, 0, '', '', c.white)
        continue
      }
      const isLocked = isVictorySlot && !world.victoryPortalActive
      const isBossPortal = isBossPortalDef(data)
      const isEndlessPortal = false
      let labelText: string
      let colorKey: string
      let colorVal: LuaColor
      if (isLocked) {
        colorKey = 'red'
        colorVal = c.red
        labelText = `[未解锁] ${data.label}`
      } else {
        if (data.portalTint === 'crimson') {
          colorKey = 'red'
          colorVal = c.red
        } else if (data.portalTint === 'shrine') {
          colorKey = 'emerald'
          colorVal = c.emerald
        } else if (data.portalTint === 'gold') {
          colorKey = 'gold'
          colorVal = c.gold
        } else if (data.portalTint === 'cyan') {
          colorKey = 'cyan'
          colorVal = c.cyan
        } else if (isBossPortal || isEndlessPortal) {
          colorKey = 'gold'
          colorVal = c.gold
        } else {
          colorKey = 'cyan'
          colorVal = c.cyan
        }
        const baseLabel = data.label
        labelText =
          data.portalSubLabel !== undefined && data.portalSubLabel !== ''
            ? `${baseLabel}\n${data.portalSubLabel}`
            : baseLabel
      }
      const hasSub = labelText.includes('\n')
      const labelW = fitWorldLabelWidth(labelText, 12, 24, 96, 260)
      const labelH = isLocked || hasSub ? 38 : 24
      const labelY = isLocked || hasSub ? data.groundY - 144 : data.groundY - 130
      syncWorldBoxLabel(
        ctrl,
        s.portalLabelCaches,
        i,
        true,
        data.x - labelW * 0.5,
        labelY,
        labelW,
        labelH,
        labelText,
        colorKey,
        colorVal
      )
    }
  }

  const npcs = world.currentMap.npcs
  for (let i = 0; i < POOL.NPCS; i++) {
    const ctrl = s.npcCtrls[i]
    const data = npcs[i]
    if (ctrl) {
      const cache = s.npcLabelCaches[i]
      const active = data !== undefined
      if (cache === undefined) {
        ctrl.SetActive(active)
        if (data !== undefined) {
          const npcW = fitWorldLabelWidth(data.name, 12, 22, 64, 180)
          const npcY = data.groundY - Math.max(data.h + 56, 128)
          setBoxRect(ctrl, data.x + data.w * 0.5 - npcW * 0.5, npcY, npcW, 24)
          ctrl.text = data.name
        }
      } else {
        const nextActiveState = active ? 1 : 0
        if (nextActiveState !== cache.activeState) {
          cache.activeState = nextActiveState
          ctrl.SetActive(active)
        }
        if (data !== undefined) {
          const npcW = fitWorldLabelWidth(data.name, 12, 22, 64, 180)
          const npcX = data.x + data.w * 0.5 - npcW * 0.5
          const npcY = data.groundY - Math.max(data.h + 56, 128)
          if (npcX !== cache.x || npcY !== cache.y || npcW !== cache.w) {
            cache.x = npcX
            cache.y = npcY
            cache.w = npcW
            setBoxRect(ctrl, npcX, npcY, npcW, 24)
          }
          if (data.name !== cache.text) {
            cache.text = data.name
            ctrl.text = data.name
          }
        }
      }
    }
  }
  s.used.npcPart = hidePartPoolFrom(s.npcPartPool, 0, s.used.npcPart)
}

function renderMonstersAndBossFx(s: EntityRendererState, ui: UiKit, world: MapleWorld): void {
  const c = ui.colors
  const activeZone = getActiveCameraZone(world)
  const inEndlessAbyss = false
  const hasNonEliteMobs = false
  let monsterPartIdx = 0
  let bossRigCount = 0
  let dummyGuardVisible = false
  for (let i = 0; i < POOL.MONSTERS; i++) {
    const ctrl = s.monsterCtrls[i]
    const rawM = world.monsters[i]
    const isHiddenPvpProxy =
      rawM !== undefined &&
      ((rawM.pvpOwnerPid !== undefined && rawM.pvpOwnerPid > 0) ||
        (rawM.proto.pvpTarget === true && world.pvp.ai.active) ||
        rawM.proto.smashTarget === true)
    const m =
      rawM !== undefined && !isHiddenPvpProxy && isXInActiveZone(activeZone, rawM.x + rawM.w * 0.5)
        ? rawM
        : undefined
    if (m !== undefined) {
      {
        let drawX = m.x
        let drawY = m.y
        let sx = 1
        let sy = 1
        let tint: Rgba | undefined
        let tintMix = 0
        if (m.hurtFlashTimer > 0) {
          const fu = clamp(m.hurtFlashTimer / 0.085, 0, 1)
          drawX -= m.dir * 2.5 * fu
          sx = 1 - 0.06 * fu
          sy = 1 + 0.06 * fu
          tint = [255, 212, 192, 255]
          tintMix = 0.34 * fu
        } else if (m.atkState === 'windup') {
          if (m.bossFiredMask.ranged === true) {
            drawY -= 5 + Math.sin(world.worldTime * 26) * 2
            sx = 0.92
            sy = 1.14
            tint = [103, 232, 249, 255]
            tintMix = 0.52 + 0.24 * Math.sin(world.worldTime * 30)
          } else if (m.bossFiredMask.poison === true) {
            drawY -= 3
            sx = 1.08
            sy = 0.88
            tint = [56, 189, 248, 255]
            tintMix = 0.48 + 0.22 * Math.sin(world.worldTime * 26)
          } else {
            drawX -= m.dir * 5
            sx = 1.12
            sy = 0.82
            tint = [255, 95, 70, 255]
            tintMix = 0.45 + 0.2 * Math.sin(world.worldTime * 28)
          }
        } else if (m.atkState === 'strike') {
          drawX += m.dir * 7
          sx = 1.16
          sy = 0.9
        }
        monsterPartIdx = drawEntityParts(
          s.monsterPartPool,
          monsterPartIdx,
          drawX,
          drawY,
          m.w,
          m.dir,
          m.proto.parts,
          true,
          m.h,
          sx,
          sy,
          tint,
          tintMix
        )
      }
    }
    if (ctrl) {
      const isBossTag = m !== undefined && m.proto.bossKind !== undefined
      const showCtrl =
        m !== undefined && (world.showMonsterHp || (isBossTag && m.bossWeakSpotExposed))
      if (!showCtrl || m === undefined) {
        syncWorldBoxLabel(ctrl, s.monsterLabelCaches, i, false, 0, 0, 0, 0, '', '', c.white)
      } else {
        const hasAffix = m.proto.affixes !== undefined && m.proto.affixes.length > 0
        let statusTag = ''
        if ((m.armorBreakTimer ?? 0) > 0) statusTag += ` ▼碎甲${m.armorBreakLv ?? 1}`
        if ((m.frostSlowTimer ?? 0) > 0) statusTag += ' ◇冰缓'
        if ((m.shockStunTimer ?? 0) > 0) statusTag += ' ✦麻痹'
        if (hasNonEliteMobs && m.proto.isElite === true) statusTag += ' ◈共生盾'
        if (inEndlessAbyss && world.endlessRun.timeCollapseExpired && m.proto.pvpTarget !== true) {
          statusTag += ' ▲狂暴'
        }
        const boxW = isBossTag ? 264 : hasAffix || statusTag !== '' ? 256 : 204
        const boxH = isBossTag ? 44 : 38
        const yOff = isBossTag ? -56 : -34
        const isElite = m.proto.isElite === true
        const nameTag = isElite && !hasAffix ? `[精英] ${m.proto.name}` : m.proto.name
        const isLatchedTentacle = m.proto.drainsGimmick !== undefined && m.bossMove === 'latched'
        let nextColorKey: string
        let nextColor: LuaColor
        let nextText: string
        if (m.proto.pvpTarget === true) {
          const d = world.pvp.dummy
          const stateBadge = d.downed
            ? ' [重置中]'
            : d.protectTimer > 0
              ? ' [受身无敌]'
              : d.guardBrokenTimer > 0
                ? ' [破盾]'
                : ''
          nextColorKey = d.protectTimer > 0 ? 'cyan' : d.guardBrokenTimer > 0 ? 'red' : 'gold'
          nextColor = d.protectTimer > 0 ? c.cyan : d.guardBrokenTimer > 0 ? c.red : c.gold
          nextText = `${m.proto.name}${stateBadge}\n${m.hp}/${m.maxHp}`
          if (d.behavior === 'guard') {
            dummyGuardVisible = true
            const dcx = m.x + m.w * 0.5
            const barW = 54
            const barH = 4
            const broken = d.guardBrokenTimer > 0
            const gRatio = broken
              ? clamp(d.guardBrokenTimer / PVP_GLOBAL.GUARD.BREAK_STUN_SEC, 0, 1)
              : clamp(d.guardStamina / PVP_GLOBAL.GUARD.MAX_STAMINA, 0, 1)
            const gBg = s.dummyGuardBgPool[0]
            const gFill = s.dummyGuardFillPool[0]
            if (gBg !== undefined) {
              gBg.SetActive(true)
              gBg.SetAnchoredPosition(dcx - barW * 0.5, -(m.y - 4))
              gBg.SetSizeDelta(barW, barH)
              gBg.setFillColor(C_PVP_STAMINA_BG)
            }
            if (gFill !== undefined) {
              gFill.SetActive(gRatio > 0)
              gFill.SetAnchoredPosition(dcx - barW * 0.5 + 1, -(m.y - 3))
              gFill.SetSizeDelta(Math.max(1, (barW - 2) * gRatio), barH - 2)
              gFill.setFillColor(broken ? C_PVP_BROKEN_FILL : C_PVP_GUARD_FILL)
            }
          }
        } else if (isBossTag) {
          nextColorKey = 'gold'
          nextColor = c.gold
          if (!world.showMonsterHp) {
            nextText = `▼ 弱点暴露 ▼${statusTag}`
          } else {
            nextText = m.bossWeakSpotExposed
              ? `${m.proto.name}${statusTag}\n▼ 弱点暴露 ${m.hp}/${m.maxHp} ▼`
              : `${m.proto.name} [P${m.bossPhase}]${statusTag}\n${m.hp}/${m.maxHp}`
          }
        } else if (isLatchedTentacle) {
          nextColorKey = 'red'
          nextColor = c.red
          nextText = `${nameTag} [攀附船体!]${statusTag}\n${m.hp}/${m.maxHp}`
        } else if (m.atkState === 'windup') {
          nextColorKey = 'red'
          nextColor = c.red
          nextText = `${nameTag} [!]${statusTag}\n${m.hp}/${m.maxHp}`
        } else {
          nextColorKey = isElite ? 'gold' : statusTag !== '' ? 'cyan' : 'white'
          nextColor = isElite ? c.gold : statusTag !== '' ? c.cyan : c.white
          nextText = `${nameTag}${statusTag}\n${m.hp}/${m.maxHp}`
        }
        syncWorldBoxLabel(
          ctrl,
          s.monsterLabelCaches,
          i,
          true,
          m.x + m.w * 0.5 - boxW * 0.5,
          m.y + yOff,
          boxW,
          boxH,
          nextText,
          nextColorKey,
          nextColor
        )
      }
    }
  }
  if (!dummyGuardVisible) {
    s.dummyGuardBgPool[0]?.SetActive(false)
    s.dummyGuardFillPool[0]?.SetActive(false)
  }
  for (let ai = 0; ai < world.poisonDeathAnims.length; ai++) {
    const anim = world.poisonDeathAnims[ai]
    const p = clamp(anim.elapsed / Math.max(0.01, anim.duration), 0, 1)
    const pulse = Math.sin(world.worldTime * 36) * 0.08 * p
    let sx = 1 + p * 0.48 + pulse
    let sy = Math.max(0.68, 1.06 - p * 0.22 - pulse * 0.65)
    if (p > 0.84) {
      sx *= 1.18
      sy *= 1.24
    }
    const tintCol: Rgba = [72, 208, 255, 255]
    monsterPartIdx = drawEntityParts(
      s.monsterPartPool,
      monsterPartIdx,
      anim.x,
      anim.y,
      anim.w,
      anim.dir,
      anim.parts,
      true,
      anim.h,
      sx,
      sy,
      tintCol,
      0.38 + p * 0.58
    )
  }
  s.used.monsterPart = hidePartPoolFrom(s.monsterPartPool, monsterPartIdx, s.used.monsterPart)
  s.used.bossRig = syncRotatedRigPool(s.bossRigPool, s.bossRigScratch, bossRigCount, s.used.bossRig)

  const bossTeleCount = 0
  s.used.bossTele = syncRotatedRigPool(
    s.bossTelePool,
    s.bossTeleScratch,
    bossTeleCount,
    s.used.bossTele
  )

  let bossFxCount = 0
  let shapeFxCount = 0
  const emitShape: ShapeEmit = (img, x, y, w, h, rot, r, g, b, a) => {
    if (shapeFxCount >= POOL.SHAPE_FX) return
    if (shapeFxCount >= s.shapeFxScratch.length) {
      s.shapeFxScratch.push({ img, x, y, w, h, rot, r, g, b, a })
    } else {
      const slot = s.shapeFxScratch[shapeFxCount]
      slot.img = img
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

  // 雷霆收割（落雷 + 贴地电弧冲击环） / 重势破阵（贴地冲击环 + 两侧气浪 + 碎石）
  const bursts = world.endlessRun.thunderBursts
  for (let bi = 0; bi < bursts.length; bi++) {
    const tb = bursts[bi]
    const p = clamp01(tb.elapsed / Math.max(0.01, tb.duration))
    const fade = 1 - p
    const ease = easeOutCubic(p)
    if (tb.kind === 'heavy') {
      const dist = 24 + (tb.radius - 24) * ease
      fxRing(emitShape, tb.x, tb.y - 4, dist * 2, 0.26, FXC.HEAVY, 220 * fade)
      fxGlow(emitShape, tb.x, tb.y - 8, dist * 1.2, FXC.HEAVY, 90 * fade)
      for (const dir of [-1, 1] as const) {
        emitShape(
          FX_IMG_TRI,
          tb.x + dir * dist,
          tb.y - 14,
          16,
          30 * (1 - p * 0.4),
          dir * 90,
          FXC.HEAVY_LIGHT[0],
          FXC.HEAVY_LIGHT[1],
          FXC.HEAVY_LIGHT[2],
          Math.round(230 * fade)
        )
      }
      fxSparkBurst(
        emitShape,
        tb.x,
        tb.y - 8,
        p,
        6,
        tb.radius * 0.7,
        bi * 1.3,
        FXC.HEAVY_LIGHT,
        200,
        9,
        40
      )
    } else {
      if (p < 0.5) {
        const seed = bi * 7 + Math.floor(world.worldTime * 30)
        fxLightningBolt(
          emitShape,
          tb.x,
          tb.y - 170,
          tb.y + 8,
          4,
          16,
          seed,
          FXC.STORM,
          240 * (1 - p / 0.5),
          10
        )
      }
      fxRing(emitShape, tb.x, tb.y + 8, 20 + tb.radius * 2 * ease, 0.3, FXC.STORM, 220 * fade)
      fxStarFlash(emitShape, tb.x, tb.y, 40 * fade + 10, 45, FXC.STORM_CORE, 230 * fade)
      fxSparkBurst(emitShape, tb.x, tb.y, p, 6, tb.radius * 0.7, bi * 2.1, FXC.STORM_CORE, 210, 12)
    }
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

  if (world.currentMap.id === SMASH_ARENA_MAP_ID) {
    const smash = world.smash
    const smNow = world.worldTime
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
    // 2. 乱斗道具（分类型清晰像素剪影：狂风晶石 / 冲击爆弹 / 圣泉药瓶）
    for (let oi = 0; oi < smash.orbs.length; oi++) {
      const orb = smash.orbs[oi]
      const oy = orb.y + Math.sin(orb.bobPhase) * 5
      const col = orb.kind === 'gale' ? FXC.GOLD : orb.kind === 'bomb' ? FXC.BLOOD : FXC.EMERALD
      const core =
        orb.kind === 'gale'
          ? FXC.GALE_LIGHT
          : orb.kind === 'bomb'
            ? FXC.FIRE_LIGHT
            : FXC.BASTION_LIGHT
      // 地面柔光柱 + 外圈微光，提高辨识度
      emitShape(FX_IMG_CIRCLE, orb.x, oy, 46, 46, 0, col[0], col[1], col[2], 64)
      emitShape(FX_IMG_RING, orb.x, oy, 38, 38, (smNow * 80) % 360, core[0], core[1], core[2], 145)

      if (orb.kind === 'gale') {
        // 狂风神力：黑边金青棱晶 + 双旋翼风矢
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
      } else if (orb.kind === 'bomb') {
        // 冲击爆弹：暗铁圆弹体 + 金属高光 + 斜插引信 + 闪烁火星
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
        // 圣泉甘露：木塞瓶口 + 翠绿药瓶 + 亮薄荷液芯 + 气泡
        emitFxBox(orb.x, oy - 12, 10, 8, 0, 22, 32, 28, 255)
        emitFxBox(orb.x, oy - 14, 7, 4, 0, 182, 132, 74, 255)
        emitShape(FX_IMG_CIRCLE, orb.x, oy + 3, 26, 24, 0, 16, 48, 34, 255)
        emitShape(FX_IMG_CIRCLE, orb.x, oy + 3, 20, 18, 0, 52, 211, 153, 255)
        emitShape(FX_IMG_CIRCLE, orb.x, oy + 5, 13, 10, 0, 167, 243, 208, 255)
        emitShape(FX_IMG_CIRCLE, orb.x - 4, oy - 1, 4, 4, 0, 255, 255, 255, 235)
      }
    }
    // 3. 击飞失控头顶晕眩星标 + 边界红色警戒环
    if (smash.phase === 'fighting') {
      for (let fi = 0; fi < smash.fighters.length; fi++) {
        const f = smash.fighters[fi]
        if (!f.alive) continue
        const fa = f.isPlayer ? world.player : f.actor
        if (fa === undefined) continue
        if (fa.actionState === 'hurt' && fa.knockbackTimer > 0.12) {
          const fcx = fa.x + fa.w * 0.5
          const fy = fa.y - 12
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
        pcx < SMASH_BLAST.LEFT + 95 ||
        pcx > SMASH_BLAST.RIGHT - 95 ||
        world.player.y + world.player.h > SMASH_BLAST.BOTTOM - 95 ||
        pcy < SMASH_BLAST.TOP + 95
      ) {
        const warnA = Math.round(140 + 90 * Math.sin(smNow * 16))
        emitShape(FX_IMG_RING, pcx, pcy, 76, 76, (smNow * 180) % 360, 248, 82, 82, warnA)
      }
    }
  }

  for (let pi = 0; pi < world.heroProjectiles.length; pi++) {
    const pr = world.heroProjectiles[pi]
    const cx = pr.x + pr.w * 0.5
    const cy = pr.y + pr.h * 0.5
    if (pr.kind === 'dawn_phoenix') {
      const flap = Math.sin(world.worldTime * 22) * 10
      emitShape(FX_IMG_CIRCLE, cx, cy, 88, 72, 0, 251, 146, 60, 115)
      emitShape(FX_IMG_CIRCLE, cx + pr.facing * 8, cy, 48, 36, 0, 254, 240, 138, 225)
      emitShape(
        FX_IMG_TRI,
        cx - pr.facing * 12,
        cy - 16 - flap * 0.5,
        42,
        26,
        pr.facing * 60,
        249,
        115,
        22,
        235
      )
      emitShape(
        FX_IMG_TRI,
        cx - pr.facing * 12,
        cy + 16 + flap * 0.5,
        42,
        26,
        pr.facing * 120,
        239,
        68,
        68,
        235
      )
      emitShape(FX_IMG_RECT, cx - pr.facing * 36, cy, 46, 12, 0, 253, 186, 116, 185)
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
      emitShape(
        FX_IMG_CIRCLE,
        f.x,
        f.y - 8,
        f.radius * 2,
        f.radius * 0.72,
        0,
        52,
        211,
        153,
        Math.round(48 * fade)
      )
      emitShape(
        FX_IMG_RING,
        f.x,
        f.y - 4,
        f.radius * 2,
        f.radius * 0.56,
        0,
        167,
        243,
        208,
        Math.round(160 * fade)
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
    } else {
      const sz = f.radius * 2 * (0.45 + 0.75 * p)
      emitShape(
        FX_IMG_CIRCLE,
        f.x,
        f.y,
        sz * 0.7,
        sz * 0.7,
        0,
        56,
        189,
        248,
        Math.round(130 * fade)
      )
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
        FX_IMG_STAR5,
        f.x,
        f.y,
        sz * 0.62,
        sz * 0.62,
        (p * 120) % 360,
        224,
        248,
        255,
        Math.round(240 * fade)
      )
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

  s.used.bossFx = syncRotatedRigPool(s.bossFxPool, s.bossFxScratch, bossFxCount, s.used.bossFx)
  s.used.shapeFx = syncShapePool(s.shapeFxPool, s.shapeFxScratch, shapeFxCount, s.used.shapeFx)
}

function renderLootsAndBursts(s: EntityRendererState, ui: UiKit, world: MapleWorld): void {
  const c = ui.colors
  for (let i = 0; i < POOL.LOOTS; i++) {
    const icon = s.lootIcons[i]
    const beam = s.lootVeilBeams[i]
    const outer = s.lootVeilOuters[i]
    const ring = s.lootVeilRings[i]
    const inner = s.lootVeilInners[i]
    const l = world.loots[i]
    const isVeiled = l !== undefined && l.veiled === true
    if (beam !== undefined) beam.SetActive(isVeiled)
    if (outer !== undefined) outer.SetActive(isVeiled)
    if (ring !== undefined) ring.SetActive(isVeiled)
    if (inner !== undefined) inner.SetActive(isVeiled)
    if (icon !== undefined) {
      icon.SetActive(l !== undefined)
      if (l !== undefined) {
        const bobY = l.grounded ? Math.sin(world.worldTime * 5 + i * 1.3) * 2.5 : 0
        const lcx = l.x + l.w * 0.5
        const lcy = l.y + l.h * 0.5 + bobY
        if (isVeiled) {
          const isHigh = l.highValue === true
          const pulse = 0.5 + 0.5 * Math.sin(world.worldTime * (isHigh ? 5.2 : 3.2) + i * 1.7)
          const driftX = Math.sin(world.worldTime * 2.4 + i) * 7
          const driftY = Math.cos(world.worldTime * 2.9 + i * 0.8) * 3
          if (beam !== undefined) {
            beam.SetCenterPose(
              lcx,
              lcy - (isHigh ? 56 : 26),
              isHigh ? 44 + pulse * 10 : 30 + pulse * 4,
              isHigh ? 142 + pulse * 24 : 74 + pulse * 10
            )
            beam.SetTint(isHigh ? c.gold : c.wave)
          }
          if (outer !== undefined) {
            outer.SetCenterPose(
              lcx + driftX,
              lcy + driftY,
              isHigh ? 64 + pulse * 12 : 50 + pulse * 6,
              isHigh ? 48 + pulse * 8 : 38 + pulse * 4
            )
            outer.SetTint(isHigh ? c.critOrange : c.weakPurple)
          }
          if (ring !== undefined) {
            ring.SetCenterPose(
              lcx,
              lcy,
              isHigh ? 46 + pulse * 6 : 38 + pulse * 4,
              isHigh ? 46 + pulse * 6 : 38 + pulse * 4,
              world.worldTime * (isHigh ? 75 : -45)
            )
            ring.SetTint(isHigh ? (s.veilRingColors[0] ?? c.gold) : (s.veilRingColors[1] ?? c.cyan))
          }
          if (inner !== undefined) {
            inner.SetCenterPose(
              lcx - driftX * 0.75,
              lcy - 3 - driftY * 0.6,
              isHigh ? 42 + pulse * 8 : 34 + pulse * 4,
              isHigh ? 32 + pulse * 6 : 26 + pulse * 4
            )
            inner.SetTint(isHigh ? c.weakCritGold : c.stone)
          }
          icon.SetSprite(
            UI_REF_CONSTANTS.SHAPE_SPARK_ID,
            isHigh ? c.gold : c.weakPurple,
            isHigh ? '★' : '？'
          )
          icon.SetCenterPose(lcx, lcy, isHigh ? 28 : 24, isHigh ? 28 : 24, 0, 1 + pulse * 0.14)
        } else {
          if (l.kind === 'coin') {
            icon.SetSprite(UI_REF_CONSTANTS.LOOT_COIN_ICON_ID, c.coin, '$')
          } else if (l.kind === 'protect_stone') {
            const tier = l.protectTier ?? 10
            const pCol = tier >= 12 ? c.gold : c.red
            icon.SetSprite(UI_REF_CONSTANTS.LOOT_PROTECT_STONE_ICON_ID, pCol, `+${tier}`)
          } else if (l.kind === 'upgrade_scroll') {
            const tier = l.protectTier ?? 10
            icon.SetSprite(UI_REF_CONSTANTS.LOOT_SCROLL_ICON_ID, c.gold, `卷+${tier}`)
          } else if (l.kind === 'enchant_scroll') {
            icon.SetSprite(UI_REF_CONSTANTS.LOOT_SCROLL_ICON_ID, c.cyan, '附魔')
          } else if (l.kind === 'weapon') {
            const wProto = getWeaponProto(l.weaponId)
            icon.SetSprite(wProto?.iconId ?? UI_REF_CONSTANTS.EQUIP_SWORD_ICON_ID, c.gold, '⚔')
          } else {
            icon.SetSprite(UI_REF_CONSTANTS.LOOT_STONE_ICON_ID, c.stone, '◆')
          }
          icon.SetRect(l.x - 3, l.y - 5 + bobY, l.w + 6, l.h + 6)
        }
      }
    }
  }

  for (let bi = 0; bi < POOL.LOOT_BURSTS; bi++) {
    const bRing = s.lootBurstRings[bi]
    const bIcon = s.lootBurstIcons[bi]
    const burst = world.lootRevealBursts[bi]
    const active = burst !== undefined && burst.duration > 0
    if (bRing !== undefined) bRing.SetActive(active)
    if (bIcon !== undefined) bIcon.SetActive(active)
    if (active) {
      const u = clamp(burst.elapsed / burst.duration, 0, 1)
      const inv = 1 - u
      const fadeIdx = Math.min(11, Math.max(0, Math.round((1 - inv * inv) * 11)))
      const haloSize = (burst.highValue ? 54 : 40) + (burst.highValue ? 46 : 30) * u
      if (bRing !== undefined) {
        bRing.SetCenterPose(burst.x, burst.y - 12 * u, haloSize, haloSize, 0)
        const haloTint = burst.highValue
          ? (s.burstGoldHaloRamp[fadeIdx] ?? c.gold)
          : (s.burstCyanHaloRamp[fadeIdx] ?? c.cyan)
        bRing.SetTint(haloTint)
      }
      if (bIcon !== undefined) {
        const iconId =
          burst.kind === 'weapon'
            ? (burst.weaponIconId ?? UI_REF_CONSTANTS.EQUIP_SWORD_ICON_ID)
            : burst.kind === 'upgrade_scroll' || burst.kind === 'enchant_scroll'
              ? UI_REF_CONSTANTS.LOOT_SCROLL_ICON_ID
              : UI_REF_CONSTANTS.LOOT_PROTECT_STONE_ICON_ID
        const iconFallback =
          burst.kind === 'weapon'
            ? '⚔'
            : burst.kind === 'enchant_scroll'
              ? '附魔'
              : burst.kind === 'upgrade_scroll'
                ? `卷+${burst.tier}`
                : `+${burst.tier}`
        const iconTint = burst.highValue
          ? (s.burstGoldIconRamp[fadeIdx] ?? c.gold)
          : (s.burstCyanIconRamp[fadeIdx] ?? c.cyan)
        bIcon.SetSprite(iconId, iconTint, iconFallback)
        bIcon.SetTint(iconTint)
        bIcon.SetCenterPose(burst.x, burst.y - 34 * u, 26 + inv * 8, 26 + inv * 8)
      }
    }
  }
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
      renderPortalsAndNpcs(s, ui, world)
      renderMonstersAndBossFx(s, ui, world)
      renderLootsAndBursts(s, ui, world)
      renderWavesAndDmgTexts(s, ui, world)
      renderDebugHitboxes(s, world)
    }
  }
}
