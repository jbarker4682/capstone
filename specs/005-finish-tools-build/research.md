# Research: Finish tools-build

Spike (2026-10-17, scratchpad, outside the repo): pnpm 12.10.1, isolated linker, Node 22.23.
Workspace: `tools-build` (spike bin), `shared-lib` (TS source + `zod`), apps `web`, `service`,
`platform` declaring only `tools-build` as tooling, plus a non-workspace sample under the tool
importing a `link:` sample library. Browser checks with Playwright 1.64.1 / Chromium 1248.

## R1. Versions (npm registry, 2026-10-17)

| Package | Version | Released | Notes |
|---|---|---|---|
| vite | 8.3.4 | 2026-10-08 | already in the workspace (pinned in `tools-test-isolated`); bundles with Rolldown `~1.2.12` |
| rolldown | 1.2.13 (lock) / 1.2.14 | | transitive via vite only; not declared |
| @modelcontextprotocol/sdk | 1.32.1 | 2026-10-05 | peer `zod ^3.25 \|\| ^4.0` |
| zod | 4.6.5 (lock) | | already used by `ollama-lib`; latest 4.6.7 |
| react / react-dom | 19.3.1 | | catalog |
| tsdown | 0.23.1 | | not needed (R3) |
| @vitejs/plugin-react | 6.1.2 | | not needed for builds (R2) |

## R2. One engine: Vite 8 (Rolldown + Oxc), no plugins

- **Decision**: `tools-build` depends on `vite` only and drives it through the JS API
  (`build({ configFile: false, … })`) for both app types. No `@vitejs/plugin-react`: Vite 8's Oxc
  transform strips TypeScript and compiles JSX (automatic runtime) on its own.
- **Spike**: `.tsx` sample with a deliberate type error (`const x: number = 'strip-only'`) built and
  ran → transform is strip-only (FR-015). Consumers declared no Vite/Rolldown package.
- **Rationale**: one bundler and transform engine shared with Vitest; fewest dependencies;
  `tsconfig.base.json` already enforces `isolatedModules`, `verbatimModuleSyntax`,
  `erasableSyntaxOnly`.
