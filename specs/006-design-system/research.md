# Research: Design system library

Spike (2026-10-17, scratchpad, outside the repo): pnpm 12.10.1, Node 22.23, Playwright 1.64.1 /
Chromium. A mini design system (`ds`: generated tokens, style registry, `DesignSystemRoot`,
`Button`, `Select`) and an app mounting it, built with the repo's real `tools-build` bin
(`tools/build/bin/build.js web`), loaded twice into a shell from two base paths.

## R1. Versions (npm registry, 2026-10-17)

| Package | Version | Released | Notes |
|---|---|---|---|
| react-aria-components | 1.22.1 | 2026-10-09 | peer `react`/`react-dom` `^16.8 … ^19`; pins `react-aria` 3.53.1, `react-stately` 3.51.0 |
| react-aria | 3.53.1 | (pinned by RAC) | exports `UNSAFE_PortalProvider` (R4); MUST equal RAC's pinned version |
| @terrazzo/parser | 2.9.0 | 2026-10-14 | JS API: `defineConfig`, `parse`, `build` (in-memory output files) |
| @terrazzo/plugin-css | 2.9.0 | 2026-10-14 | CSS variables, `permutations` with custom selectors |
| @terrazzo/cli | 2.9.0 | 2026-10-14 | peer of plugin-css only (not executed); depends on `vite ^8.3.4` → shares the single vite 8.3.4 |
| react / react-dom / @types | 19.3.1 / 19.3.0 | | catalog |

Not used: `@terrazzo/plugin-js` (README: too heavy for client use), Style Dictionary.

Risk: Terrazzo 2.9.0 is 3 days old. If the workspace's minimum release age blocks it, T001 stops
(§0.2) and proposes `minimumReleaseAgeExclude` entries (as done for React 19.3.1).

## R2. Token source: DTCG 2025.10 resolver with a `theme` modifier

- **Decision**: `libs/design-system/tokens/` holds `tokens.resolver.json` (DTCG resolver 2025.10)
  with one set `base` (primitives: color palette, space, radius, font, shadow, duration) and one
  modifier `theme` with contexts `light` (default) and `dark`, each a semantic token file
  (`theme.*` aliases into primitives).
- **Spike**: 9 tokens; aliases emit as `var(--ds-color-blue-600)`; values in modern `rgb()` syntax.
- **Alternatives**: DTCG `$extensions.mode` (Terrazzo 1 style, deprecated `modeSelectors`); tokens
  authored in TS (rejected: user chose Terrazzo).

## R3. Generation: `tools-design-tokens` (new tool project) wrapping the Terrazzo JS API

- **Decision**: new tool `tools/design-tokens` (`tools-design-tokens`), bin `design-tokens`, run from a library root
  (`"design-tokens": "design-tokens"`). Steps: `parse` the resolver → **check every theme** (`resolver.apply` per
  context; fail on errors and on tokens missing from a theme) → `build` with plugin-css
  (`permutations`, R5) in memory → write `src/generated/tokens.ts` exporting the CSS text and a
  typed `vars` map. No `.css` file is ever written (build output is in memory).
- **Spike findings**:
  - Missing token in `dark`: plugin-css succeeds silently; `[data-ds]` matches dark containers too,
    so the light value would leak. Comparing `Object.keys(resolver.apply({theme}))` across contexts
    catches it (light 9, dark 8, `theme.text`). The tool MUST do this check.
  - Broken alias: plugin-css reports only "error trying to apply input {"theme":"dark"}";
    `resolver.apply` reports `Could not resolve alias {color.blue.999}` with a code frame. The tool
    applies each context first to surface the precise message.
- **Why a tool**: Constitution II (projects call tool bins, never the library directly); the tool
  holds only generation code (tooling-only rule); generated files live in the library.
- **Alternatives**: `tz build` CLI with a config file per library (rejected: writes a `.css` file,
  needs a custom plugin anyway, and puts Terrazzo in the library); a custom Terrazzo plugin
  (unnecessary: the JS API returns output in memory).

## R4. Portals: popovers render inside the micro-frontend

- **Decision**: `DesignSystemRoot` renders `<div data-ds=<instance> data-ds-theme=…>` containing the
  app and an empty portal target `<div data-ds-portal>`, and wraps children in
  `UNSAFE_PortalProvider getContainer={() => portalTarget}` (from `react-aria`).
