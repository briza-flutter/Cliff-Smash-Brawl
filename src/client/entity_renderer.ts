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
import { CONFIG } from './config'
import type { ShapeEmit } from './fx_shapes'
import type { Rgba } from './maps/types'
import type { RectHandle } from './scene_renderer'
import {
  setBoxRect,
  type BoxSpec,
  type RotatedRectHandle,
  type ShapeSpriteHandle,
  type UiKit
} from './ui/ui_kit'
import {
  renderArenaWorldVfx,
  renderHeroProjectilesAndFieldsVfx
} from './world_vfx'
import { type MapleWorld } from './world'
import { getPlayerAttackDebugRect } from './world/combat'
import { isSameInstancePeer } from './world/multiplayer'
import { getPvpDummyBehaviorLabel, PVP_ARENA_MAP_ID } from './world/pvp_rules'
import {
  getSmashKnockTier,
  isArenaBattleMapId,
  KOTH_ARENA_MAP_ID
} from './world/smash/smash_rules'
import type { DebugHitboxRect, PlayerState } from './world/types'
import { clamp, getActiveInteractTarget, measureTextDisplayUnits, truncateDisplayName } from './world/utils'
import { findZoneAtX } from './world/zones'

const POOL = {
  BOSS_FX: 48,
  /** 形状特效池（圆 / 三角 / 四角星 / 圆环 / 柔光） */
  SHAPE_FX: 96,
  PLAYER_PARTS: 340,
  REMOTE_PLAYERS: 3,
  REMOTE_PLAYER_PARTS: 540,
  NPCS: 4,
  PORTALS: 4,
  WAVES: 6,
  DMG_TEXTS: 20,
  DEBUG_EDGES: 16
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
  readonly npcNameCtrls: Array<ClientUITextBoxControl | undefined>
  readonly portalNameCtrls: Array<ClientUITextBoxControl | undefined>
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
  readonly npcLabelCaches: WorldBoxLabelCache[]
  readonly portalLabelCaches: WorldBoxLabelCache[]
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
    npcNameCtrls: [],
    portalNameCtrls: [],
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
    npcLabelCaches: [],
    portalLabelCaches: [],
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
  fillBoxPool(ui, worldLayer, boxPrefabId, s.npcNameCtrls, POOL.NPCS, 'NpcName', {
    w: 220,
    h: 28,
    bg: c.clear,
    fontSize: 13,
    fontColor: c.gold
  })
  fillBoxPool(ui, worldLayer, boxPrefabId, s.portalNameCtrls, POOL.PORTALS, 'PortalName', {
    w: 240,
    h: 28,
    bg: c.clear,
    fontSize: 13,
    fontColor: c.gold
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
    const inPvpTraining = world.currentMap.id === PVP_ARENA_MAP_ID && world.pvp.phase === 'training'
    if (inArenaBattle || inPvpTraining) {
      for (let fi = 0; fi < world.smash.fighters.length; fi++) {
        if (world.smash.fighters[fi].isPlayer) {
          smashPlayer = world.smash.fighters[fi]
          break
        }
      }
    }
    const smashPlayerTeamTag =
      smashPlayer !== undefined && !inPvpTraining && (world.smash.matchType === 'team' || inKothMap)
        ? smashPlayer.team === 'red'
          ? '[红] '
          : '[蓝] '
        : ''
    const playerSuperArmor = getHeroKit(p.heroId).hooks.isHurtSuperArmor?.(p) === true
    const playerStunTag =
      smashPlayer === undefined
        ? ''
        : smashPlayer.comboProtectTimer > 0
          ? ' [受身无敌]'
          : smashPlayer.guardBrokenTimer > 0
            ? ` [破盾眩晕 ${smashPlayer.guardBrokenTimer.toFixed(1)}s]`
            : p.actionState === 'hurt' && p.knockbackTimer > 0 && p.hardStun === true
              ? ` [眩晕 ${p.knockbackTimer.toFixed(1)}s]`
              : playerSuperArmor
                ? ' [霸体·免晕]'
                : smashPlayer.comboHitsTaken > 0
                  ? ` [连击${smashPlayer.comboHitsTaken}/5]`
                  : ''
    const playerText =
      smashPlayer !== undefined
        ? inKothMap || inPvpTraining
          ? `${smashPlayerTeamTag}${heroProto.name}${playerStunTag}`
          : `${smashPlayerTeamTag}${heroProto.name} ${Math.round(smashPlayer.knockPct)}%${playerStunTag}`
        : heroProto.name
    const playerLabelW =
      smashPlayer !== undefined
        ? fitWorldLabelWidth(playerText, 13, 16, 72, 240)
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
    const isPlayerStunned =
      smashPlayer !== undefined &&
      (smashPlayer.guardBrokenTimer > 0 ||
        (p.actionState === 'hurt' && p.knockbackTimer > 0 && p.hardStun === true))
    const colorKey = isDebugInvuln
      ? 'debug'
      : isPlayerStunned
        ? 'red'
        : smashPlayer !== undefined && smashPlayer.comboProtectTimer > 0
          ? 'emerald'
          : playerSuperArmor && smashPlayer !== undefined
            ? 'gold'
            : kothColorKey !== undefined
              ? kothColorKey
              : smashTier !== undefined
                ? `smash:${smashTier}`
                : 'cyan'
    if (colorKey !== cache.colorKey) {
      cache.colorKey = colorKey
      if (isDebugInvuln || (playerSuperArmor && smashPlayer !== undefined)) {
        playerCtrl.fontColor = c.gold
      } else if (isPlayerStunned) {
        playerCtrl.fontColor = c.red
      } else if (smashPlayer !== undefined && smashPlayer.comboProtectTimer > 0) {
        playerCtrl.fontColor = c.emerald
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
  const inPvpTraining = world.currentMap.id === PVP_ARENA_MAP_ID && world.pvp.phase === 'training'
  const inKothStyle = inKothArena || inPvpTraining

  // 悬崖击飞大乱斗 / 矿脉抢点 / 决斗竞技场（与占点统一）：复用 REMOTE_PLAYERS 槽位渲染 AI / 木桩英雄实体
  if (inSmashArena || inPvpTraining) {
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
        let labelText: string
        let cKey: string
        if (inPvpTraining) {
          const behLabel = getPvpDummyBehaviorLabel(world.pvp.dummy.behavior)
          const aiSuperArmor =
            getHeroKit(aiActor.heroId).hooks.isHurtSuperArmor?.(aiActor) === true
          const aiHurtStun =
            aiActor.actionState === 'hurt' && aiActor.knockbackTimer > 0 && aiActor.hardStun === true
          const comboTag = f.comboHitsTaken > 0 ? `·连${f.comboHitsTaken}/5` : ''
          const stTag =
            f.comboProtectTimer > 0
              ? ' [受身无敌]'
              : f.guardBrokenTimer > 0
                ? ` [破盾眩晕 ${f.guardBrokenTimer.toFixed(1)}s]`
                : aiHurtStun
                  ? ` [眩晕 ${aiActor.knockbackTimer.toFixed(1)}s${comboTag}]`
                  : aiSuperArmor
                    ? ' [霸体·免晕]'
                    : f.comboHitsTaken > 0
                      ? ` [连击${f.comboHitsTaken}/5]`
                      : ''
          labelText = `[${behLabel}] ${heroProto.name}${stTag}`
          cKey =
            f.comboProtectTimer > 0
              ? 'cyan'
              : f.guardBrokenTimer > 0 || aiHurtStun
                ? 'red'
                : aiSuperArmor || world.pvp.dummy.behavior === 'ai_master'
                  ? 'gold'
                  : 'emerald'
        } else {
          const aiTeamTag =
            world.smash.matchType === 'team' || inKothArena
              ? f.team === 'red'
                ? '[红] '
                : '[蓝] '
              : ''
          const aiHurtStun =
            aiActor.actionState === 'hurt' && aiActor.knockbackTimer > 0 && aiActor.hardStun === true
          const aiStunTag =
            f.comboProtectTimer > 0
              ? ' [受身无敌]'
              : f.guardBrokenTimer > 0
                ? ` [破盾眩晕 ${f.guardBrokenTimer.toFixed(1)}s]`
                : aiHurtStun
                  ? ` [眩晕 ${aiActor.knockbackTimer.toFixed(1)}s]`
                  : ''
          labelText = inKothArena
            ? `${aiTeamTag}${aiTag}${aiStunTag}`
            : `${aiTeamTag}${aiTag} ${pctVal}%${aiStunTag}`
          cKey =
            f.respawnInvulnTimer > 0 || f.comboProtectTimer > 0
              ? 'cyan'
              : f.guardBrokenTimer > 0 || aiHurtStun
                ? 'red'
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
        }
        const cVal =
          cKey === 'cyan'
            ? c.cyan
            : cKey === 'red'
              ? c.red
              : cKey === 'orange'
                ? c.critOrange
                : cKey === 'gold'
                  ? c.gold
                  : cKey === 'emerald'
                    ? c.emerald
                    : c.white
        syncWorldBoxLabel(
          nameCtrl,
          s.remoteLabelCaches,
          remoteSlot,
          true,
          acx - (inPvpTraining ? 108 : 80),
          aiActor.y - 44,
          inPvpTraining ? 216 : 160,
          inPvpTraining ? 30 : 26,
          labelText,
          cKey,
          cVal
        )
      }
      const barW = 54
      const barH = 5
      const aiHpRatio = aiActor.maxHp > 0 ? clamp(aiActor.hp / aiActor.maxHp, 0, 1) : 0
      const primaryRatio = inKothStyle ? aiHpRatio : clamp(pctVal / 200, 0, 1)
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
          inKothStyle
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
      if (!inKothStyle) {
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

  renderArenaWorldVfx(world, emitShape, emitFxBox)
  renderHeroProjectilesAndFieldsVfx(world, emitShape)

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

function renderWorldNpcs(s: EntityRendererState, ui: UiKit, world: MapleWorld): void {
  const c = ui.colors
  const npcs = world.currentMap.npcs
  const activeTarget = getActiveInteractTarget(world)
  for (let i = 0; i < POOL.NPCS; i++) {
    const ctrl = s.npcNameCtrls[i]
    if (i < npcs.length) {
      const npc = npcs[i]
      if (npc.soloOnly === true && world.smash.onlineMode) {
        syncWorldBoxLabel(ctrl, s.npcLabelCaches, i, false, 0, 0, 0, 0, '', 'clear', c.white)
        continue
      }
      const isNear =
        activeTarget !== undefined &&
        ((activeTarget.kind === 'npc_hero' && npc.action === 'open_hero_select') ||
          (activeTarget.kind === 'npc_smash' && npc.action === 'open_smash_lobby'))
      const labelText = npc.name
      const boxW = fitWorldLabelWidth(labelText, 13, 18, 120, 240)
      const ncx = npc.x + npc.w * 0.5
      syncWorldBoxLabel(
        ctrl,
        s.npcLabelCaches,
        i,
        true,
        ncx - boxW * 0.5,
        npc.groundY - npc.h - 32,
        boxW,
        28,
        labelText,
        isNear ? 'gold' : 'cyan',
        isNear ? c.gold : c.cyan
      )
    } else {
      syncWorldBoxLabel(ctrl, s.npcLabelCaches, i, false, 0, 0, 0, 0, '', 'clear', c.white)
    }
  }
}

function renderWorldPortals(s: EntityRendererState, ui: UiKit, world: MapleWorld): void {
  const c = ui.colors
  const portals = world.currentMap.portals
  const activeTarget = getActiveInteractTarget(world)
  for (let i = 0; i < POOL.PORTALS; i++) {
    const ctrl = s.portalNameCtrls[i]
    if (i < portals.length) {
      const pt = portals[i]
      const isNear =
        activeTarget !== undefined &&
        activeTarget.kind === 'portal' &&
        activeTarget.portal !== undefined &&
        activeTarget.portal.id === pt.id
      const labelText = pt.label
      const boxW = fitWorldLabelWidth(labelText, 13, 18, 120, 260)
      syncWorldBoxLabel(
        ctrl,
        s.portalLabelCaches,
        i,
        true,
        pt.x - boxW * 0.5,
        pt.groundY - 134,
        boxW,
        28,
        labelText,
        isNear ? 'gold' : 'cyan',
        isNear ? c.gold : c.cyan
      )
    } else {
      syncWorldBoxLabel(ctrl, s.portalLabelCaches, i, false, 0, 0, 0, 0, '', 'clear', c.white)
    }
  }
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
      renderWorldNpcs(s, ui, world)
      renderWorldPortals(s, ui, world)
      renderLocalPlayer(s, ui, world, blinkVisible)
      renderRemotePlayers(s, ui, world)
      renderSmashAndHeroFx(s, ui, world)
      renderWavesAndDmgTexts(s, ui, world)
      renderDebugHitboxes(s, world)
    }
  }
}
