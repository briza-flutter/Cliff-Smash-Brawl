# Repository Guidelines

This template bootstraps a Genshin-TS project. Maintain it with user workflow and compile outputs in mind.

## Read First
- `README.md`: full usage flow, constraints, and global function cheat sheet.
- `README_ZH.md`: Chinese template guide and terminology reference when working in Chinese.
- `docs/EDITOR_BOUNDARIES.md`: English decision rules for code-vs-editor responsibilities.
- `docs/EDITOR_BOUNDARIES_ZH.md`: Chinese boundary rules and preferred editor terminology.

## Layout
- `src/main.ts`: default entry example
- `gsts.config.ts`: compile config (entries/outDir/inject)
- `dist/`: build outputs (generated)
- `README.md`: user guide
- `CLAUDE.md`: AI rules

## Typical Workflow
1. Update the NodeGraph ID in `src/main.ts`
2. Add `inject` in `gsts.config.ts` when needed
3. Run `npm run dev` for incremental compile

## Hard Rules
- Prefer implementing gameplay logic in code, but do not assume editor-authored resources already exist.
- Separate every substantial feature into `code changes` and `editor setup required`.
- Call out blockers clearly when a requested feature needs editor work first.
- When responding in Chinese, prefer the wording and domain terms from `README_ZH.md` and `docs/EDITOR_BOUNDARIES_ZH.md`.
- Update `entries` when adding new entry files.
- Entry events use `g.server({ id }).on(...)`; same ID entries merge automatically.
- `gstsServer*` must be top-level and only allow a single trailing `return`.
- Avoid Promise/async/recursion/JSON/Object in graph scope.
- Conditions must be `boolean`; use `bool(...)` when needed.
- Use `bigint` for integer ops; avoid modulo/bitwise on `number`.
- `while(true)` is capped; use timers or explicit counters.
- Empty arrays must have inferable element types.
- Logging: use `print(str(...))` or `console.log(x)` (single argument).
- Use type helpers when needed: `int/float/str/bool/vec3/configId/prefabId/entity`.

## Node Graph Variables
- Declare with `g.server({ variables: { ... } })`.
- Read/write via `f.get` / `f.set`, keep types aligned.

## Debugging Outputs
- `.gs.ts`: verify compiled node calls
- `.json`: verify connections and types
- `.gia`: final injectable output

## Common Scripts
- `npm run dev`
- `npm run build`
- `npm run maps`
- `npm run backup`

## Reference Definitions
- Search function/event comments in `node_modules/genshin-ts/dist/src/definitions/`.

## Boss Design & Player Interaction Rules
- **Dodge Clearance in Multi-Point Attacks**: Simultaneous or staggered multi-point hazards (falling icicles, orbs, pillars, etc.) MUST leave at least one player body width (`CONFIG.PLAYER.WIDTH = 44px`, recommend `>= 55px` net edge-to-edge clearance) between adjacent hitboxes. Never clamp individual offsets independently near walls if doing so collapses spacing—clamp the group anchor or enforce a minimum center-to-center gap.
- **Discrete Multi-Hit Windows**: Multi-hit attacks (e.g. breath sweeps, beams) should be split into distinct bursts with a clear telegraph and dodge/recovery gap between hits, rather than ticking multiple hits inside one continuous hitbox.
- **Fair Counterplay & Map Interaction**: High-threat or arena-wide Boss mechanics must give clear telegraphs (`bossTelegraphs`, floating text, SFX) and fair counterplay—prefer pairing active skill interrupts (e.g. Ultimate `onInterrupt` rewarding a weakspot window) with a reliable map gimmick or positional escape so players are never unfairly soft-locked by SP/cooldowns.

## UI Text & Font Compatibility Rules
- **No Color Emoji / Non-BMP Glyphs**: NEVER use Unicode Supplementary Plane characters (`> U+FFFF`, such as `🏆`, `🔒`, `🔓`, `🎁`, `🪙`, `🎯`, `🔥`, `💡`, `🤝`, `📖`, `👤`, `🏹`, `🤖`), Emoji Variation Selector (`U+FE0F`), or BMP Color-Emoji-Presentation icons (`⌛`, `⏳`, `⏱`, `⚓`, `⚡`, `♾`) in UI controls, floating combat text, toasts, dialogs, or nameplates. Browser simulators fall back to OS Color Emoji fonts, but the real Genshin Impact client (`HYWenHei-85W`) does not include those glyphs and renders `?` on real devices (`真机`).
- **Approved Symbol Whitelist**: Use plain CJK/ASCII tags (e.g. `[已锁]`, `[未达成]`) or verified monochrome BMP geometric/star glyphs already supported by the game font: `★`, `☆`, `✦`, `◆`, `◇`, `◈`, `▲`, `▼`, `◀`, `▶`, `●`, `○`, `◎`, `✓`, `✔`, `✕`, `×`, `·`, `←`, `→`, `∞`.

