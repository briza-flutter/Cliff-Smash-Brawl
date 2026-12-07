import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  writeFileSync
} from 'node:fs'
import { dirname, relative, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const PLATFORMS = ['KEYBOARD', 'TOUCHSCREEN', 'CONTROLLER_CONSOLE', 'CONTROLLER_MOBILE']
const CANVAS_ID = 'mobile-16-9'
const ENTRY_LUA_PATH = 'src/client/maple_main.lua'

const GUIDS = {
  MAPLE_ROOT: 1073741850,
  TEXT_REF: 1073741874,
  IMAGE_REF: 1073741879,
  BTN_REF: 1073741880,
  LAYER_BASE: 1073741900,
  BOX_TEMPLATE: 1073742100,
  IMAGE_TEMPLATE: 1073742101,
  BTN_TEMPLATE: 1073742102,
  SCRIPT_BASE: 1073743000
}

// 模拟器按 children[0] 为最顶层绘制/命中；预置为 container 以允许子光标检测区接收事件且不修改游戏源码
const PRESET_LAYERS = [
  {
    id: 'n_hud_modal',
    name: 'HudModal',
    showCursor: true,
    children: [
      { id: 'n_px_smash_hub_root', name: 'PxSmashHubRoot', guid: 1073741950, showCursor: true },
      { id: 'n_px_smash_modal_root', name: 'PxSmashModalRoot', guid: 1073741951, showCursor: true }
    ]
  },
  { id: 'n_hud_bottom_right', name: 'HudBottomRight', showCursor: true },
  { id: 'n_hud_bottom_center', name: 'HudBottomCenter', showCursor: true },
  { id: 'n_hud_bottom_left', name: 'HudBottomLeft', showCursor: true },
  { id: 'n_hud_top_right', name: 'HudTopRight', showCursor: true },
  {
    id: 'n_hud_top_center',
    name: 'HudTopCenter',
    showCursor: true,
    children: [
      { id: 'n_px_smash_hud_root', name: 'PxSmashHudRoot', guid: 1073741952, showCursor: true }
    ]
  },
  { id: 'n_hud_top_left', name: 'HudTopLeft', showCursor: true },
  { id: 'n_world_layer', name: 'WorldLayer', showCursor: false },
  { id: 'n_bg_mid', name: 'BgMidLayer', showCursor: false },
  { id: 'n_bg_far', name: 'BgFarLayer', showCursor: false },
  { id: 'n_bg_cloud', name: 'BgCloudLayer', showCursor: false },
  { id: 'n_bg_sky', name: 'BgSkyLayer', showCursor: false }
]

function makeContainerLayer(id, name, guid, showCursor, children = []) {
  return {
    id,
    kind: 'container',
    name,
    guid,
    giaRelatedGuids: [],
    active: true,
    visible: true,
    canControllerFocus: false,
    syncAllDevices: true,
    isolateNavigation: false,
    disableKeyEventPassthrough: false,
    disableCursorEventPassthrough: false,
    showCursor,
    giaRaw: { genericField501: 0, footerField505: 0 },
    transformByPlatform: fourPlatforms('stretch'),
    scriptMappingIds: [],
    children
  }
}

function makeReferenceNode(id, name, guid, templateGuid) {
  return {
    id,
    kind: 'reference',
    name,
    guid,
    giaRelatedGuids: [],
    active: true,
    visible: true,
    canControllerFocus: false,
    syncAllDevices: true,
    referencedPrefabId: templateGuid,
    giaRaw: {
      genericField501: 0,
      footerField505: 0,
      templateRefSlot: String(templateGuid)
    },
    transformByPlatform: fourPlatforms('center', [80, 80]),
    scriptMappingIds: [],
    children: []
  }
}

function makeTransform(layout, size = [80, 80]) {
  if (layout === 'stretch') {
    return {
      scale: { x: 1, y: 1, z: 1 },
      rotation: { x: 0, y: 0, z: 0 },
      anchorMin: { x: 0, y: 0 },
      anchorMax: { x: 1, y: 1 },
      offset: { x: 0, y: 0 },
      size: { x: 0, y: 0 },
      pivot: { x: 0.5, y: 0.5 }
    }
  }
  return {
    scale: { x: 1, y: 1, z: 1 },
    rotation: { x: 0, y: 0, z: 0 },
    anchorMin: { x: 0.5, y: 0.5 },
    anchorMax: { x: 0.5, y: 0.5 },
    offset: { x: 0, y: 0 },
    size: { x: size[0], y: size[1] },
    pivot: { x: 0.5, y: 0.5 }
  }
}

function fourPlatforms(layout, size) {
  const out = {}
  for (const platform of PLATFORMS) {
    out[platform] = makeTransform(layout, size)
  }
  return out
}

function collectLuaFiles(rootDir, currentDir = rootDir, out = []) {
  const entries = readdirSync(currentDir, { withFileTypes: true }).sort((a, b) =>
    a.name.localeCompare(b.name)
  )
  for (const entry of entries) {
    const abs = resolve(currentDir, entry.name)
    if (entry.isDirectory()) {
      collectLuaFiles(rootDir, abs, out)
    } else if (entry.isFile() && entry.name.endsWith('.lua')) {
      const rel = relative(rootDir, abs).replaceAll('\\', '/')
      out.push({ path: rel, source: readFileSync(abs, 'utf8') })
    }
  }
  return out
}

function parseArgs(argv) {
  let luaDir = 'dist/lua'
  let outFile = 'dist/maple_2d_rpg.save.json'
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--lua-dir' && argv[i + 1]) {
      luaDir = argv[i + 1]
      i += 1
    } else if (arg === '--out' && argv[i + 1]) {
      outFile = argv[i + 1]
      i += 1
    }
  }
  return { luaDir: resolve(luaDir), outFile: resolve(outFile) }
}

