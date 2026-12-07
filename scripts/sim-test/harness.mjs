/**
 * 模拟器无头测试公共部分：定位模拟器源码、在临时目录编译存档、驱动一局试玩。
 *
 * 依赖 miliastra-beyond-simulator 的源码检出（不是 npm 安装的 web 包），
 * 默认位于本仓库同级目录，可用环境变量 QXQY_SIM_ROOT 覆盖。
 * 所有编译都在系统临时目录进行，不会改动本仓库的 dist/、src/ 与 git 暂存区。
 */

import { execFileSync } from 'node:child_process'
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

import { writeSaveArchive } from '../export-simulator-save.mjs'

export const ROOT_DIR = process.cwd()
export const FRAME_DT = 1 / 60
export const DEFAULT_CANVAS = 'mobile-16-9'

const DEBUG_FLAG_OFF = 'ENDLESS_FLOOR30_TEST: false'
const DEBUG_FLAG_ON = 'ENDLESS_FLOOR30_TEST: true'
const GIT_MAX_BUFFER = 1024 * 1024 * 1024

/** 解析形如 `--name value` / `--flag` 的命令行参数；`listKeys` 中的参数允许重复并收集为数组 */
export function parseArgs(argv, listKeys = []) {
  const out = {}
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (!arg.startsWith('--')) continue
    const name = arg.slice(2)
    if (listKeys.includes(name)) {
      const values = []
      while (argv[i + 1] !== undefined && !argv[i + 1].startsWith('--')) {
        values.push(argv[i + 1])
        i += 1
      }
      out[name] = (out[name] ?? []).concat(values)
    } else if (argv[i + 1] !== undefined && !argv[i + 1].startsWith('--')) {
      out[name] = argv[i + 1]
      i += 1
    } else {
      out[name] = true
    }
  }
  return out
}

export function resolveSimRoot() {
  const simRoot = resolve(ROOT_DIR, process.env.QXQY_SIM_ROOT || '../miliastra-beyond-simulator')
  if (!existsSync(join(simRoot, 'studio/index.js'))) {
    throw new Error(
      `找不到模拟器源码: ${simRoot}（需要 miliastra-beyond-simulator 的源码检出，可用 QXQY_SIM_ROOT 指定）`
    )
  }
  return simRoot
}

function git(args, options = {}) {
  return execFileSync('git', args, { cwd: ROOT_DIR, maxBuffer: GIT_MAX_BUFFER, ...options })
}

function listGitFiles(args) {
  return git(['ls-files', '-z', ...args])
    .toString('utf8')
    .split('\0')
    .filter((file) => file !== '')
}

function copyFiles(files, targetDir) {
  for (const file of files) {
    const from = resolve(ROOT_DIR, file)
    if (!existsSync(from)) continue
    const to = join(targetDir, file)
    mkdirSync(dirname(to), { recursive: true })
    cpSync(from, to)
  }
}

/**
 * 在临时目录生成一份源码并编译成模拟器存档。
 * - `ref`：以该 git 提交为底（不传则直接复制当前工作区的全部已跟踪/未忽略文件）
 * - `onlyPaths`：在 `ref` 之上只叠加工作区里这些路径的改动，用来把一次渲染改动与其它未完成的改动隔离开
 * - `debugUnlock`：在临时副本里打开 CONFIG.DEBUG.ENDLESS_FLOOR30_TEST，用来直接进入 Boss 挑战
 */