- **Alternatives considered**: Rspack + SWC (second toolchain; its strength, Module Federation, is
  out of scope); esbuild (CSS-file oriented for web, third engine); Vite for web + tsdown for Node
  (two tools; Vite's SSR build covered every Node check).

## R3. Web build: entry + named lazy chunks, JavaScript only

- **Decision**: Vite library mode, `formats: ['es']`, entry file `main.js`, chunks
  `chunks/[name]-[hash].js`; `publicDir: false`; `define process.env.NODE_ENV = "production"`
  (library mode does not replace it); `rolldownOptions.output.minify: true` (library-mode ES output
  is not minified by `build.minify` alone); named groups via Rolldown
  `output.codeSplitting = { includeDependenciesRecursively: false, groups: [{ name, test }] }`,
  which requires `preserveEntrySignatures: 'allow-extension'`.
- **Spike**: output = `main.js` (303 KB min, React included) + `chunks/catalog-<hash>.js`
  (305 B). The chunk was **not requested until the lazy component was first rendered**; it imports
  shared code back from `../main.js` and was served from `/mfe/web/…` and `/mfe/web2/…` without
  rebuilding (paths relative to the entry). Without `includeDependenciesRecursively: false`, the
  shared style helper was pulled into the group and the entry imported it statically (group
  loaded eagerly) — so that setting is required.
- **Contract consequences** (→ `contracts/micro-frontend.md`): the entry exports `mount`/`unmount`
  plus short internal exports used by chunks (from `allow-extension`); shells MUST load the entry
  by a plain URL with no query string (a query string would create a second module instance when
  chunks import `../main.js`); a chunk that fails to load rejects with the browser's
  `Failed to fetch dynamically imported module: <url>` error, which names the chunk.

## R4. Guards (FR-007, FR-010, edge cases)

All implemented as small `enforce: 'pre'` plugins in the tool; all verified in the spike:

| Guard | Message (spike, verbatim) |
|---|---|
| `.css`/`.scss`/`.less`/… import | `apps/web/src/x.css: CSS files are not supported. Define styles in code from design tokens.` |
| asset over inline limit (default 8 KiB) | `apps/web/src/big.png is 20000 bytes, over the 8192-byte inline limit. Host it externally (shell or CDN) and reference it by URL.` |
| non-JS file in output (belt and braces) | `non-JavaScript output <file>` |
| unresolved relative import | Rolldown: `[UNRESOLVED_IMPORT] Could not resolve './missing.ts' in src/main.tsx` |
| undeclared package | `'zod' is imported by apps/web/src/main.tsx but not declared in dependencies of apps/web/package.json` |
| Node built-in in a web build | `Node built-in 'node:fs' imported by apps/web/src/main.tsx in a web build` |

- Small assets (500 B PNG) were inlined as base64 (library mode always inlines; the size guard
  supplies the limit).
- The dependency check applies to importers outside `node_modules` (workspace and sample source);
  third-party packages' internal imports (e.g. `react-dom` → `react` peer) are not checked.
- **Gap found**: a failed build left the previous output in place (Vite empties `outDir` only when
  writing). **Decision**: the tool deletes `dist/{projectRoot}` before building (FR-004, FR-010).

## R5. Node build: workspace source bundled, packages external, manifest

- **Decision**: Vite SSR build (`build.ssr = entry`, `ssr.noExternal: true`, `target: 'node22'`,
  sourcemaps as separate `.map` files, not minified). The tool's dependency plugin marks a bare
  import external when the owning `package.json` declares it with a non-`workspace:` range,
  records `name → installed version`, bundles `workspace:` dependencies from source, and leaves
  `node:` built-ins external. After the build it writes `dist/{projectRoot}/package.json`
  (`name`, `version`, `private`, `type: module`, `main: main.js`, exact `dependencies`).
- **Spike**: service output `main.js` (1.5 KB) + `main.js.map` + manifest with
  `@modelcontextprotocol/sdk 1.32.1`, `zod 4.6.5` — `zod` came from both the app and the library
  (transitive library dependencies are captured). Copied to a folder outside the workspace,
  `pnpm install --prod --offline --ignore-workspace`, `node main.js`: REST returned
  `{"message":"Hello, Ada"}`; an MCP SDK client listed `[ 'greet' ]` and called it →
  `Hello, Grace`. Platform: `stubbed: Hello, platform`, exit 0; with the stub failing:
  `stub model unavailable`, exit 1. Undeclared `react` in the service failed naming it.
- **Running in place fails** (`ERR_MODULE_NOT_FOUND: zod`) — expected: external packages are
  installed at deploy time. Tests therefore deploy-simulate as above.
- **Version conflict**: if two owners resolve different installed versions of the same external
  package, the tool MUST fail naming both (one manifest entry per package). Not hit in the spike.
- **Alternatives considered**: fully self-contained bundle (no install step; but bundles CJS
  servers like `express` inside the MCP SDK, larger output, breaks native modules) — kept as a
  possible later option.

## R6. Selecting the app type and configuration

- **Decision**: the app type is the bin's argument — package script `"build": "build web"` or
  `"build": "build node"`; missing/unknown type fails with `usage: build <web|node>`. Optional
  `build.config.ts` exports a named `config` via `defineBuildConfig({ entry?, chunks?,
  assetInlineLimit? })` (type-checked, imported by the tool at build time only). Defaults: entry
  `src/main.tsx` (web) / `src/main.ts` (node); no groups; 8 KiB inline limit.
- **Rationale**: the type is always visible in `package.json`, so "type cannot be determined" is a
  usage error, and projects without settings need no config file.
- **Tooling-only rule** (Constitution 1.5.0): `defineBuildConfig` runs inside `build.config.ts` at
  build time; nothing from `tools-build` reaches build output.

## R7. Samples inside the tool (FR-012, FR-013)

- **Decision**: `tools/build/fixtures/{sample-lib,web,service,platform,shell}`; each sample has a
  `package.json` (read by the dependency guard and manifest step, never installed). The sample
  library is linked into the tool with a `link:./fixtures/sample-lib` dev dependency so samples
  import it by package name exactly like a workspace library; sample runtime packages (`react`,
  `react-dom`, `zod`, `@modelcontextprotocol/sdk`) are tool dev dependencies, resolved by walking
  up from the fixture.
- **Spike**: the non-workspace web sample built to `dist/tools/build/fixtures/web/` with the linked
  library bundled from source.
- **Nx**: fixture `package.json` files are outside the `tools/*` workspace glob, so they are not
  projects — to be confirmed with `pnpm nx show projects` during implementation.

## R8. Tests of the tool

- **Decision**:
  - `unit` (tools-test-isolated): argument/config resolution, dependency classification,
    manifest generation, guard messages (pure functions, no bundling).
  - `e2e` (tools-test-e2e, Playwright): the script builds all samples, then
    `playwright test`: browser tests through a test shell (mount, lazy chunk, unmount, two
    instances); API tests for the deploy-simulated service (REST + MCP client) and platform (spawned
    process exit codes). Failure-message checks run the bin against temporary broken copies of the
    samples.
  - `typecheck-e2e`: fixtures and specs (DOM + JSX types for the web sample).
- **Rationale**: the guarantees are about real build output in a real browser and a real Node
  process; tools-test-e2e already starts/stops servers and reports to `dist/reports`.
- **Shell server**: a tiny fixture server (`fixtures/shell/serve.ts`) serves the shell at
  `/capstone` and the built sample at `/mfe/web/…` (serve-static serves a single folder).

## R9. Style lifecycle (sample helper; design system later)

- **Spike**: the sample helper adds `<style data-mfe>` elements on first render (`useStyles(id, css)`),
  tracked in a module-level map; `unmount` removes them. Results: 2 styles after mount, 3 after
  the lazy chunk, **0 after unmount with an empty container**, 3 again after remount + lazy load;
  token `var(--ds-color-primary)` resolved to `rgb(11, 95, 255)`. Two instances (`/mfe/web/` and
  `/mfe/web2/`): unmounting A left B's styles and colour intact.
- **Notes for spec 006**: styles must be added on render, not at module evaluation (modules run
  once; remounts would otherwise lose styles); two mounts of the same instance share the map, so
  removal should be reference-counted per container; tokens at `:root` from different
  micro-frontends can override each other — scope token variables to the container.

## R10. Nx inputs and outputs

- **Decision**:
  - `targetDefaults.build.outputs` → `["{workspaceRoot}/dist/{projectRoot}"]` (FR-003).
  - `tool-build` named input → `tools/build/{package.json,bin/**,src/**}` (excludes fixtures and
    tests so app build hashes don't change when the tool's samples do).
  - `build` keeps `cache: true`, `dependsOn: ["typecheck"]` (FR-011, FR-015).

## R11. Proposed dependency changes (approval required at implementation)

| Where | Change |
|---|---|
| `pnpm-workspace.yaml` catalog | + `vite: 8.3.4`, + `zod: 4.6.5`, + `'@modelcontextprotocol/sdk': 1.32.1` |
| `tools/test/isolated/package.json` | `vite: 8.3.4` → `catalog:` (same version) |
| `tools/build/package.json` | deps: `vite`; devDeps: `react`, `react-dom`, `zod`, `@modelcontextprotocol/sdk`, `sample-lib: link:./fixtures/sample-lib`, `tools-test-e2e`; + `@types/react`, `@types/react-dom` (added during implementation, approved) |

No version changes to existing packages; lockfile gains the MCP SDK and its dependencies.

## R12. Implementation findings (2026-10-17)

- **Error output**: Rolldown throws one aggregate error ("Build failed with N errors", plugin labels,
  stacks) with an `errors` list. The CLI prints each inner message without colour codes
  (`src/errors.ts`), so guard failures print exactly the contract message; bundler errors keep their
  code frame. Vite's own error logging is silenced via a custom logger.
- **Config before delete** (approved hardening): usage and config errors are detected before the
  output folder is deleted and leave the last good output; bundling failures still leave none.
- **Stale incremental state**: a `typecheck-e2e` run before `@types/react` was installed left
  `.out-tsc/tsconfig.e2e.tsbuildinfo` with old diagnostics for an unchanged file; deleting it fixed
  it. Watch for this after adding type packages.
- **MCP SDK and `exactOptionalPropertyTypes`**: the SDK's transport classes do not satisfy its own
  `Transport` interface under `exactOptionalPropertyTypes: true`; `tools/build/tsconfig.e2e.json`
  turns the option off for fixtures only (approved). Real services decide in their own spec.
  Stateless mode = omit `sessionIdGenerator`.
- **Playwright web server readiness** polls `/`; the test shell redirects `/` → `/capstone`
  (404 is never "ready").
- **Fixture copies** for failure tests live in `fixtures/.tmp/<case>` (packages resolve from the
  tool), are removed by each spec's `afterAll` and at global setup, and are excluded from lint and
  `typecheck-e2e`.
- **Nested outputs**: running the bin in a folder whose output contains other projects' outputs
  deletes them (`dist/tools/build` holds the samples). Nx projects do not nest here; noted only.

## Sources

- npm registry via `pnpm view`; Rolldown 1.2.14 type definitions (`CodeSplittingOptions`)
- Spike logs (this conversation)
