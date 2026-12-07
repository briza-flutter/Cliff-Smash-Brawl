/**
 * 渲染等价回放：证明一次渲染层改动没有改变任何一帧画面。
 *
 * 做法：把「基准提交」与「候选源码」分别在临时目录编译成模拟器存档，用同一套输入脚本和同一个随机种子
 * 无头回放，每帧取出模拟器实际要绘制的全部图元（位置、尺寸、旋转、颜色、文本、图片）求哈希，逐帧比对。
 *
 * 用法：
 *   node scripts/sim-test/render-equiv.mjs --paths <改动的文件...> [--base HEAD] [--quick]
 *
 *   --paths     只把这些路径的工作区改动叠加到基准上作为候选（推荐：把渲染改动与其它未完成的改动隔离开）。
 *               不传则用整个工作区作为候选，此时任何玩法/数值/文案改动都会被如实报告为画面不一致。
 *   --base      基准 git 提交，默认 HEAD（改动提交之后用 --base <改动前的提交>）
 *   --quick     只跑「剧情关 · 手机画布」一个场景
 *   --scenario  只跑指定场景（逗号分隔，见下方 SCENARIOS 的 id）
 *   --keep      保留临时编译目录便于排查
 *
 * 退出码：全部一致为 0；出现画面差异、脚本报错或场景没有走到预期位置为 1。
 */

import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { availableParallelism, tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  buildTempSave,
  createSession,
  FRAME_DT,
  parseArgs,
  removeTempBuild,
  resolveSimRoot,
  TOWN_X
} from './harness.mjs'

const SEED = 0x2f6e2b1

const SCENARIOS = [
  { id: 'story-mobile', title: '剧情关 · 手机 16:9', canvasId: 'mobile-16-9', fightFrames: 900 },
  { id: 'story-ultrawide', title: '剧情关 · PC 21:9', canvasId: 'pc-21-9', fightFrames: 600 },
  {
    id: 'boss-0',
    title: 'Boss 挑战 1 · 手机 16:9',
    canvasId: 'mobile-16-9',
    bossCard: 0,
    fightFrames: 1500
  },
  {
    id: 'boss-1',
    title: 'Boss 挑战 2 · 手机 16:9',
    canvasId: 'mobile-16-9',
    bossCard: 1,
    fightFrames: 1500
  },
  {
    id: 'boss-2',
    title: 'Boss 挑战 3 · PC 16:9',
    canvasId: 'pc-16-9',
    bossCard: 2,
    fightFrames: 1500
  }
]

const round = (value) => (typeof value === 'number' ? Math.round(value * 1000) / 1000 : value)

/** 一帧里模拟器实际绘制的全部图元，按绘制顺序排列 */
function paintItems(studio) {
  return studio.playGet({ paint: true }).paint.map((item) => {
    const m = item.matrix || {}
    return {
      name: item.name,
      kind: item.kind,
      matrix: [round(m.a), round(m.b), round(m.c), round(m.d), round(m.tx), round(m.ty)],
      size: [round(item.sourceWidth), round(item.sourceHeight)],
      text: item.text ?? null,
      fontSize: item.fontSize ?? null,
      fontColor: item.fontColor ?? null,
      bgColor: item.bgColor ?? null,
      outline: [item.enableOutline ?? null, item.outlineColor ?? null],
      align: [item.horizontalAlignment ?? null, item.verticalAlignment ?? null],
      image: [item.imageId ?? null, item.imageColor ?? null, item.imageType ?? null],
      fill: [item.fillType ?? null, round(item.fillAmount ?? null)],
      masks: item.masks ? item.masks.length : 0
    }
  })
}

