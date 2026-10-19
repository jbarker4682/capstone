# Research: Shell and registry

Spike (2026-10-18, scratchpad, outside the repo): pnpm 12.10.1, Node 22.23, Playwright 1.64.1 /
Chromium. Two federated remotes (`app_a`, `app_b`) and two shells: a runtime-only shell (plain
`createInstance`) and a React + TanStack Router shell, loading remotes cross-origin from a local
"CDN" (port 4401, versioned folders, CORS, immutable cache headers). Remote A was also built with
the repo's real `tools/build/src/web.ts` options plus the federation plugin.

## R1. Versions (npm registry, 2026-10-18)

| Package | Version | Released | Notes |
|---|---|---|---|
| @module-federation/vite | 1.23.5 | 2026-10-13 | peer `vite ^5…^8` (uses our vite 8.3.4); deps `@module-federation/{runtime,sdk,dts-plugin}` 2.9.2 |
| @module-federation/runtime | 2.9.2 | 2026-09-26 | runtime-only host API (`createInstance`, `registerRemotes`, `loadRemote`) |
| @tanstack/react-router | 1.170.45 | 2026-10-16 | shell views (D4) |
| zod | 4.6.5 (catalog) | | registry validation |

Risk: TanStack Router 1.170.45 is 2 days old; if the workspace's minimum release age blocks it,
installation stops (§0.2) and either an older patch or a documented exclusion is proposed.

## R2. Module Federation fits tools-build (D2 confirmed)

- **Decision**: web micro-frontends are federated remotes built by `tools-build` with
  `@module-federation/vite` added to the existing options (library mode, entry → `main.js`, named
  chunk groups, guards). The shell is a runtime-only host using `@module-federation/runtime`.
- **Spike results** (all passed):
  - Library-mode build with the plugin: works (app mode needs `index.html`, which we never emit).
  - With `tools/build/src/web.ts` options: builds; named group `chunks/card-*.js` kept; minified;
    dependency guard still active (rejected an undeclared shared package with the normal message).
  - Shared React: shell + 2 remotes, React/React DOM downloaded once (by the shell); remotes'
    fallback React chunks never requested; hooks work; lazy chunk reports the shell's React.
  - Fallback: remote B requiring `spike-lib ^2` while the shell provides 1.0.0 loaded its own copy,
    only when B loaded (2 evaluations total: shell's and B's).
  - `publicPath: auto`: the same build served from `/app_a/1.0.0/` and `/app_a/1.0.1/`; every
    request stayed under its version folder.
  - Missing bundle: `loadRemote` rejected in 7 ms with `Failed to get manifest #RUNTIME-003`.
- **Alternatives**: import maps (fallback for D2; no runtime fallback, needs a vendor ESM build);
  plugin host build (unnecessary: the runtime API suffices and keeps the shell plugin-free).

## R3. Build output under federation (build-vs-publish rule)

- Output now: `main.js`, `remoteEntry.js`, `chunks/*.js`, `mf-manifest.json`, plus `mf-stats.json`
  and `.vite/manifest.json`.
- **Finding**: these JSON files are written after `generateBundle`, so the existing "only `.js`
  output" guard does not see them.
- **Decision**: replace the bundle-hook check with a post-build check of the output folder: allowed =
  `*.js` and `mf-manifest.json` (the federation manifest the shell loads). `mf-stats.json` and
  `.vite/manifest.json` are build diagnostics not needed at run time: turn them off by configuration
  if the plugin allows, otherwise the plan task stops and asks (no silent deletion).
- Output stays host-independent (`publicPath: auto`), so one build is published unchanged anywhere.

## R4. Shared libraries derived from `peerDependencies`

- **Decision**: a micro-frontend's `peerDependencies` are its shared libraries:
  `shared: { <peer>: { singleton: true, requiredVersion: <peer range> } }`, plus discovered subpaths
  (e.g. `react/jsx-runtime`, `react-dom/client`). Regular `dependencies` stay bundled, not shared.
  The shell provides each shared library it uses through `createInstance({ shared })`, keyed by the
  same names, with its installed versions.
- **Design system**: not shared (regular dependency of each micro-frontend), so each bundle keeps its
  own style scope instance (spec 006); sharing it would merge scopes across micro-frontends.
- Every micro-frontend downloads its own copy of the federation runtime (~136 KB unminified,
  `utils-*.js`); the plugin's external-runtime option could remove this later (not in scope).

## R5. Shell routing and mounting (TanStack Router)

- **Decision**: routes `/capstone` (home), `/capstone/$app` and `/capstone/$app/$` (micro-frontend),
  catch-all not found. Loader loads the module; `pendingComponent` is the loading state;
  `errorComponent` the failure view; `preload: 'intent'` for links.
- **Spike findings** (fixed in the spike, become rules):
  - Route loaders rerun on every navigation and `loadRemote` returns a new module object each call,
    which remounted the micro-frontend. Rule: the shell caches one module promise per entry (removed
    on failure, so "Try again" reloads).
  - `useNavigate()` changes identity per render; depending on it remounted the micro-frontend. Rule:
    only the entry id drives mount/unmount (navigate held in a ref).
