import { spawn } from 'node:child_process'
import { existsSync, watch } from 'node:fs'
import { relative, resolve } from 'node:path'
import { clearTimeout, setTimeout } from 'node:timers'

import { writeSaveArchive } from './export-simulator-save.mjs'

const ROOT_DIR = process.cwd()
const SRC_DIR = resolve(ROOT_DIR, 'src')
const LUA_DIR = resolve(ROOT_DIR, 'dist/lua')
const GSTS_CLI = resolve(ROOT_DIR, 'node_modules/genshin-ts/dist/src/cli/gsts.js')

function parseArgs(argv) {
  let outFile = 'dist/cliff_brawl_pvp.save.json'
  let simWeb =
    process.env.QXQY_SIM_WEB ||
    resolve(ROOT_DIR, '../miliastra-beyond-simulator/web/dist/server.js')
  let port = '4173'
  let startServer = true
  let openBrowser = false
  let once = false

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--no-server') {
      startServer = false
    } else if (arg === '--open') {
      openBrowser = true
    } else if (arg === '--once') {
      once = true
      startServer = false
    } else if (arg === '--out' && argv[i + 1]) {
      outFile = argv[i + 1]
      i += 1
    } else if (arg === '--sim' && argv[i + 1]) {
      simWeb = argv[i + 1]
      i += 1
    } else if (arg === '--port' && argv[i + 1]) {
      port = argv[i + 1]
      i += 1
    }
  }

  return {
    outFile: resolve(ROOT_DIR, outFile),
    simWeb: resolve(ROOT_DIR, simWeb),
    port,
    startServer,
    openBrowser,
    once
  }
}

function runGstsBuild() {
  return new Promise((resolvePromise, rejectPromise) => {
    const args = existsSync(GSTS_CLI) ? [GSTS_CLI] : []
    const cmd =
      args.length > 0 ? process.execPath : process.platform === 'win32' ? 'npx.cmd' : 'npx'
    const finalArgs = args.length > 0 ? args : ['gsts']
    const child = spawn(cmd, finalArgs, {
      cwd: ROOT_DIR,
      env: { ...process.env, GSTS_MAP_ID: '0' },
      stdio: 'inherit'
    })
    child.on('error', rejectPromise)
    child.on('exit', (code) => {
      if (code === 0) resolvePromise()
      else rejectPromise(new Error(`gsts 编译退出码 ${code}`))
    })
  })
}

async function rebuildAndPack(outFile, reason) {
  const startedAt = Date.now()
  console.log(`[sim:preview] ${reason}，开始编译并打包存档...`)
  await runGstsBuild()
  const { scriptCount } = writeSaveArchive(LUA_DIR, outFile)
  const cost = Date.now() - startedAt
  console.log(
    `[sim:preview] 存档已更新 (${scriptCount} 个脚本，耗时 ${cost}ms): ${relative(ROOT_DIR, outFile)}`
  )
}

function startSimulatorServer(simWeb, outFile, port, openBrowser) {
  if (!existsSync(simWeb)) {
    console.warn(`[sim:preview] 未找到模拟器服务入口: ${simWeb}，仅启动监听构建。`)
    return null
  }
  const relSave = relative(ROOT_DIR, outFile).replaceAll('\\', '/')
  const args = [simWeb, '--workspace', ROOT_DIR, '--file', relSave, '--port', port]
  if (openBrowser) args.push('--open')
  console.log(`[sim:preview] 启动模拟器预览服务: http://127.0.0.1:${port}/`)
  const child = spawn(process.execPath, args, {
    cwd: ROOT_DIR,
    stdio: 'inherit'
  })
  child.on('exit', (code) => {
    if (code !== null && code !== 0) {
      console.error(`[sim:preview] 模拟器服务异常退出 (code=${code})`)
    }
  })
  return child
}

async function main() {
  const opts = parseArgs(process.argv.slice(2))

  await rebuildAndPack(opts.outFile, '初始化')
  if (opts.once) return

  const serverProc = opts.startServer
    ? startSimulatorServer(opts.simWeb, opts.outFile, opts.port, opts.openBrowser)
    : null

  let building = false
  let pendingReason = ''
  let timer = null

  const flush = async () => {
    if (building) return
    building = true
    while (pendingReason) {
      const reason = pendingReason
      pendingReason = ''
      try {
        await rebuildAndPack(opts.outFile, reason)
      } catch (err) {
        console.error(`[sim:preview] 编译失败（保留上一版存档）: ${err?.message || err}`)
      }
    }
    building = false
  }

  const scheduleRebuild = (filename) => {
    const label = filename ? `检测到变更 ${filename}` : '检测到源码变更'
    pendingReason = label
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => {
      timer = null
      void flush()
    }, 180)
  }

  const watcher = watch(SRC_DIR, { recursive: true }, (_eventType, filename) => {
    if (!filename) {
      scheduleRebuild('')
      return
    }
    const normalized = String(filename).replaceAll('\\', '/')
    if (!/\.(ts|tsx|mts|cts|js|mjs)$/i.test(normalized)) return
    scheduleRebuild(normalized)
  })

  console.log('[sim:preview] 正在监听 src/ 源码变化（按 Ctrl+C 退出）...')

  const shutdown = () => {
    if (timer) clearTimeout(timer)
    watcher.close()
    if (serverProc && !serverProc.killed) {
      serverProc.kill('SIGTERM')
    }
    process.exit(0)
  }

  process.on('SIGINT', shutdown)
  process.on('SIGTERM', shutdown)
}

void main().catch((err) => {
  console.error(`[sim:preview] 启动失败: ${err?.message || err}`)
  process.exit(1)
})
