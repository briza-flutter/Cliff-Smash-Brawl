/**
 * 悬崖大乱斗 4 人对局性能基准测试（无头模拟器）
 *
 * 用法：
 *   node scripts/sim-test/perf-4p.mjs [--frames 360] [--canvas mobile-16-9]
 */

import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { performance } from 'node:perf_hooks'

import {
  createSession,
  DEFAULT_CANVAS,
  FRAME_DT,
  parseArgs,
  resolveSimRoot,
  ROOT_DIR
} from './harness.mjs'

async function main() {
  const args = parseArgs(process.argv.slice(2))
  const frames = Number(args.frames ?? 360)
  const canvasId = String(args.canvas ?? DEFAULT_CANVAS)
  const seed = Number(args.seed ?? 0x2f6e2b1)
  const savePath = resolve(ROOT_DIR, 'dist/cliff_brawl_pvp.save.json')

  if (!existsSync(savePath)) {
    throw new Error(`找不到存档 ${savePath}，请先运行 node scripts/sim-preview.mjs --once`)
  }

  const simRoot = resolveSimRoot()
  const session = await createSession({ simRoot, savePath, canvasId, seed })
  session.start()

  const bootStart = performance.now()
  session.advance(6)
  const bootMs = performance.now() - bootStart

  const clickByText = (text) => {
    const all = session.controls()
    const hit = all.find(
      (c) => c.activeInHierarchy && typeof c.text === 'string' && c.text.includes(text)
    )
    if (!hit) return false
    // PxButton 的文本控件以 _T 结尾，可点击控件以 _Click 结尾
    const targetName = hit.name.endsWith('_T') ? `${hit.name.slice(0, -2)}_Click` : hit.name
    const target = all.find((c) => c.name === targetName) ?? hit
    session.click(target.name)
    return true
  }

  const picked4p = clickByText('4人随机匹配')
  session.advance(5)
  const rolled = clickByText('随机抽图开战')
  session.advance(6)
  const enteredPick = clickByText('立即进入选角')
  session.advance(6)
  const lockedHero = clickByText('锁定出战')
  session.advance(6)
  console.log(
    `[perf-4p] 选4人=${picked4p} 抽图=${rolled} 进选角=${enteredPick} 锁定=${lockedHero} 当前地图=${session.findControl('PxMapText')?.text ?? ''}`
  )

  // 跳过 3s 倒计时进入正式混战
  session.advance(200)
  console.log(`[perf-4p] 倒计时后地图=${session.findControl('PxMapText')?.text ?? ''}`)

  const frameTimes = []
  for (let i = 0; i < frames; i += 1) {
    session.applyFightInput(i)
    const t0 = performance.now()
    session.studio.playStep(FRAME_DT, { observe: false })
    frameTimes.push(performance.now() - t0)
  }
  session.releaseFightInput()

  const sorted = [...frameTimes].sort((a, b) => a - b)
  const sum = sorted.reduce((acc, v) => acc + v, 0)
  const avg = sum / sorted.length
  const p50 = sorted[Math.floor(sorted.length * 0.5)]
  const p95 = sorted[Math.floor(sorted.length * 0.95)]
  const max = sorted[sorted.length - 1]
  const errs = session.errorLogs()

  session.stop()

  console.log(`[perf-4p] 首6帧启动耗时: ${bootMs.toFixed(1)} ms`)
  console.log(
    `[perf-4p] 4人乱斗 ${frames} 帧耗时 (ms/帧): avg=${avg.toFixed(2)} p50=${p50.toFixed(2)} p95=${p95.toFixed(2)} max=${max.toFixed(2)}`
  )
  console.log(`[perf-4p] 脚本错误数: ${errs.length}`)
  if (errs.length > 0) {
    for (const e of errs.slice(0, 5)) console.error('  ERR:', e.text)
    process.exitCode = 1
  }
}

main().catch((err) => {
  console.error('[perf-4p] 运行失败:', err)
  process.exitCode = 1
})
