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

const TARTAGLIA_PROJECTILE_MOVES = {
  b1: { mult: 0.82, hitstun: 0.16, category: 'attack' },
  b2: { mult: 0.88, hitstun: 0.16, category: 'attack' },
  b3: { mult: 1.1, hitstun: 0.24, category: 'attack' },
  burst_bow: { mult: 1.95, hitstun: 0.36, category: 'ult' }
}

function moveMetrics(attacker, defender, moveKey) {
  const kit = getHeroKit(attacker.heroId)
  const move = kit.moves[moveKey]
  if (!move) return null
  const projOverride = attacker.heroId === 'tartaglia' ? TARTAGLIA_PROJECTILE_MOVES[moveKey] : undefined
  const hits =
    move.hits && move.hits.length > 0
      ? move.hits
      : projOverride
        ? [{ mult: projOverride.mult, hitstun: projOverride.hitstun }]
        : null
  if (!hits || hits.length === 0) return null
  let totalMult = 0
  let totalDmg = 0
  let totalStun = 0
  let totalGuardDrain = 0
  const category = projOverride ? projOverride.category : move.category
  const sourceKind =
    moveKey === 'ult' || category === 'ult'
      ? 'ult'
      : category === 'skill'
        ? 'skill'
        : 'attack'
  for (let hi = 0; hi < hits.length; hi++) {
    const h = hits[hi]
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
    hits: hits.length,
    totalMult,
    totalDmg,
    dur,
    dps: totalDmg / dur,
    totalStun,
    totalGuardDrain
  }
}

/**
 * 各职业实战主力循环（含真实位移/蓄力/收招节奏与命中率折算）
 * - 达达利亚：水弓远程消耗 + 切双刃贴身连斩爆发
 * - 诺艾尔：重剑横扫 + E护心铠反击压制
 * - 迪卢克：重剑三连 + 逆焰之刃三段突进挑飞压制
 * - 琴：快剑三连挑飞衔接风压炮吹飞
 */
const HERO_ROTATIONS = {
  tartaglia: {
    burstCombo: ['m1', 'm2', 'm3', 'stance_switch'],
    cycleMoves: ['m1', 'm2', 'm3', 'stance_switch', 'b1', 'b2', 'b3'],
    neutralGapSec: 1.8,
    rangeContactFactor: 0.88
  },
  noelle: {
    burstCombo: ['a1', 'a2', 'a3', 'skill'],
    cycleMoves: ['a1', 'a2', 'a3', 'skill', 'a1', 'a2', 'a3'],
    neutralGapSec: 2.0,
    rangeContactFactor: 0.82
  },
  diluc: {
    burstCombo: ['e1', 'e2', 'e3'],
    cycleMoves: ['a1', 'a2', 'a3', 'e1', 'e2', 'e3'],
    neutralGapSec: 1.8,
    rangeContactFactor: 0.84
  },
  jean: {
    burstCombo: ['a1', 'a2', 'a3', 'skill_blast'],
    cycleMoves: ['a1', 'a2', 'a3', 'skill_blast', 'a1', 'a2', 'a3'],
    neutralGapSec: 1.8,
    rangeContactFactor: 0.88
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
console.log('各职业核心招式对标准目标（迪卢克模板）期望伤害 / DPS / 削盾')
console.log('========================================================================')
const refDef = statsMap.diluc
const INSPECT_MOVES = {
  tartaglia: ['b1', 'b2', 'b3', 'm1', 'm2', 'm3', 'stance_switch', 'burst_bow', 'burst_melee'],
  noelle: ['a1', 'a2', 'a3', 'skill', 'ult'],
  diluc: ['a1', 'a2', 'a3', 'e1', 'e2', 'e3', 'ult'],
  jean: ['a1', 'a2', 'a3', 'skill_blast', 'ult']
}
for (const hid of PLAYABLE_HERO_IDS) {
  const s = statsMap[hid]
  console.log(`\n[${s.name}]`)
  for (const mk of INSPECT_MOVES[hid]) {
    const m = moveMetrics(s, refDef, mk)
    if (!m) continue
    console.log(
      `  ${mk.padEnd(14)} ${m.label.padEnd(12)} | ${m.hits}段 | 总倍:${m.totalMult.toFixed(2).padStart(5)} | 期望伤:${m.totalDmg.toFixed(1).padStart(5)} | DPS:${m.dps.toFixed(1).padStart(5)} | 削盾:${m.totalGuardDrain.toFixed(0).padStart(3)}`
    )
  }
}

console.log('\n========================================================================')
console.log(
  `4×4 实战期望击杀时间 TTK 矩阵（秒，越接近越均衡） & 单套爆发占血比（连段保护线 ${Math.round(PVP_GLOBAL.COMBO_DMG_CAP_RATIO * 100)}%）`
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
  ['tartaglia', 'noelle'],
  ['tartaglia', 'diluc'],
  ['tartaglia', 'jean'],
  ['noelle', 'diluc'],
  ['noelle', 'jean'],
  ['diluc', 'jean']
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
