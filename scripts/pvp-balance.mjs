#!/usr/bin/env node
/**
 * PVP 离线职业平衡回归脚本（零手动同步：直接加载 src/client 真实数值与招式表）
 *
 * 用法：
 *   node scripts/pvp-balance.mjs
 *
 * 输出内容：
 * 1. 均衡模式（Lv.20 / 武器+13 / 防具+13）三职业最终面板（含 PVP 生命系数）
 * 2. 各职业核心招式单发期望伤害、DPS、硬直与削盾值
 * 3. 各职业招牌连段总伤占对手最大生命比例（检验 35% 连段保护线）
 * 4. 3×3 对位期望击杀时间（TTK）矩阵与偏差评估
 */
import fs from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'

import ts from 'typescript'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '..')
const require = createRequire(import.meta.url)

const moduleCache = new Map()

function resolveTsFile(fromFile, spec) {
  const baseDir = path.dirname(fromFile)
  const raw = path.resolve(baseDir, spec)
  const candidates = [raw, `${raw}.ts`, `${raw}.tsx`, path.join(raw, 'index.ts')]
  for (const c of candidates) {
    if (fs.existsSync(c) && fs.statSync(c).isFile()) return c
  }
  throw new Error(`Cannot resolve "${spec}" from "${fromFile}"`)
}

function loadTsModule(absPath) {
  if (moduleCache.has(absPath)) return moduleCache.get(absPath).exports
  const source = fs.readFileSync(absPath, 'utf8')
  const { outputText } = ts.transpileModule(source, {
    fileName: absPath,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
      isolatedModules: true
    }
  })
  const mod = { exports: {} }
  moduleCache.set(absPath, mod)
  const localRequire = (spec) => {
    if (spec.startsWith('.')) {
      return loadTsModule(resolveTsFile(absPath, spec))
    }
    return require(spec)
  }
  const fn = vm.runInThisContext(
    `(function(exports, require, module, __filename, __dirname) {\n${outputText}\n})`,
    { filename: absPath }
  )
  fn(mod.exports, localRequire, mod, absPath, path.dirname(absPath))
  return mod.exports
}

const configMod = loadTsModule(path.join(ROOT, 'src/client/config.ts'))
const charsMod = loadTsModule(path.join(ROOT, 'src/client/characters/index.ts'))
const progMod = loadTsModule(path.join(ROOT, 'src/client/world/progression.ts'))
const rulesMod = loadTsModule(path.join(ROOT, 'src/client/world/pvp_rules.ts'))
const utilsMod = loadTsModule(path.join(ROOT, 'src/client/world/utils.ts'))

const { CONFIG } = configMod
const { PLAYABLE_HERO_IDS, getHeroKit, getHeroProto } = charsMod
const { computeHeroStats } = progMod
const {
  PVP_TEMPLATE,
  PVP_GLOBAL,
  getPvpHeroTuning,
  getPvpMoveTuning,
  computePvpHitstun,
  computePvpGuardDrain
} = rulesMod
const { computeEffectiveAtk, computeEffectiveCritRate } = utilsMod

function getBalancedStats(heroId) {
  const base = computeHeroStats(
    heroId,
    PVP_TEMPLATE.LEVEL,
    PVP_TEMPLATE.WEAPON_LV,
    PVP_TEMPLATE.ARMOR_LV
  )
  const tuning = getPvpHeroTuning(heroId)
  return {
    heroId,
    name: getHeroProto(heroId).name,
    maxHp: Math.max(1, Math.round(base.maxHp * tuning.hpMult)),
    atk: base.atk,
    def: base.def,
    crit: base.crit,
    critResist: base.critResist,
    critMult: base.critMult,
    atkCapBonus: base.atkCapBonus,
    atkSpeed: base.atkSpeed,
    tuning
  }
}

function expectedHitDamage(attacker, defender, mult, moveKey) {
  const atkTuning = attacker.tuning
  const defTuning = defender.tuning
  const moveTuning = getPvpMoveTuning(attacker.heroId, moveKey)
  const effAtk = computeEffectiveAtk(attacker.atk, defender.def, attacker.atkCapBonus)
  const effCrit = computeEffectiveCritRate(
    attacker.crit,
    defender.critResist,
    CONFIG.COMBAT.PVP_MAX_EFFECTIVE_CRIT,
    CONFIG.COMBAT.PVP_MIN_EFFECTIVE_CRIT
  )
  const critExpect = 1 + effCrit * (attacker.critMult - 1)
  return (
    effAtk *
    mult *
    (moveTuning.dmgMult ?? 1) *
    atkTuning.dmgDealtMult *
    defTuning.dmgTakenMult *
    CONFIG.COMBAT.PVP_DMG_SCALE *
    critExpect
  )
}