export function buildSaveArchive(luaDir) {
  if (!existsSync(luaDir)) {
    throw new Error(`找不到编译产物目录: ${luaDir}，请先运行 GSTS_MAP_ID=0 npm run build`)
  }
  const luaFiles = collectLuaFiles(luaDir)
  const hasEntry = luaFiles.some((file) => file.path === ENTRY_LUA_PATH)
  if (!hasEntry) {
    throw new Error(`缺少客户端入口脚本 ${ENTRY_LUA_PATH}，请先运行 GSTS_MAP_ID=0 npm run build`)
  }

  let mainScriptGuid = 0
  const scripts = luaFiles.map((file, idx) => {
    const guid = GUIDS.SCRIPT_BASE + idx
    const isEntry = file.path === ENTRY_LUA_PATH
    if (isEntry) mainScriptGuid = guid
    return {
      id: String(guid),
      guid,
      path: file.path,
      source: file.source,
      controlId: isEntry ? 'n_maple_root' : '',
      controlAsset: isEntry ? 'server-control-template' : ''
    }
  })

  return {
    format: 'qxqy-simulator-save',
    version: 4,
    meta: { name: 'Maple 2D RPG' },
    activeAssetType: 'server-control-template',
    serverLogic: { version: 1, enabled: false, rules: [] },
    controlGuidChanges: [],
    scriptSync: null,
    assets: {
      server: {
        layoutSchemaVersion: 2,
        version: 1,
        meta: {
          name: 'Maple 2D RPG',
          assetType: 'server-control-template',
          sourceFormat: 'authoring',
          sourceFile: ''
        },
        canvasId: CANVAS_ID,
        keyHintDevice: 'auto',
        selectedId: 'n_maple_root',
        root: {
          id: 'sc_server',
          kind: 'server-container',
          name: '客户端控件容器',
          guid: 0,
          giaRelatedGuids: [],
          active: true,
          visible: true,
          canControllerFocus: false,
          syncAllDevices: true,
          giaRaw: { genericField501: 0, footerField505: 0 },
          transformByPlatform: fourPlatforms('stretch'),
          scriptMappingIds: [],
          children: [
            {
              id: 'n_maple_root',
              kind: 'container',
              name: 'MapleRoot',
              guid: GUIDS.MAPLE_ROOT,
              giaRelatedGuids: [],
              active: true,
              visible: true,
              canControllerFocus: false,
              syncAllDevices: true,
              isolateNavigation: false,
              disableKeyEventPassthrough: false,
              disableCursorEventPassthrough: false,
              showCursor: false,
              giaRaw: { genericField501: 0, footerField505: 0 },
              transformByPlatform: fourPlatforms('stretch'),
              scriptMappingIds: [mainScriptGuid],
              children: [
                ...PRESET_LAYERS.map((layer, idx) =>
                  makeContainerLayer(
                    layer.id,
                    layer.name,
                    GUIDS.LAYER_BASE + idx,
                    layer.showCursor,
                    (layer.children ?? []).map((child) =>
                      makeContainerLayer(child.id, child.name, child.guid, child.showCursor)
                    )
                  )
                ),
                makeReferenceNode('n_text_ref', '文本引用控件', GUIDS.TEXT_REF, GUIDS.BOX_TEMPLATE),
                makeReferenceNode(
                  'n_image_ref',
                  '图片引用控件',
                  GUIDS.IMAGE_REF,
                  GUIDS.IMAGE_TEMPLATE
                ),
                makeReferenceNode('n_btn_ref', '点击引用控件', GUIDS.BTN_REF, GUIDS.BTN_TEMPLATE)
              ]
            }
          ]
        }
      },
      client: {
        layoutSchemaVersion: 2,
        version: 1,
        meta: {
          name: '万能客户端控件模板',
          assetType: 'client-control-template',
          sourceFormat: 'authoring',
          sourceFile: '',
          giaNextAssetIndex: 5,
          giaAssetIndexSchemaVersion: 1
        },
        canvasId: CANVAS_ID,
        keyHintDevice: 'auto',
        selectedId: 'c_box_tpl',
        root: {
          id: 'sc_client',
          kind: 'server-container',
          name: '客户端控件模板',
          guid: 0,
          giaRelatedGuids: [],
          active: true,
          visible: true,
          canControllerFocus: false,
          syncAllDevices: true,
          giaRaw: { genericField501: 0, footerField505: 0 },
          transformByPlatform: fourPlatforms('stretch'),
          scriptMappingIds: [],
          children: [
            {
              id: 'c_box_tpl',
              kind: 'textbox',
              name: 'BoxTemplate',
              guid: GUIDS.BOX_TEMPLATE,
              giaRelatedGuids: [],
              giaInfoIndex: 2,
              giaInfoIndexSource: 'authoring',
              active: true,
              visible: true,
              canControllerFocus: false,
              syncAllDevices: true,
              fontSize: 16,
              adaptiveFontSize: false,
              minimumFontSize: 10,
              fontColor: 0xffffffff,
              bgColor: 0x00000000,
              enableOutline: false,
              outlineColor: 0xdc000000,
              horizontalAlignment: 'Left',
              verticalAlignment: 'Top',
              text: '',
              giaRaw: {
                genericField501: 0,
                footerField505: 0,
                textField501: 16,
                textField503: 12,
                textAlign: 0
              },
              transformByPlatform: fourPlatforms('center', [100, 40]),
              scriptMappingIds: [],
              children: []
            },
            {
              id: 'c_image_tpl',
              kind: 'image',
              name: 'ImageTemplate',
              guid: GUIDS.IMAGE_TEMPLATE,
              giaRelatedGuids: [],
              giaInfoIndex: 3,
              giaInfoIndexSource: 'authoring',
              active: true,
              visible: true,
              canControllerFocus: false,
              syncAllDevices: true,
              imageSource: 'StaticReference',
              imageType: null,
              imageId: 100001,
              imageColor: 0xffffffff,
              enableMask: false,
              enableSoftEdge: false,
              softEdgeMode: 'Percentage',
              softEdgeWidthX: 8,
              softEdgeWidthY: 8,
              horizontalSoftRange: 85,
              verticalSoftRange: 85,
              enableFill: false,
              fillType: 'Horizontal',
              fillHorizontalType: 'Left',
              fillVerticalType: 'Bottom',
              fillRadial90Type: 'BottomLeft',
              fillRadialType: 'Bottom',
              fillAmount: 1,
              reverseMaskArea: false,
              giaRaw: {
                genericField501: 0,
                footerField505: 0,
                imageFillType: 1
              },
              transformByPlatform: fourPlatforms('center', [80, 80]),
              scriptMappingIds: [],
              children: []
            },
            {
              id: 'c_btn_tpl',
              kind: 'cursor',
              name: 'BtnTemplate',
              guid: GUIDS.BTN_TEMPLATE,
              giaRelatedGuids: [],
              giaInfoIndex: 4,
              giaInfoIndexSource: 'authoring',
              active: true,
              visible: true,
              canControllerFocus: false,
              syncAllDevices: true,
              raycastTarget: true,
              giaRaw: {
                genericField501: 0,
                footerField505: 0,
                cursorField501: 1
              },
              transformByPlatform: fourPlatforms('center', [80, 80]),
              scriptMappingIds: [],
              children: []
            }
          ]
        }
      },
      scripts
    }
  }
}

export function writeSaveArchive(luaDir, outFile) {
  const resolvedLuaDir = resolve(luaDir)
  const resolvedOutFile = resolve(outFile)
  const archive = buildSaveArchive(resolvedLuaDir)
  mkdirSync(dirname(resolvedOutFile), { recursive: true })
  const tmpFile = `${resolvedOutFile}.tmp`
  writeFileSync(tmpFile, `${JSON.stringify(archive, null, 2)}\n`, 'utf8')
  renameSync(tmpFile, resolvedOutFile)
  return { outFile: resolvedOutFile, scriptCount: archive.assets.scripts.length }
}

const isMain =
  Boolean(process.argv[1]) && import.meta.url === pathToFileURL(resolve(process.argv[1])).href

if (isMain) {
  const { luaDir, outFile } = parseArgs(process.argv.slice(2))
  const result = writeSaveArchive(luaDir, outFile)
  console.log(`[sim:save] 已生成模拟器存档: ${result.outFile} (${result.scriptCount} 个 Lua 脚本)`)
}