export function buildTempSave({ ref, onlyPaths = [], debugUnlock = false, label = 'build' } = {}) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), `maple-simtest-${label}-`)))
  if (ref) {
    const tar = git(['archive', '--format=tar', ref])
    execFileSync('tar', ['-x', '-C', dir], { input: tar, maxBuffer: GIT_MAX_BUFFER })
    if (onlyPaths.length > 0) {
      const missing = onlyPaths.filter((path) => !existsSync(resolve(ROOT_DIR, path)))
      if (missing.length > 0) {
        throw new Error(`--paths 中的路径不存在: ${missing.join(', ')}`)
      }
      const patch = git(['diff', '--binary', ref, '--', ...onlyPaths])
      const untracked = listGitFiles(['-o', '--exclude-standard', '--', ...onlyPaths])
      // 候选与基准完全相同时比对必然「一致」，那是没有意义的假通过，必须直接报错
      if (patch.length === 0 && untracked.length === 0) {
        throw new Error(
          `--paths 指定的路径相对 ${ref} 没有任何改动，候选与基准相同，无法比对（改动已提交的话请用 --base 指向改动前的提交）`
        )
      }
      if (patch.length > 0) {
        const patchFile = join(dir, 'only-paths.patch')
        writeFileSync(patchFile, patch)
        execFileSync('git', ['apply', '--whitespace=nowarn', patchFile], { cwd: dir })
        rmSync(patchFile)
      }
      copyFiles(untracked, dir)
    }
  } else {
    copyFiles(listGitFiles(['-c', '-o', '--exclude-standard']), dir)
  }
  symlinkSync(resolve(ROOT_DIR, 'node_modules'), join(dir, 'node_modules'), 'junction')

  if (debugUnlock) {
    const configFile = join(dir, 'src/client/config.ts')
    const source = readFileSync(configFile, 'utf8')
    if (source.includes(DEBUG_FLAG_OFF)) {
      writeFileSync(configFile, source.replace(DEBUG_FLAG_OFF, DEBUG_FLAG_ON))
    } else if (!source.includes(DEBUG_FLAG_ON)) {
      throw new Error('src/client/config.ts 中找不到 ENDLESS_FLOOR30_TEST 开关，无法解锁 Boss 挑战')
    }
  }

  try {
    execFileSync(process.execPath, [join(dir, 'node_modules/genshin-ts/dist/src/cli/gsts.js')], {
      cwd: dir,
      env: { ...process.env, GSTS_MAP_ID: '0' },
      stdio: 'pipe'
    })
  } catch (err) {
    const output = `${err.stdout ?? ''}${err.stderr ?? ''}`.trim().split('\n').slice(-30).join('\n')
    throw new Error(`[${label}] gsts 编译失败（临时目录 ${dir}）:\n${output}`, { cause: err })
  }
  const savePath = join(dir, 'dist/sim-test.save.json')
  writeSaveArchive(join(dir, 'dist/lua'), savePath)
  return { dir, savePath }
}

export function removeTempBuild(build) {
  if (build?.dir) rmSync(build.dir, { recursive: true, force: true })
}