## Client Lua Transpiler Rules
- **No Bare Local Re-Exports (`export { foo }`)**: In `src/client/**` (compiled to Lua via `gsts`), NEVER import a symbol (`import { foo } from './mod'`) and re-export it with a bare `export { foo }` (without `from './mod'`). Both `tsc` and `gsts lua check` will pass without errors, but the Lua transpiler omits `____exports.foo` in the emitted `.lua` table, causing a runtime `attempt to call a nil value (field 'foo')` crash in `OnStart` / `OnUpdate`. Always import directly from the source module where the symbol is defined (or use `export { foo } from './mod'` and verify `____exports` in `dist/lua/`).
- **Rebuild Lua & Simulator Archive Together**: `npm run typecheck` (`gsts lua check`) only validates types without writing `.lua` files. After editing `src/client/**`, run `node scripts/sim-preview.mjs --once` (or `npm run dev` / `npm run sim:preview`) so `dist/lua/` and `dist/maple_2d_rpg.save.json` stay in sync.

## Client Render Performance Rules
Every engine call from `src/client/**` render code (`SetActive`, `SetAnchoredPosition`, `SetSizeDelta`, `SetLocalRotation`, `SetLocalScale`, and field writes such as `text` / `bgColor` / `fontColor` / `imageColor` / `fontSize`) crosses the Lua-to-engine boundary and costs time even when the value is unchanged. Render runs every frame over ~4600 controls, so unconditional writes are the main cause of frame drops (measured: 4000+ calls per frame with 92-95% changing nothing, versus ~600-750 after the fix).
- **Write Only On Change**: Per-frame render code MUST NOT rewrite a value that did not change. For world primitives, go through the cached handles in `src/client/ui/ui_kit.ts` (`createWorldRect`, `createRotatedWorldRect`, `createSpriteIcon`, and `createLayerRect` on the scene host), which skip unchanged writes. For raw text boxes updated per frame, guard the write with a remembered last value (`lastXxx` / signature string) as `hud_view.ts` already does for `lastHudLayoutSig`.
- **Never Bypass A Cached Handle**: A control owned by a handle must only be mutated through that handle. Do not `GetChild` / `findControl` it, tween it with `lua.game.Tween`, or create a second handle with the same name, or the handle cache goes stale and the control stops updating. If a new property must be driven, add a cached setter to the handle.
- **Pools Hide By High-Water Mark**: Never loop a whole pool calling `SetActive(false)` each frame. Use `hidePartPoolFrom(pool, usedIdx, prevUsed)` / `syncRotatedRigPool(pool, boxes, count, prevUsed)` in `entity_renderer.ts` and store the returned count in `s.used.*`. A new pool needs its own `PoolUsage` counter.
- **Closed Panels Do No Work**: A panel or modal view's `render` must apply its hidden state once on the closing frame and then return early on every later closed frame (`closedApplied` / `lastOpen` pattern, see `char_panel_view.ts`, `expedition_view.ts`). No per-frame `SetActive(open)` sweep over the panel's controls. Code placed after such an early return must not be needed while the panel is closed.
- **Do Not Grow Control Count Casually**: All pools are created up front, which already costs about two seconds on the first two frames. Before raising a `POOL` / `POOL_SIZE` constant or adding a large pool, check the real peak usage, and prefer lazy creation for anything rarely shown.
- **Verify Render Changes**: A render-layer change must keep the drawn output identical. Compare before and after on the same inputs (panel open/close/reopen, map switch, a normal fight, a Boss fight, mobile and PC canvases), and confirm an idle frame issues no engine calls for controls whose state did not change.

## Multiplayer Sync & Prediction Rules
Keep local authoritative combat, 0ms optimistic prediction, and remote interpolation aligned from shared rules and metadata:
- **Single Source of Truth for Knockback & Clash**: Authoritative resolution (`resolveIncomingHitOnActor` / `resolveKothHitOnActor`) and 0ms optimistic prediction (`applySmashHit`) MUST share the same pure physics/formula helpers (`fighter_shared.ts`, `pvp_rules.ts`, `smash_rules.ts`).
- **Metadata Over Hardcoded Name Lists**: Classify invulnerable/ult/melee-clash states from `MoveDef` metadata (`isFighterEscapeOrSuperState`, `isMeleeClashMove`), and classify PvP/arena maps via semantic predicates (`isArenaBattleMapId`, `isArenaHurtRuleMap`, `isPvpOrSmashFighting`) instead of single map IDs or hardcoded state strings.
- **4-Point Sync Checklist on Gameplay Additions**:
  1. New hero projectile or field -> spawn via `spawnHeroProjectile` / `spawnHeroField` and register its `kind` in `src/client/world/mp_projectiles.ts`.
  2. New invuln / super-armor / guard-break status -> encode into `pvpFlag` in `encodeLocalPlayerPacket` (`src/client/world/mp_core.ts`).
  3. New attack modifier flag (e.g. `isAirSpike`, `dodgeHeavySwing`) -> forward in `sm_hit` and pass into `resolveIncomingHitOnActor` / `resolveKothHitOnActor`.
  4. New hero, map, or move state -> register in `HERO_WIRE_TABLE` / `MAP_WIRE_TABLE` / `ACTION_WIRE_TABLE` in `src/client/world/mp_core.ts`.
- **Automated Verification**: Run `npm run check:sync` (also wired into `npm run typecheck`) to verify wire tables, hero move coverage, and projectile/field sync registrations.