- **Spike result**: deep link mounted once; inner navigation and back/forward within A: 0 remounts;
  A ↔ B via `navigate`, back, forward: exactly 1 mount per switch, A cleaned up, URLs correct.
- Timeouts: the runtime rejects quickly when the manifest is missing, but a stalled server would not;
  the shell wraps loading in the 10 s timeout (FR-009).

## R6. Projects

- **`libs/micro-frontend`** (runtime library): contract types (module, mount props), registry
  schema and validation, path resolution, override parsing. Used by the shell; micro-frontends import
  its types.
- **`apps/web/ui/shell`** (web app): React + TanStack Router + `@module-federation/runtime` +
  design system for its own views; built with `build web` as a non-federated bundle (it provides
  shared libraries, it is not a remote). Host page template (`host/index.html`) and registry
  documents (`registry/<env>.json`) live in the project; they are host/environment files, added at
  publish time, never by the build.
- **`tools/deploy`** (`tools-deploy`, new tool): bins `publish` (copy `dist/{projectRoot}` to
  `<cdn>/<app-id>/<version>/`, refuse overwrite; publish the shell page and a registry document) and
  `serve-cdn` (local static CDN: versioned folders, CORS, immutable cache headers, the shell page for
  every `/capstone/*` path). Keeps build (`tools-build`) and deploy concerns separate.
- Alternative: `publish` / `serve` bins inside `tools-build` (rejected: mixes build and deploy).

## R6b. The first registered micro-frontend

- **Decision**: promote the design-system sample to a real app, `apps/web/ui/design-system-sample`
  (same code as `libs/design-system/fixtures/sample-app`, importing `design-system` by package name,
  React as a peer so it is shared), with `build` and `publish` targets, registered in
  `apps/web/ui/shell/registry/local.json`. The library keeps its own e2e fixture for its own tests.
- Shell e2e fixtures (owned by the shell) cover what a real app should not: missing bundle, wrong
  module shape, throwing `mount`, `onError`, slow load, incompatible shared version.
- Rejected: the shell building another project's test fixture (cross-project reach-in).

## R7. Existing suites affected

- A federated `main.js` cannot be imported directly (its shared imports need the runtime), so the
  spec 005 web sample and the spec 006 design-system sample e2e shells must load through
  `@module-federation/runtime` (test shells are fixtures: tooling). Their assertions stay.
- `tools/build` web e2e and `design-system` e2e gain the federation runtime in their shells.

## R8. Overrides and accessibility

- Override: `?mfe-override=<id>=<url>` stored in `sessionStorage`, applied at registry load, shown as
  a visible banner with "Clear"; validated like registry URLs.
- Shell views use the design system; focus moves to `<main>` on view change; loading and errors
  announced via `role="status"` / `role="alert"`; per-view document title.

## R9. Constitution amendment (FR-019), 1.5.0 → 1.6.0 (MINOR)

- Principle II: build-tool plugins MAY be added when they serve a build or deploy requirement; legacy
  transform plugins (e.g. Babel) MUST NOT. (Nx plugins remain forbidden, Principle I.)
- New build-output rule: web builds emit JavaScript plus build metadata needed to load it (e.g. the
  federation manifest); never HTML, CSS, or images; host/environment files are added at publish
  time.
- Principle II tool list gains `tools/design-tokens` (already in AGENTS.md) and `tools/deploy`.

## R10. Proposed dependency and config changes (approval required at implementation)

| Where | Change |
|---|---|
| `pnpm-workspace.yaml` catalog | + `'@module-federation/vite': 1.23.5`, `'@module-federation/runtime': 2.9.2`, `'@tanstack/react-router': 1.170.45` |
| `tools/build/package.json` | deps + `@module-federation/vite` |
| `tools/build` public interface | `build web` federated by default; `build.config.ts` gains `federation?: false` (the shell, which hosts rather than exposes); post-build output check |
| `tools/deploy/package.json` (new) | devDeps `tools-lint`, `tools-test-isolated`; dep `micro-frontend` (registry validation at publish) |
| `libs/micro-frontend/package.json` (new) | deps `zod`; devDeps tools |
| `apps/web/ui/shell/package.json` (new) | deps `react`, `react-dom`, `@tanstack/react-router`, `@module-federation/runtime`, `micro-frontend`, `design-system`; devDeps tools (`tools-build`, `tools-deploy`, `tools-test-*`, `tools-lint`) |
| `apps/web/ui/design-system-sample/package.json` (new) | peer + dev `react`, `react-dom`; deps `design-system`; devDeps tools (`tools-build`, `tools-deploy`, `tools-lint`, `tools-test-isolated`) |
| `nx.json` | named input `tool-deploy`; `publish` target defaults (not cached, `dependsOn: ["build"]`) |
| `.specify/memory/constitution.md` | R9 |
| `AGENTS.md` §1 | list `tools/deploy` |

## Sources

- npm registry via `pnpm view`; `@module-federation/vite` 1.23.5 README; spike logs (this conversation).
- Earlier research (this conversation): VoidZero's recommendation of `@module-federation/vite`;
  single-spa import maps and overrides; free hosting options for a later opt-in CDN demo.