/** 固定种子的随机数，保证两次回放拿到完全相同的随机序列（Lua 的 math.random 最终落到 Math.random） */
function installSeededRandom(seed) {
  let state = seed
  Math.random = () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * 启动一局无头试玩并返回输入/查询工具。
 * `session.advance` 是推进 n 帧的函数，调用方可替换它来在每帧做统计或记录。
 */
export async function createSession({ simRoot, savePath, canvasId = DEFAULT_CANVAS, seed } = {}) {
  if (seed !== undefined) installSeededRandom(seed)
  const { createStudio } = await import(pathToFileURL(join(simRoot, 'studio/index.js')).href)
  const archive = JSON.parse(readFileSync(savePath, 'utf8'))
  const studio = createStudio(archive, { workspacePath: ROOT_DIR })

  const session = {
    studio,
    archive,
    advance(frames = 1) {
      for (let i = 0; i < frames; i += 1) studio.playStep(FRAME_DT, { observe: false })
    },
    start() {
      studio.playStart({ canvasId })
    },
    stop() {
      studio.playStop()
    },
    key(name) {
      studio.playKey(name, { observe: false })
    },
    /** 按下并松开一个按键（name 不带 Keyboard 前缀与 Down/Up 后缀，如 InteractKey） */
    tap(name, holdFrames = 2) {
      session.key(`Keyboard${name}Down`)
      session.advance(holdFrames)
      session.key(`Keyboard${name}Up`)
      session.advance(2)
    },
    click(controlName) {
      studio.playClick(controlName, { observe: false })
    },
    /** 当前全部控件的快照（拍平成数组） */
    controls() {
      const out = []
      const walk = (control) => {
        out.push(control)
        for (const child of control.children) walk(child)
      }
      for (const root of studio.playGet({ inspect: true }).tree) walk(root)
      return out
    },
    findControl(name) {
      return session.controls().find((control) => control.name === name)
    },
    isShown(name) {
      const control = session.findControl(name)
      return Boolean(control && control.activeInHierarchy && control.visible)
    },
    /** 角色中心的世界 X 坐标（由头顶名牌控件反推，名牌宽 240 且以角色为中心） */
    playerX() {
      const label = session.findControl('Player')
      return label ? label.anchoredPositionX + 120 : -1
    },
    mapName() {
      return session.findControl('MapText')?.text ?? ''
    },
    walkToX(targetX) {
      for (let i = 0; i < 1500; i += 1) {
        const x = session.playerX()
        if (Math.abs(x - targetX) < 12) break
        const moveKey = x < targetX ? 'MoveRightKey' : 'MoveLeftKey'
        session.key(`Keyboard${moveKey}Down`)
        session.advance(2)
        session.key(`Keyboard${moveKey}Up`)
      }
      session.advance(10)
    },
    /** 第 i 帧的战斗输入：向右走位、轻击、重击、闪避、大招、跳跃按固定节奏循环 */
    applyFightInput(i) {
      const phase = i % 40
      if (phase === 0) session.key('KeyboardMoveRightKeyDown')
      if (phase === 24) session.key('KeyboardMoveRightKeyUp')
      if (phase % 10 === 3) session.key('KeyboardNormalAttackKeyDown')
      if (phase % 10 === 5) session.key('KeyboardNormalAttackKeyUp')
      if (phase === 30) session.key('KeyboardSprintKeyDown')
      if (phase === 33) session.key('KeyboardSprintKeyUp')
      if (i % 97 === 50) session.key('KeyboardCharacterSkill1KeyDown')
      if (i % 97 === 52) session.key('KeyboardCharacterSkill1KeyUp')
      if (i % 211 === 120) session.key('KeyboardCharacterSkill2KeyDown')
      if (i % 211 === 122) session.key('KeyboardCharacterSkill2KeyUp')
      if (i % 61 === 20) session.key('KeyboardJumpKeyDown')
      if (i % 61 === 22) session.key('KeyboardJumpKeyUp')
    },
    releaseFightInput() {
      session.key('KeyboardMoveRightKeyUp')
    },
    /** 走到出征布告栏并打开面板 */
    openExpeditionBoard() {
      session.walkToX(TOWN_X.expeditionBoard)
      session.tap('InteractKey')
      session.advance(30)
    },
    /** 出征布告栏已打开时：出征默认选中的剧情第一关 */
    departStory() {
      session.tap('InteractKey')
      session.advance(40)
    },
    /** 出征布告栏已打开时：出征第 cardIdx 个 Boss 挑战（需要 debugUnlock 编译出的存档） */
    departBoss(cardIdx) {
      session.click('ExpModeTabClick_1')
      session.advance(10)
      session.click(`ExpCardClick_${cardIdx}`)
      session.advance(10)
      session.click('ExpDepartClick')
      session.advance(40)
      for (let i = 0; i < 3; i += 1) {
        session.tap('InteractKey')
        session.advance(20)
      }
    },
    /** 运行期脚本报错日志（Lua 报错不会让进程退出，必须主动检查） */
    errorLogs() {
      return (studio.playGet({}).logs || []).filter((log) =>
        /error|attempt to|nil value/i.test(log.text)
      )
    }
  }
  return session
}

/** 库汉安全区内各交互点的 X 坐标（见 src/client/maps/data/town.ts） */
export const TOWN_X = {
  heroHall: 170,
  blacksmith: 710,
  expeditionBoard: 1340
}