- **Spike**: Select popover rendered inside `#a`, inside the portal target, styled by the root's
  tokens; keyboard selection worked; removed on unmount.
- **Alternatives**: Popover `UNSTABLE_portalContainer` (deprecated in favor of the provider);
  `document.body` default (breaks scoping and cleanup).

## R5. Scoping and themes in CSS

- **Decision**: plugin-css `permutations`:
  - light: `[data-ds], [data-ds][data-ds-theme="light"] { color-scheme: light; … }`
  - dark: `@media (prefers-color-scheme: dark) { [data-ds]:not([data-ds-theme]) { … } }` and
    `[data-ds][data-ds-theme="dark"] { … }`
  - variable names `--ds-<token-id-with-dashes>`.
  At runtime every `[data-ds]` is rewritten to `[data-ds="<instance id>"]` (R6).
- **Spike**: A light / B dark side by side; B without a theme followed the OS preference (dark);
  theme is an attribute, so switching it does not remount.

## R6. Style registry: per module instance, ref-counted per style

- **Decision**: one random instance id per design-system module instance (one per micro-frontend
  bundle). `useStyles(id, css)` in `useInsertionEffect`: first user inserts
  `<style data-ds-style="<instance>:<id>">` with the CSS scoped to `[data-ds="<instance>"]`; cleanup
  decrements; the last user removes it. Tokens CSS is a style used by `DesignSystemRoot`.
- **Spike**: 2 instances × 3 styles = 6 elements, each tagged by instance; unmount A left B's 3;
  unmount all left 0; no errors (React `StrictMode` on).
- **Why per instance**: two micro-frontends may ship different design-system versions; shared
  selectors would let one restyle the other. Per-instance scope makes FR-006 hold regardless.
- **Why ref-count in React effects** (not a manual `removeStyles(container)` like the 005 sample):
  apps only call `root.unmount()`; React runs every cleanup, including in lazy chunks and portals.

## R7. Bundling with tools-build (FR-010)

- **Spike**: the current dependency check rejects React declared only as a peer:
  `'react' is imported by ds/src/Button.tsx but not declared in dependencies of ds/package.json`
  (one message per file; clean output from 005). With React accepted, the app built in 0.6 s:
  one `main.js`, 402 KB (124 KB gzip) including React + React Aria; no CSS or built-in imports
  in React Aria; hooks work (single React).
- **Decision**: `classifyImport` treats a package listed in `peerDependencies` as declared (same
  rules as `dependencies`: web → bundle; node → external + manifest). Unit regression test; the
  design system's e2e sample app proves it end to end.

## R8. Testing

- **tools-design-tokens**: unit tests on fixture token sources (valid, missing theme value, broken alias,
  output module shape), via `tools-test-isolated`.
- **design-system unit** (jsdom): style registry (insert, share, ref-count, remove), scope rewrite,
  CSS includes `forced-colors` and `prefers-reduced-motion` rules.
- **functional** (browser, `tools-test-isolated`): each component renders, works by keyboard, has
  an accessible name, and has 0 axe violations in light and dark; missing labels are type errors
  (`@ts-expect-error` assertions in a type-test file; this asserts an error exists, it does not
  silence one).
- **e2e** (`tools-test-e2e`): a sample micro-frontend in `libs/design-system/fixtures/` built with
  `build web`, mounted twice in a shell: per-container themes, OS default, live theme switch,
  Select popover inside the container, unmount cleanup, remount.
- Storybook: deferred (spec Q3: A).

## R9. Nx wiring

- New named input `tool-design-tokens`; `targetDefaults["design-tokens"]` (`cache: true`, inputs: workspace,
  tool-design-tokens, `{projectRoot}/tokens/**`, packageJson; outputs `{projectRoot}/src/generated`).