/** 子进程：回放一个场景，输出每帧哈希 */
async function replay({ simRoot, savePath, scenario, dumpFrame }) {
  const session = await createSession({
    simRoot,
    savePath,
    canvasId: scenario.canvasId,
    seed: SEED
  })
  const digests = []
  let dumped = null
  session.advance = (frames = 1) => {
    for (let i = 0; i < frames; i += 1) {
      session.studio.playStep(FRAME_DT, { observe: false })
      const items = paintItems(session.studio)
      if (digests.length === dumpFrame) dumped = items
      const hash = createHash('sha1').update(JSON.stringify(items)).digest('hex')
      digests.push(`${items.length}:${hash}`)
    }
  }
  const marks = []
  const mark = (label) => marks.push({ frame: digests.length, label })
  // 记录脚本是否真的走到了每个界面：没走到的话「画面一致」并不能说明那个界面没问题
  const reached = {}

  session.start()
  session.advance(30)
  mark('启动进入城镇')
  const townName = session.mapName()

  // 角色面板：开 → 关 → 再开 → 再关（覆盖关闭态提前返回与重新打开）
  session.tap('CraftspersonKey22')
  reached['角色面板打开'] = session.isShown('CharCloseClick')
  session.advance(12)
  session.tap('CraftspersonKey22')
  reached['角色面板关闭'] = !session.isShown('CharCloseClick')
  session.advance(12)
  session.tap('CraftspersonKey22')
  session.advance(12)
  session.tap('CraftspersonKey22')
  session.advance(12)
  mark('角色面板开关两轮')

  session.walkToX(TOWN_X.heroHall)
  session.tap('InteractKey')
  session.advance(20)
  reached['英雄小屋打开'] = session.isShown('HeroCloseClick')
  session.tap('MoveRightKey')
  session.advance(6)
  session.tap('MoveBackwardKey')
  session.advance(6)
  session.click('HeroCloseClick')
  session.advance(12)
  reached['英雄小屋关闭'] = !session.isShown('HeroCloseClick')
  mark('英雄小屋开关')

  session.walkToX(TOWN_X.blacksmith)
  session.tap('InteractKey')
  session.advance(30)
  reached['铁匠铺打开'] = session.isShown('UpgradeCloseClick')
  session.click('UpgradeCloseClick')
  session.advance(14)
  reached['铁匠铺关闭'] = !session.isShown('UpgradeCloseClick')
  mark('铁匠铺开关')

  session.openExpeditionBoard()
  reached['出征布告栏打开'] = session.isShown('ExpCloseClick')
  mark('出征布告栏打开')
  if (scenario.bossCard !== undefined) {
    session.departBoss(scenario.bossCard)
  } else {
    session.departStory()
  }
  const combatMap = session.mapName()
  reached['进入战斗地图'] = combatMap !== '' && combatMap !== townName
  mark(`切图进入 ${combatMap}`)

  for (let i = 0; i < scenario.fightFrames; i += 1) {
    session.applyFightInput(i)
    session.advance(1)
  }
  session.releaseFightInput()
  mark('战斗结束')

  const errors = session.errorLogs().map((log) => log.text)
  session.stop()
  return { digests, marks, reached, combatMap, errors, dumped }
}

function runChild(job) {
  const outFile = join(job.workDir, `${job.tag}.json`)
  const args = [
    fileURLToPath(import.meta.url),
    '--replay-child',
    '--sim-root',
    job.simRoot,
    '--save',
    job.savePath,
    '--scenario',
    job.scenario.id,
    '--out',
    outFile
  ]
  if (job.dumpFrame !== undefined) args.push('--dump-frame', String(job.dumpFrame))
  return new Promise((resolvePromise, rejectPromise) => {
    const child = spawn(process.execPath, args, { stdio: ['ignore', 'ignore', 'pipe'] })
    let stderr = ''
    child.stderr.on('data', (chunk) => {
      stderr += chunk
    })
    child.on('error', rejectPromise)
    child.on('exit', (code) => {
      if (code === 0) resolvePromise(JSON.parse(readFileSync(outFile, 'utf8')))
      else rejectPromise(new Error(`回放子进程失败 (${job.tag}): ${stderr.trim().slice(-800)}`))
    })
  })
}

async function runPool(jobs, limit) {
  const results = new Array(jobs.length)
  let next = 0
  const worker = async () => {
    while (next < jobs.length) {
      const idx = next
      next += 1
      results[idx] = await runChild(jobs[idx])
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, jobs.length) }, worker))
  return results
}

function firstDiffFrame(a, b) {
  const len = Math.min(a.length, b.length)
  for (let i = 0; i < len; i += 1) {
    if (a[i] !== b[i]) return i
  }
  return a.length === b.length ? -1 : len
}