function moveMetrics(attacker, defender, moveKey) {
  const kit = getHeroKit(attacker.heroId)
  const move = kit.moves[moveKey]
  if (!move || !move.hits || move.hits.length === 0) return null
  let totalMult = 0
  let totalDmg = 0
  let totalStun = 0
  let totalGuardDrain = 0
  const sourceKind =
    moveKey === 'ult' || move.category === 'ult'
      ? 'ult'
      : moveKey === 'fury' || move.category === 'fury'
        ? 'fury'
        : move.category === 'heavy'
          ? 'heavy'
          : 'light'
  for (let hi = 0; hi < move.hits.length; hi++) {
    const h = move.hits[hi]
    totalMult += h.mult
    totalDmg += expectedHitDamage(attacker, defender, h.mult, moveKey)
    totalStun += computePvpHitstun(attacker.heroId, moveKey, h.hitstun)
    const rawDrain = computePvpGuardDrain(h.mult, sourceKind, moveKey)
    totalGuardDrain += hi === 0 ? rawDrain : rawDrain * rulesMod.PVP_MATCH.MULTI_HIT_GUARD_DECAY
  }
  const dur = Math.max(0.05, move.duration / Math.max(0.5, attacker.atkSpeed))
  return {
    key: moveKey,
    label: move.label || moveKey,
    hits: move.hits.length,
    totalMult,
    totalDmg,
    dur,
    dps: totalDmg / dur,
    totalStun,
    totalGuardDrain
  }
}

/**
 * 各职业实战主力循环（含真实位移/吟唱/收招节奏与命中率折算）
 * - 兰：近战高机动多段（l1 -> l2 -> l2r + 暴击衔接 fury；近战贴身窗口略低于远程）
 * - 菲：近战反击重击（l1 -> l2 -> l2r / l3r + 盾击/防反）
 * - 伊菲：中远距离消耗 + 吟唱爆发（l1 -> l2 -> l3 + 咏唱 cast1/cast2，远程易摸奖但飞行/吟唱有躲避空间）
 */
const HERO_ROTATIONS = {
  sacred_lann: {
    // 一套完整标准连段：L1 -> L2 -> L2R（千针四连）+ 1次狂怒追击
    burstCombo: ['l1', 'l2', 'l2r', 'fury'],
    // 实战中性对抗有效输出循环（含接近/拉扯/受身重置间隙，单位：秒）
    cycleMoves: ['l1', 'l2', 'l2r', 'fury', 'l1', 'l2', 'l3', 'l3r'],
    neutralGapSec: 2.2,
    rangeContactFactor: 0.86
  },
  fiona: {
    burstCombo: ['l1', 'l2', 'l3', 'l3r'],
    cycleMoves: ['l1', 'l2', 'l3', 'l3r', 'shield_bash', 'l1', 'l2', 'l2r'],
    neutralGapSec: 2.1,
    rangeContactFactor: 0.88
  },
  evie: {
    burstCombo: ['l1', 'l2', 'cast1', 'cast2'],
    cycleMoves: ['l1', 'l2', 'l3', 'cast1', 'l1', 'l2', 'cast2'],
    neutralGapSec: 1.9,
    rangeContactFactor: 0.92
  }
}

const statsMap = {}
for (const hid of PLAYABLE_HERO_IDS) {
  statsMap[hid] = getBalancedStats(hid)
}

console.log('========================================================================')
console.log(
  `PVP 均衡模式面板 (Lv.${PVP_TEMPLATE.LEVEL} / 武器+${PVP_TEMPLATE.WEAPON_LV} / 防具+${PVP_TEMPLATE.ARMOR_LV})`
)
console.log('========================================================================')
for (const hid of PLAYABLE_HERO_IDS) {
  const s = statsMap[hid]
  console.log(
    `${s.name.padEnd(6)} (${hid.padEnd(11)}) | HP:${String(s.maxHp).padStart(4)} | ATK:${String(s.atk).padStart(3)} | DEF:${String(s.def).padStart(2)} | CRIT:${Math.round(s.crit * 100)}% (抗${Math.round(s.critResist * 100)}%) | x${s.critMult.toFixed(2)} | 系数[攻${s.tuning.dmgDealtMult} / 承${s.tuning.dmgTakenMult} / 血${s.tuning.hpMult}]`
  )
}