- The design system's `typecheck` depends on `design-tokens` (project-level `nx.targets.typecheck.dependsOn:
  ["^typecheck", "design-tokens"]` in its `package.json`), so every target that needs the generated file
  (typecheck → unit/functional/e2e, and apps' `build` via `^typecheck`) runs after generation.
- Generated folder ignored by git (`**/src/generated/`) and by the library's ESLint config.

## R10. Proposed dependency and config changes (approval required at implementation)

| Where | Change |
|---|---|
| `pnpm-workspace.yaml` | overrides: + `yaml: 2.9.1` (R11, added during implementation, approved); catalog: + `react-aria-components: 1.22.1`, `react-aria: 3.53.1`, `'@terrazzo/parser': 2.9.0`, `'@terrazzo/plugin-css': 2.9.0`, `'@terrazzo/cli': 2.9.0` |
| `tools/design-tokens/package.json` (new) | deps: `@terrazzo/parser`, `@terrazzo/plugin-css`, `@terrazzo/cli`; devDeps `tools-lint`, `tools-test-isolated` |
| `libs/design-system/package.json` (new) | peer `react`, `react-dom`; deps `react-aria-components`, `react-aria`; devDeps `react`, `react-dom`, `@types/react`, `@types/react-dom`, `tools-design-tokens`, `tools-lint`, `tools-test-isolated`, `tools-test-e2e`, `tools-build` |
| `nx.json` | named input `tool-design-tokens`; `targetDefaults["design-tokens"]` |
| `.gitignore` | `**/src/generated/` |
| `tools/build/src/plugins/deps.ts` | accept `peerDependencies` (FR-010) |
| `AGENTS.md` §1 | list `tools/design-tokens` |

## R11. Implementation findings (2026-10-17)

- **`yaml` override (workaround)**: `@terrazzo/cli` requires `yaml ^2.9.1`; the workspace had resolved
  `yaml@2.9.0`. Because `yaml` is an optional peer of vite, pnpm then created a second copy of
  vite 8.3.4 (`…_yaml@2.9.0` and `…_yaml@2.9.1`), breaking spec 005 SC-003 (one vite). Fix:
  `overrides: yaml: 2.9.1` in `pnpm-workspace.yaml` (commented there). Patch upgrade, tooling only.
  Remove the override once all consumers resolve the same `yaml` on their own.
- **Real keyboard input in browser tests**: added `tools-test-isolated/browser` (re-exports `page`,
  `userEvent` from `vitest/browser`; approved tool interface change) so consumers never import Vitest.
- **Root paints its surface**: dark tokens on a light page failed color contrast; `DesignSystemRoot`
  now sets `theme.surface` / `theme.text` / font family on its own element.
- **Decorative icons are SVG**: a `▾` glyph in `Select` and `✓`/`–` in `Checkbox` were text content
  (`aria-hidden` hides them from the accessible name, not from text). Replaced by inline SVG.
- **Theme tests read tokens, not colors**: rendered colors animate (`duration.fast`), so tests assert the
  root's `--ds-theme-*` values, which change synchronously; no polls or waits.
- **`theme?: Theme | undefined`**: lets apps pass an optional theme through under
  `exactOptionalPropertyTypes` without special-casing.
- **Bundle splitting (`"sideEffects": false`)**: importing via the single entry put all components in
  `main.js` (434 KB). With it, form-only components leave the entry (282 KB); they land in an automatic
  chunk imported by the `form` group (spec 005's `includeDependenciesRecursively: false` keeps groups to
  their own files), requested only with it. Shell contract: a group may load several files.
- **Intermittent browser-test import failure**: once, 3 functional files failed with "Failed to fetch
  dynamically imported module" before running; not reproduced in 4 runs (incl. `nx reset`). Cause unknown.
  Second instance (T037, first affected run with both e2e suites in parallel): `tools-build` web.spec
  "Catalog card" not visible within 5 s; passed alone and on a full rerun. Both one-offs happened under
  parallel browser suites; cause still unconfirmed (logs in the session scratchpad).
- **Workflow**: AGENTS.md now requires `pnpm nx reset` before verifying new or modified behavior.
- **Workspace checks (T032, 2026-10-18, after `pnpm nx reset`)**: `design-system:design-tokens` ran
  (39 tokens), the second unchanged run was a cache hit (SC-006); `git check-ignore` matches
  `.gitignore:21 **/src/generated/`; the e2e sample built with React declared only as the library's
  peer (FR-010, SC-005); `source-rules.unit.ts` enforces 0 `.css` files and 0 hand-written colors or
  pixel values in library source (SC-004).
- **Checking single installs**: `pnpm install` leaves orphaned folders in `node_modules/.pnpm`, so
  count variants in `pnpm-lock.yaml` (`grep -cE '^  vite@8.3.4\(' pnpm-lock.yaml` → 1), not folders.

## Sources

- npm registry via `pnpm view`; Terrazzo 2.9.0 type definitions and READMEs (parser, plugin-css,
  plugin-js); `dtcg-examples` resolver files; react-aria-components 1.22.1 / react-aria 3.53.1 types.
- Spike logs (this conversation).