function stageOfFrame(marks, frame) {
  let label = '启动阶段'
  for (const mark of marks) {
    if (mark.frame <= frame) label = `「${mark.label}」之后`
  }
  return label
}

function describeItemDiff(baseItems, candItems) {
  const lines = []
  if (baseItems.length !== candItems.length) {
    const baseNames = new Set(baseItems.map((item) => item.name))
    const candNames = new Set(candItems.map((item) => item.name))
    const missing = [...baseNames].filter((name) => !candNames.has(name))
    const extra = [...candNames].filter((name) => !baseNames.has(name))
    lines.push(`绘制图元数量不同：基准 ${baseItems.length} 个，候选 ${candItems.length} 个`)
    if (missing.length > 0) lines.push(`候选缺少：${missing.slice(0, 12).join(', ')}`)
    if (extra.length > 0) lines.push(`候选多出：${extra.slice(0, 12).join(', ')}`)
    return lines
  }
  let shown = 0
  for (let i = 0; i < baseItems.length && shown < 12; i += 1) {
    const base = baseItems[i]
    const cand = candItems[i]
    if (JSON.stringify(base) === JSON.stringify(cand)) continue
    shown += 1
    if (base.name !== cand.name) {
      lines.push(`第 ${i} 个图元不同：基准是 ${base.name}，候选是 ${cand.name}（绘制顺序变了）`)
      continue
    }
    const fields = Object.keys(base).filter(
      (key) => JSON.stringify(base[key]) !== JSON.stringify(cand[key])
    )
    for (const key of fields) {
      lines.push(
        `${base.name}.${key}: 基准 ${JSON.stringify(base[key])} → 候选 ${JSON.stringify(cand[key])}`
      )
    }
  }
  return lines
}

