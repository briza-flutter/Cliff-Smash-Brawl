# CLAUDE.md

This file guides AI to write/modify code and docs in this template. Focus on a compileable, injectable, and verifiable user workflow.

## Read First
- `README.md`: complete usage flow, constraints, and global function cheat sheet.
- `README_ZH.md`: Chinese template guide and terminology reference when working in Chinese.
- `docs/EDITOR_BOUNDARIES.md`: English decision rules for code-vs-editor responsibilities.
- `docs/EDITOR_BOUNDARIES_ZH.md`: Chinese decision rules and preferred editor terminology.

## Compilation Flow (Debugging)
1. TS -> `.gs.ts` (node function call form)
2. `.gs.ts` -> IR `.json` (nodes and connections)
3. IR -> `.gia` (injectable output)

If something is wrong, compare `.gs.ts` and `.json` first.

## Scope and Principles
- Focus on user-facing steps; explain why when needed.
- Provide alternatives for edge semantics (e.g., explicit conversions).
- Do not edit `dist/` outputs by hand.
- Prefer code for runtime logic, but explicitly list editor-authored prerequisites whenever a feature depends on them.
- Do not infer editor capabilities from API names alone when local editor references are available.

## Scope Rules (Critical)
- Top-level scope: OK to use npm/local files for precompute; do not call `g.server` or `gsts` runtime APIs here.
- Node graph scope (`g.server().on(...)` / `gstsServer*`): only a supported TS subset.
  - Common APIs have type hints (events, entities, Math/Vector3, etc).
  - If string concat/native objects fail, move to top-level precompute.

## gstsServer Constraints
- Only top-level `gstsServer*` functions are recognized.
- Params must be identifiers (no destructuring/default/rest).
- Only a single trailing `return <expr>` is allowed.
- Calls only inside `g.server().on(...)` or another `gstsServer*`.

## Syntax and Type Guidance
- Conditions must be `boolean`; use `bool(...)` if needed.
- `number` is float, `bigint` is int; use `bigint` for integer ops.
- Lists/dicts must be homogeneous; mixed types will fail.
- Empty arrays may not infer a type; add a typed placeholder.
- `dict(...)` is read-only; use graph variables for mutable dicts (`f.get` / `f.set`).
- `Object.*` / `JSON.*` are usually unsupported in graph scope; precompute or use `raw(...)` (compiler ignores, JS semantics).
- No Promise/async/await or recursion (errors or ESLint warnings).
- `while(true)` is capped; use timers or explicit counters.

## Timers
- Use `setTimeout` / `setInterval` (milliseconds).
- Compiler builds timer pools; override with `// @gsts:timerPool=4`.
- `setInterval` <= 100ms triggers a performance warning.
- Timer callbacks support by-value captures; dict captures are not supported.

## Global Function Preferences
- Logging: prefer `print(str(...))` or `console.log(x)` (single argument only).
- Type helpers: `int/float/str/bool/vec3/configId/prefabId/guid/faction/entity`.
- Collections: `list('int', [...])`, `dict(...)` (read-only).
- Unity-style APIs: `Math` / `Mathf` / `Vector3` / `Random` / `GameObject`.
- Global entities: `player(1)` / `stage` / `level` / `self`.

## Variables and Language Hints
- `g.server({ variables: { ... } })` declares graph variables with typed `f.get` / `f.set`.
- `g.server({ lang: 'zh' })` enables Chinese event names and function aliases.

## Hard Rules
- For any non-trivial feature, state:
  - what can be implemented in code now
  - what still requires manual editor setup
- Components are editor-authored unless verified otherwise.
- Normal timers can be created in node graphs; global timers must be defined in the editor first.
- Prefab creation uses existing authored prefab resources; it does not replace asset authoring.
- Shop, currency, backpack, UI layout/control groups, signal definitions, text bubbles, minimap markers, and ability units usually require editor setup first.
- When responding in Chinese, prefer the terminology used in `README_ZH.md` and `docs/EDITOR_BOUNDARIES_ZH.md`.

## Common Commands
- `npm run dev`: incremental compile (auto inject if configured)
- `npm run build`: full compile
- `npm run maps`: list maps

## Look Up Function/Event Notes
- Search `node_modules/genshin-ts/dist/src/definitions/` with keywords.
- Chinese and English alias keywords are supported.
- If local editor reference docs are available in the workspace, use them as the preferred source for editor-side behavior.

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
