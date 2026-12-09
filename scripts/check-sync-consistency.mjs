#!/usr/bin/env node
import fs from 'node:fs'
import path from 'node:path'
import ts from 'typescript'

const ROOT = process.cwd()

function parseFile(relPath) {
  const absPath = path.join(ROOT, relPath)
  const text = fs.readFileSync(absPath, 'utf8')
  return ts.createSourceFile(absPath, text, ts.ScriptTarget.Latest, true)
}

function getPropName(nameNode) {
  if (ts.isIdentifier(nameNode) || ts.isStringLiteral(nameNode) || ts.isNumericLiteral(nameNode)) {
    return nameNode.text
  }
  return ''
}

function extractStringArrayConst(sf, varName) {
  const items = []
  function visit(node) {
    if (
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      node.name.text === varName &&
      node.initializer &&
      ts.isArrayLiteralExpression(node.initializer)
    ) {
      for (const el of node.initializer.elements) {
        if (ts.isStringLiteral(el) || ts.isNoSubstitutionTemplateLiteral(el)) {
          items.push(el.text)
        }
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(sf)
  return items
}

function extractStringLiterals(node) {
  const out = []
  function visit(n) {
    if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) {
      out.push(n.text)
    }
    ts.forEachChild(n, visit)
  }
  visit(node)
  return out
}

function extractMapId(sf) {
  let mapId = ''
  function visit(node) {
    if (
      ts.isVariableDeclaration(node) &&
      node.type &&
      ts.isTypeReferenceNode(node.type) &&
      ts.isIdentifier(node.type.typeName) &&
      node.type.typeName.text === 'MapData' &&
      node.initializer &&
      ts.isObjectLiteralExpression(node.initializer)
    ) {
      for (const prop of node.initializer.properties) {
        if (
          ts.isPropertyAssignment(prop) &&
          getPropName(prop.name) === 'id' &&
          ts.isStringLiteral(prop.initializer)
        ) {
          mapId = prop.initializer.text
        }
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(sf)
  return mapId
}

function extractHeroMovesAndSpawns(sf) {
  const moveKeys = []
  const projKinds = []
  const fieldKinds = []
  function visit(node) {
    if (
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      node.name.text.endsWith('_MOVES') &&
      node.initializer &&
      ts.isObjectLiteralExpression(node.initializer)
    ) {
      for (const prop of node.initializer.properties) {
        if (ts.isPropertyAssignment(prop)) {
          const key = getPropName(prop.name)
          if (key) moveKeys.push(key)
        }
      }
    }
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      (node.expression.name.text === 'spawnHeroProjectile' ||
        node.expression.name.text === 'spawnHeroField') &&
      node.arguments.length > 0 &&
      ts.isObjectLiteralExpression(node.arguments[0])
    ) {
      const callName = node.expression.name.text
      for (const prop of node.arguments[0].properties) {
        if (
          ts.isPropertyAssignment(prop) &&
          getPropName(prop.name) === 'kind' &&
          ts.isStringLiteral(prop.initializer)
        ) {
          if (callName === 'spawnHeroProjectile') projKinds.push(prop.initializer.text)
          else fieldKinds.push(prop.initializer.text)
        }
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(sf)
  return { moveKeys, projKinds, fieldKinds }
}

function extractSyncedKinds(sf) {
  const projKinds = new Set()
  const fieldKinds = new Set()
  function visit(node) {
    if (ts.isFunctionDeclaration(node) && node.name) {
      if (node.name.text === 'toSyncedHeroProjKind') {
        for (const s of extractStringLiterals(node)) projKinds.add(s)
      } else if (node.name.text === 'handleMpProjectileItem') {
        for (const s of extractStringLiterals(node)) fieldKinds.add(s)
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(sf)
  return { projKinds, fieldKinds }
}

function findDuplicates(list) {
  const seen = new Set()
  const dups = []
  for (const item of list) {
    if (seen.has(item)) dups.push(item)
    seen.add(item)
  }
  return dups
}

const errors = []

const mpCoreSf = parseFile('src/client/world/mp_core.ts')
const heroWire = extractStringArrayConst(mpCoreSf, 'HERO_WIRE_TABLE')
const mapWire = extractStringArrayConst(mpCoreSf, 'MAP_WIRE_TABLE')
const actionWire = extractStringArrayConst(mpCoreSf, 'ACTION_WIRE_TABLE')

for (const [name, table] of [
  ['HERO_WIRE_TABLE', heroWire],
  ['MAP_WIRE_TABLE', mapWire],
  ['ACTION_WIRE_TABLE', actionWire]
]) {
  const dups = findDuplicates(table)
  if (dups.length > 0) {
    errors.push(`${name} contains duplicate entries: ${dups.join(', ')}`)
  }
}

const profilesSf = parseFile('src/client/characters/combat_profiles.ts')
const playableHeroes = extractStringArrayConst(profilesSf, 'PLAYABLE_HERO_IDS')
const heroWireSet = new Set(heroWire)
for (const hid of playableHeroes) {
  if (!heroWireSet.has(hid)) {
    errors.push(`Hero "${hid}" in PLAYABLE_HERO_IDS is missing from HERO_WIRE_TABLE (mp_core.ts)`)
  }
}

const mapFiles = fs
  .readdirSync(path.join(ROOT, 'src/client/maps/data'))
  .filter((f) => f.endsWith('.ts'))
const mapWireSet = new Set(mapWire)
const mapIds = []
for (const file of mapFiles) {
  const sf = parseFile(path.join('src/client/maps/data', file))
  const mid = extractMapId(sf)
  if (!mid) {
    errors.push(`Could not extract MapData.id from src/client/maps/data/${file}`)
    continue
  }
  mapIds.push(mid)
  if (!mapWireSet.has(mid)) {
    errors.push(`Map "${mid}" (${file}) is missing from MAP_WIRE_TABLE (mp_core.ts)`)
  }
}

const heroFiles = fs
  .readdirSync(path.join(ROOT, 'src/client/characters/heroes'))
  .filter((f) => f.endsWith('.ts'))
const actionWireSet = new Set(actionWire)
const allMoveKeys = new Set()
const allProjKinds = new Set()
const allFieldKinds = new Set()

for (const file of heroFiles) {
  const sf = parseFile(path.join('src/client/characters/heroes', file))
  const { moveKeys, projKinds, fieldKinds } = extractHeroMovesAndSpawns(sf)
  for (const mk of moveKeys) {
    allMoveKeys.add(mk)
    if (!actionWireSet.has(mk)) {
      errors.push(`Move "${mk}" (${file}) is missing from ACTION_WIRE_TABLE (mp_core.ts)`)
    }
  }
  for (const pk of projKinds) allProjKinds.add(pk)
  for (const fk of fieldKinds) allFieldKinds.add(fk)
}

const mpProjSf = parseFile('src/client/world/mp_projectiles.ts')
const { projKinds: syncedProjKinds, fieldKinds: syncedFieldKinds } = extractSyncedKinds(mpProjSf)

for (const pk of allProjKinds) {
  if (!syncedProjKinds.has(pk)) {
    errors.push(
      `Hero projectile kind "${pk}" is missing from toSyncedHeroProjKind (mp_projectiles.ts)`
    )
  }
}
for (const fk of allFieldKinds) {
  if (!syncedFieldKinds.has(fk)) {
    errors.push(
      `Hero field kind "${fk}" is missing from handleMpProjectileItem (mp_projectiles.ts)`
    )
  }
}

if (errors.length > 0) {
  console.error('[fail] Sync consistency check failed:')
  for (const err of errors) {
    console.error(`  - ${err}`)
  }
  process.exit(1)
}

console.log(
  `[ok] Sync consistency check passed (${playableHeroes.length} heroes, ${mapIds.length} maps, ${allMoveKeys.size} moves, ${allProjKinds.size} projectiles, ${allFieldKinds.size} fields)`
)