async function main() {
  const args = parseArgs(process.argv.slice(2), ['paths'])

  if (args['replay-child']) {
    const scenario = SCENARIOS.find((item) => item.id === args.scenario)
    const result = await replay({
      simRoot: args['sim-root'],
      savePath: args.save,
      scenario,
      dumpFrame: args['dump-frame'] === undefined ? -1 : Number(args['dump-frame'])
    })
    writeFileSync(args.out, JSON.stringify(result))
    return
  }

  const simRoot = resolveSimRoot()
  const baseRef = typeof args.base === 'string' ? args.base : 'HEAD'
  const paths = args.paths ?? []
  let scenarios = SCENARIOS
  if (args.quick) scenarios = SCENARIOS.slice(0, 1)
  if (typeof args.scenario === 'string') {
    const wanted = args.scenario.split(',')
    scenarios = SCENARIOS.filter((item) => wanted.includes(item.id))
  }
  if (scenarios.length === 0) throw new Error('没有匹配的场景')

  console.log(`[render-equiv] 基准: ${baseRef}`)
  console.log(
    paths.length > 0
      ? `[render-equiv] 候选: ${baseRef} + 工作区中 ${paths.length} 个路径的改动`
      : '[render-equiv] 候选: 整个工作区（未用 --paths 隔离，任何玩法/文案改动都会算作画面差异）'
  )

  const needBoss = scenarios.some((item) => item.bossCard !== undefined)
  const needStory = scenarios.some((item) => item.bossCard === undefined)
  const candidateSource = paths.length > 0 ? { ref: baseRef, onlyPaths: paths } : {}
  const builds = {}
  const workDir = mkdtempSync(join(tmpdir(), 'maple-simtest-out-'))
  let failed = false
  try {
    const startedAt = Date.now()
    console.log('[render-equiv] 正在临时目录编译基准与候选...')
    if (needStory) {
      builds.base = buildTempSave({ ref: baseRef, label: 'base' })
      builds.cand = buildTempSave({ ...candidateSource, label: 'cand' })
    }
    if (needBoss) {
      builds.baseBoss = buildTempSave({ ref: baseRef, debugUnlock: true, label: 'base-boss' })
      builds.candBoss = buildTempSave({ ...candidateSource, debugUnlock: true, label: 'cand-boss' })
    }
    console.log(
      `[render-equiv] 编译完成 (${Math.round((Date.now() - startedAt) / 1000)}s)，开始回放...`
    )

    const saveFor = (scenario, side) =>
      builds[scenario.bossCard !== undefined ? `${side}Boss` : side].savePath
    const jobs = []
    for (const scenario of scenarios) {
      for (const side of ['base', 'cand']) {
        jobs.push({
          simRoot,
          workDir,
          scenario,
          side,
          savePath: saveFor(scenario, side),
          tag: `${scenario.id}-${side}`
        })
      }
    }
    // 自检：同一份基准回放两次必须逐帧相同，否则回放本身不确定，比对结果没有意义
    jobs.push({
      simRoot,
      workDir,
      scenario: scenarios[0],
      side: 'base-again',
      savePath: saveFor(scenarios[0], 'base'),
      tag: `${scenarios[0].id}-base-again`
    })
    const results = await runPool(jobs, Math.max(1, Math.min(4, availableParallelism() - 1)))
    const resultOf = (scenario, side) =>
      results[jobs.findIndex((job) => job.scenario === scenario && job.side === side)]

    const selfCheck = firstDiffFrame(
      resultOf(scenarios[0], 'base').digests,
      resultOf(scenarios[0], 'base-again').digests
    )
    if (selfCheck !== -1) {
      console.log(
        `[render-equiv] 失败：基准自身两次回放在第 ${selfCheck} 帧就不一致，回放不是确定性的，无法比对`
      )
      failed = true
    }

    let totalFrames = 0
    for (const scenario of scenarios) {
      const base = resultOf(scenario, 'base')
      const cand = resultOf(scenario, 'cand')
      const problems = []
      const notReached = Object.keys(base.reached).filter((key) => !base.reached[key])
      if (notReached.length > 0) {
        problems.push(
          `基准回放没有走到：${notReached.join('、')}（输入脚本与当前地图/界面对不上，需要更新 render-equiv.mjs）`
        )
      }
      if (base.errors.length > 0) problems.push(`基准有脚本报错：${base.errors[0]}`)
      if (cand.errors.length > 0) problems.push(`候选有脚本报错：${cand.errors[0]}`)
      const diffAt = firstDiffFrame(base.digests, cand.digests)
      if (diffAt !== -1) {
        problems.push(
          `画面在第 ${diffAt} 帧开始不一致（${stageOfFrame(base.marks, diffAt)}，共 ${base.digests.length} 帧）`
        )
        const [baseDump, candDump] = await Promise.all(
          ['base', 'cand'].map((side) =>
            runChild({
              simRoot,
              workDir,
              scenario,
              savePath: saveFor(scenario, side),
              tag: `${scenario.id}-${side}-dump`,
              dumpFrame: diffAt
            })
          )
        )
        for (const line of describeItemDiff(baseDump.dumped ?? [], candDump.dumped ?? [])) {
          problems.push(`  ${line}`)
        }
      }
      const peak = Math.max(...base.digests.map((digest) => Number(digest.split(':')[0])))
      if (problems.length === 0) {
        totalFrames += base.digests.length
        console.log(
          `  一致  ${scenario.title}：${base.digests.length} 帧逐帧相同，单帧最多 ${peak} 个图元，战斗地图 ${base.combatMap}`
        )
      } else {
        failed = true
        console.log(`  不一致  ${scenario.title}`)
        for (const line of problems) console.log(`      ${line}`)
      }
    }
    if (!failed) {
      console.log(`[render-equiv] 通过：${scenarios.length} 个场景共 ${totalFrames} 帧画面完全一致`)
    } else {
      console.log('[render-equiv] 未通过')
    }
  } finally {
    if (args.keep) {
      console.log(`[render-equiv] 已保留临时目录：${workDir}`)
      for (const build of Object.values(builds)) console.log(`  ${build.dir}`)
    } else {
      rmSync(workDir, { recursive: true, force: true })
      for (const build of Object.values(builds)) removeTempBuild(build)
    }
  }
  process.exitCode = failed ? 1 : 0
}

main().catch((err) => {
  console.error(`[render-equiv] 运行失败: ${err?.message || err}`)
  process.exit(1)
})