console.log('\n========================================================================')
console.log('各职业核心招式对标准目标（兰模板）期望伤害 / DPS / 削盾')
console.log('========================================================================')
const refDef = statsMap.sacred_lann
const INSPECT_MOVES = {
  sacred_lann: ['l1', 'l2', 'l3', 'l1r', 'l2r', 'l3r', 'fury', 'ult', 'suppress'],
  fiona: ['l1', 'l2', 'l3', 'l1r', 'l2r', 'l3r', 'shield_bash', 'counter_l', 'ult', 'suppress'],
  evie: ['l1', 'l2', 'l3', 'cast1', 'cast2', 'cast3', 'ult', 'suppress']
}
for (const hid of PLAYABLE_HERO_IDS) {
  const s = statsMap[hid]
  console.log(`\n[${s.name}]`)
  for (const mk of INSPECT_MOVES[hid]) {
    const m = moveMetrics(s, refDef, mk)
    if (!m) continue
    console.log(
      `  ${mk.padEnd(12)} ${m.label.padEnd(10)} | ${m.hits}段 | 总倍:${m.totalMult.toFixed(2).padStart(5)} | 期望伤:${m.totalDmg.toFixed(1).padStart(5)} | DPS:${m.dps.toFixed(1).padStart(5)} | 削盾:${m.totalGuardDrain.toFixed(0).padStart(3)}`
    )
  }
}

console.log('\n========================================================================')
console.log(
  `3×3 实战期望击杀时间 TTK 矩阵（秒，越接近越均衡） & 单套爆发占血比（连段保护线 ${Math.round(PVP_GLOBAL.COMBO_DMG_CAP_RATIO * 100)}%）`
)
console.log('========================================================================')
const header =
  '攻 \\ 守      | ' + PLAYABLE_HERO_IDS.map((h) => statsMap[h].name.padEnd(20)).join(' | ')
console.log(header)
console.log('-'.repeat(header.length))

const ttkTable = {}
for (const atkId of PLAYABLE_HERO_IDS) {
  const atk = statsMap[atkId]
  const rot = HERO_ROTATIONS[atkId]
  ttkTable[atkId] = {}
  const cols = []
  for (const defId of PLAYABLE_HERO_IDS) {
    const def = statsMap[defId]
    // 计算招牌爆发连段占对手最大生命比例
    let burstDmg = 0
    for (const mk of rot.burstCombo) {
      const m = moveMetrics(atk, def, mk)
      if (m) burstDmg += m.totalDmg
    }
    const burstPct = (burstDmg / def.maxHp) * 100

    // 计算实战循环有效 DPS 与击杀时间（考虑连段保护触发强制受身拉扯）
    let cycleDmg = 0
    let cycleDur = rot.neutralGapSec
    for (const mk of rot.cycleMoves) {
      const m = moveMetrics(atk, def, mk)
      if (m) {
        cycleDmg += m.totalDmg
        cycleDur += m.dur
      }
    }
    const effDps = (cycleDmg / cycleDur) * rot.rangeContactFactor
    const ttk = def.maxHp / Math.max(1, effDps)
    ttkTable[atkId][defId] = ttk
    cols.push(`${ttk.toFixed(1)}s (爆发${burstPct.toFixed(0)}%)`.padEnd(20))
  }
  console.log(`${atk.name.padEnd(12)} | ${cols.join(' | ')}`)
}

console.log('\n--- 对位胜势差（TTK_B->A / TTK_A->B，1.00 = 完全持平，建议落在 0.90 ~ 1.12） ---')
const pairs = [
  ['sacred_lann', 'fiona'],
  ['sacred_lann', 'evie'],
  ['fiona', 'evie']
]
let maxSkew = 0
for (const [a, b] of pairs) {
  const aKillsB = ttkTable[a][b]
  const bKillsA = ttkTable[b][a]
  const ratio = bKillsA / aKillsB
  const skew = Math.abs(ratio - 1)
  if (skew > maxSkew) maxSkew = skew
  const verdict =
    skew <= 0.1 ? '✓ 均衡' : ratio > 1 ? `⚠ ${statsMap[a].name}偏强` : `⚠ ${statsMap[b].name}偏强`
  console.log(
    `  ${statsMap[a].name} vs ${statsMap[b].name}: ${aKillsB.toFixed(1)}s vs ${bKillsA.toFixed(1)}s | 比值 ${ratio.toFixed(2)} | ${verdict}`
  )
}
console.log(`\n最大对位偏差: ${(maxSkew * 100).toFixed(1)}%`)
