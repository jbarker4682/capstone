# Research: Host and registry

Spike (2026-10-18, scratchpad, outside the repo): pnpm 12.10.1, Node 22.23, Playwright 1.64.1 /
Chromium. Two federated remotes (`app_a`, `app_b`) and two hosts: a runtime-only host (plain
`createInstance`) and a React + TanStack Router host, loading remotes cross-origin from a local
"CDN" (port 4401, versioned folders, CORS, immutable cache headers). Remote A was also built with
the repo's real `tools/build/src/web.ts` options plus the federation plugin.

## R1. Versions (npm registry, 2026-10-18)

| Package | Version | Released | Notes |
|---|---|---|---|
| @module-federation/vite | 1.23.5 | 2026-10-13 | peer `vite ^5…^8` (uses our vite 8.3.4); deps `@module-federation/{runtime,sdk,dts-plugin}` 2.9.2 |
| @module-federation/runtime | 2.9.2 | 2026-09-26 | runtime-only host API (`createInstance`, `registerRemotes`, `loadRemote`) |
| @tanstack/react-router | 1.170.45 | 2026-10-16 | host views (D4) |
| zod | 4.6.5 (catalog) | | registry validation |

Risk: TanStack Router 1.170.45 is 2 days old; if the workspace's minimum release age blocks it,
installation stops (§0.2) and either an older patch or a documented exclusion is proposed.

## R2. Module Federation fits tools-build (D2 confirmed)

- **Decision**: web micro-frontends are federated remotes built by `tools-build` with
  `@module-federation/vite` added to the existing options (library mode, entry → `main.js`, named
  chunk groups, guards). The host is a runtime-only host using `@module-federation/runtime`.
- **Spike results** (all passed):
  - Library-mode build with the plugin: works (app mode needs `index.html`, which we never emit).
  - With `tools/build/src/web.ts` options: builds; named group `chunks/card-*.js` kept; minified;
    dependency guard still active (rejected an undeclared shared package with the normal message).
  - Shared React: host + 2 remotes, React/React DOM downloaded once (by the host); remotes'
    fallback React chunks never requested; hooks work; lazy chunk reports the host's React.
  - Fallback: remote B requiring `spike-lib ^2` while the host provides 1.0.0 loaded its own copy,
    only when B loaded (2 evaluations total: host's and B's).
  - `publicPath: auto`: the same build served from `/app_a/1.0.0/` and `/app_a/1.0.1/`; every
    request stayed under its version folder.
  - Missing bundle: `loadRemote` rejected in 7 ms with `Failed to get manifest #RUNTIME-003`.
- **Alternatives**: import maps (fallback for D2; no runtime fallback, needs a vendor ESM build);
  plugin host build (unnecessary: the runtime API suffices and keeps the host plugin-free).

## R3. Build output under federation (build-vs-publish rule)

- Output now: `main.js`, `remoteEntry.js`, `chunks/*.js`, `mf-manifest.json`, plus `mf-stats.json`
  and `.vite/manifest.json`.
- **Finding**: these JSON files are written after `generateBundle`, so the existing "only `.js`
  output" guard does not see them.
- **Decision (updated 2026-10-19, option B)**: the plugin cannot turn off `mf-stats.json` or the Vite
  manifest while it writes `mf-manifest.json` (it forces `build.manifest` on and always emits the
  stats file). Files needed by downstream tooling may stay in build output: a post-build check of the
  output folder allows `*.js`, `mf-manifest.json`, `mf-stats.json`, `.vite/manifest.json` and nothing
  else; `publish` copies only what the CDN serves (`*.js`, `mf-manifest.json`). Turning the manifest
  off (loading via `remoteEntry.js`) and deleting the files after the build were rejected.
- Output stays location-independent (`publicPath: auto`), so one build is published unchanged anywhere.

## R4. Shared libraries derived from `peerDependencies`

- **Decision**: a micro-frontend's `peerDependencies` are its shared libraries:
  `shared: { <peer>: { singleton: true, requiredVersion: <peer range> } }`, plus discovered subpaths
  (e.g. `react/jsx-runtime`, `react-dom/client`). Regular `dependencies` stay bundled, not shared.
  The host provides each shared library it uses through `createInstance({ shared })`, keyed by the
  same names, with its installed versions.
- **Design system**: not shared (regular dependency of each micro-frontend), so each bundle keeps its
  own style scope instance (spec 006); sharing it would merge scopes across micro-frontends.
- Every micro-frontend downloads its own copy of the federation runtime (~136 KB unminified,
  `utils-*.js`); the plugin's external-runtime option could remove this later (not in scope).

## R5. Host routing and mounting (TanStack Router)

- **Decision**: routes `/capstone` (home), `/capstone/$app` and `/capstone/$app/$` (micro-frontend),
  catch-all not found. Loader loads the module; `pendingComponent` is the loading state;
  `errorComponent` the failure view; `preload: 'intent'` for links.
- **Spike findings** (fixed in the spike, become rules):
  - Route loaders rerun on every navigation and `loadRemote` returns a new module object each call,
    which remounted the micro-frontend. Rule: the host caches one module promise per entry (removed
    on failure, so "Try again" reloads).
  - `useNavigate()` changes identity per render; depending on it remounted the micro-frontend. Rule:
    only the entry id drives mount/unmount (navigate held in a ref).
- **Spike result**: deep link mounted once; inner navigation and back/forward within A: 0 remounts;
  A ↔ B via `navigate`, back, forward: exactly 1 mount per switch, A cleaned up, URLs correct.
- Timeouts: the runtime rejects quickly when the manifest is missing, but a stalled server would not;
  the host wraps loading in the 10 s timeout (FR-009).

## R6. Projects

- **`libs/federation/core`** (runtime library): contract types (module, mount props), registry
  schema and validation, path resolution, override parsing. Used by the host; micro-frontends import
  its types.
- **`apps/web/ui/host/app`** (web app, project `host-app`; e2e in `apps/web/ui/host/e2e`, project `host-e2e`): React + TanStack Router + `@module-federation/runtime` +
  design system for its own views; built with `build web` as a non-federated bundle (it provides
  shared libraries, it is not a remote). Page template (`page/index.html`) and registry
  documents (`registry/<env>.json`) live in the project; they are CDN/environment files, added at
  publish time, never by the build.
- **`tools/deploy`** (`tools-deploy`, new tool): bins `publish` (copy `dist/{projectRoot}` to
  `<cdn>/<app-id>/<version>/`, refuse overwrite; for the host also its page), `release` (validate
  a registry document and make it live; publishing never changes what users see), and
  `serve-cdn` (local static CDN: versioned folders, CORS, immutable cache headers, the host page for
  every `/capstone/*` path). Keeps build (`tools-build`) and deploy concerns separate.
- Alternative: `publish` / `serve` bins inside `tools-build` (rejected: mixes build and deploy).

## R6b. The first registered micro-frontend

- **Decision**: promote the design-system sample to a real app, `apps/web/ui/design-system-sample/app` (project `design-system-sample-app`)
  (same code as `libs/design-system/fixtures/sample-app`, importing `design-system` by package name,
  React as a peer so it is shared), with `build` and `publish` targets, registered in
  `apps/web/ui/host/app/registry/local.json`. The library keeps its own e2e fixture for its own tests.
- Host e2e fixtures (owned by the host, in `host-e2e`'s `fixtures/`) cover what a real app should not: missing bundle, wrong
  module shape, throwing `mount`, `onError`, slow load, incompatible shared version.
- Rejected: the host building another project's test fixture (cross-project reach-in).

## R7. Existing suites affected

- A federated `main.js` cannot be imported directly (its shared imports need the runtime), so the
  spec 005 web sample and the spec 006 design-system sample e2e shells must load through
  `@module-federation/runtime` (test shells are fixtures: tooling). Their assertions stay.
- `tools/build` web e2e and `design-system` e2e gain the federation runtime in their hosts.

## R8. Overrides and accessibility

- Override: `?mfe-override=<id>=<url>` stored in `sessionStorage`, applied at registry load, shown as
  a visible banner with "Clear"; validated like registry URLs.
- Host views use the design system; focus moves to `<main>` on view change; loading and errors
  announced via `role="status"` / `role="alert"`; per-view document title.

## R9. Constitution amendment (FR-019), 1.5.0 → 1.6.0 (MINOR)

- Principle II: build-tool plugins MAY be added when they serve a build or deploy requirement; legacy
  transform plugins (e.g. Babel) MUST NOT. (Nx plugins remain forbidden, Principle I.)
- New build-output rule: web builds emit JavaScript plus build metadata needed to load it (e.g. the
  federation manifest); never HTML, CSS, or images; CDN/environment files are added at publish
  time.
- Principle II tool list gains `tools/design-tokens` (already in AGENTS.md) and `tools/deploy`.

## R10. Proposed dependency and config changes (approval required at implementation)

| Where | Change |
|---|---|
| `pnpm-workspace.yaml` packages | + `libs/*/*` (for `libs/federation/core`) |
| `pnpm-workspace.yaml` catalog | + `'@module-federation/vite': 1.23.5`, `'@module-federation/runtime': 2.9.2`, `'@tanstack/react-router': 1.170.45` |
| `tools/build/package.json` | deps + `@module-federation/vite` |
| `tools/build` public interface | `build web` federated by default; `build.config.ts` gains `federation?: false` (the host, which hosts rather than exposes); post-build output check |
| `tools/deploy/package.json` (new) | devDeps `tools-lint`, `tools-test-isolated`; dep `federation-core` (registry validation at publish) |
| `libs/federation/core/package.json` (new) | deps `zod`; devDeps tools |
| `apps/web/ui/host/app/package.json` (new; was `apps/web/ui/host`) | deps `react`, `react-dom`, `@tanstack/react-router`, `@module-federation/runtime`, `federation-core`, `design-system`; devDeps tools (`tools-build`, `tools-deploy`, `tools-test-*`, `tools-lint`) |
| `apps/web/ui/design-system-sample/app/package.json` (new; was `apps/web/ui/design-system-sample`) | peer + dev `react`, `react-dom`; deps `design-system`; devDeps tools (`tools-build`, `tools-deploy`, `tools-lint`, `tools-test-isolated`) |
| `nx.json` | named input `tool-deploy`; `publish` target defaults (not cached, `dependsOn: ["build"]`) |
| `.specify/memory/constitution.md` | R9 |
| `AGENTS.md` §1 | list `tools/deploy` |

## R11. Implementation findings

- **Known limitation (federation on failed builds)**: when a `tools-build` guard rejects a module in a
  federated web build, `@module-federation/vite` waits for that module until its 10 s idle timeout and
  prints its own warning before the build fails. Only failing builds are affected; our guard message
  is still printed and the output folder is still removed. Accepted (not tuned or suppressed); spec
  005's failure tests now check that our message is contained in stderr rather than the only line.
- **Lint rule**: `tools-lint` allows unused parameters prefixed with `_` (signature-matching callbacks,
  skipped positional parameters).
- **Two instances of one remote**: registering the same build under two remote names (one per base
  path) gives two independent module instances, so existing two-instance tests keep their meaning.
- **E2E pipeline (build → deploy → test)**: Playwright starts its web server before global setup, so a
  global setup that builds and publishes leaves `serve-cdn` serving an empty folder (every path 404, never
  "ready"). The host e2e therefore follows the CI shape: Nx builds the host and the sample (`dependsOn`),
  target `e2e-deploy` publishes them into the test CDN, and Playwright only serves and tests, waiting for
  `/registry.json` (new `tools-test-e2e` option `webServer.readyPath`). Spec 006's e2e still builds in
  global setup; moving it to this shape is on the cleanup list.
- **App layout (Phase 4)**: test micro-frontends (fixtures) first lived inside the host project and
  were built into `dist/apps/web/ui/host/…`, which is inside the host's own build output. `build`
  empties its output folder before writing, so building the host deleted the fixtures, and
  `publish --host` would have copied fixture code into the host's version folder. Each app is now
  `apps/web/ui/<name>/app` (project `<name>-app`) with its e2e tests in `apps/web/ui/<name>/e2e`
  (project `<name>-e2e`), so a fixture's output never sits inside an app's output. pnpm pattern
  `apps/web/ui/*/*`. The host app is `host-app`, its e2e `host-e2e`; the sample is
  `design-system-sample-app` (CDN folder `design-system-sample-app/<version>/`; registry id unchanged).
  Alternatives rejected: a sibling `host-e2e` project (one more top-level folder per app) and an
  output-folder option for `build` / `publish` (changes two tool interfaces and the `dist/{projectRoot}` rule).
- **Fixture builds**: fixtures are plain folders, not Nx projects. `host-e2e:e2e-fixtures` (cached,
  inputs `fixtures/**`) runs `build web` in each, and `e2e-deploy` publishes them with the apps.
  `host-e2e` has no `build` target, so nothing empties `dist/apps/web/ui/host/e2e`.
- **E2E ownership**: `host-e2e` owns host behavior and uses its own test micro-frontends; each real
  app gets `<name>-e2e` for its own journeys, run through the deployed host. The deploy steps move
  into a test tool when the second e2e project appears (chat app).
- **Failures (Phase 5)**:
  - A throwing `unmount` is logged (`console.error('<name>: unmount failed', error)`) and never blocks the
    navigation that caused it; the container is removed with the slot. This reads spec scenario 3's
    "the error view replaces it" as applying to `mount` and `onError` only: `unmount` runs when the user is
    leaving, and showing an error for the app they left would block the page they asked for.
  - After `mount` throws, the host calls `unmount` on the container (the contract makes that a no-op for a
    never-mounted container) so the app can release whatever it set up, then shows the error view.
  - The 10 s timeout is tested with Playwright's clock (`clock.install`, `clock.runFor`), not real waiting.
  - `release` refuses registries that point at unpublished bundles, so the test registry has no
    "missing" entry; the unreachable-bundle tests answer a real entry's manifest with 404 (`page.route`).
  - A page without the registry URL shows the site error without an unhandled-rejection report
    (checked with Playwright's `pageerror` event), so the registry still starts loading at page load.
- **Playwright test folder**: `tools-test-e2e`'s default `testDir` is `tests/e2e`; `host-e2e` sets
  `overrides: { testDir: 'tests' }` (existing option), because the whole project is e2e.
- **Router version** (Phase 3): the host's federation shares `@tanstack/react-router` at the version
  read from its `package.json` (`resolveJsonModule`), so the shared version always matches what is installed.
- **Remote registration** (Phase 3): `registerRemotes(..., { force: true })`, so "Try again" after a
  failed load re-registers the remote instead of reusing the failed entry.
- **Shared libraries (Phase 6)**: the incompatible-version fallback (US4 scenario 2, FR-013 fallback,
  T027) was dropped: every app uses the catalog React, so no app can require another version. A
  singleton with an unsatisfied range would only log a warning in `@module-federation/runtime`.
- **Overrides (Phase 7)**: overrides are kept in `sessionStorage` (`mfe-overrides`), as data-model
  says; the host had read them from `localStorage` and never written them, so an override set by URL
  was lost on reload. "Clear" removes them and reloads without the `mfe-override` parameter, because
  the registry (with overrides applied) is loaded once per page.
- **Release test (Phase 7)**: `release.spec.ts` publishes and releases into its own CDN folder served
  on its own port (4351), so switching `registry.json` never affects the parallel tests. It checks
  the switch with a new browser context rather than a same-tab reload, because `serve-cdn` lets
  browsers cache `registry.json` for 60 s. It asserts which version folder the host loads from
  instead of a fixture that prints its version.
- **Local e2e flake**: on this WSL2 machine Chromium intermittently aborts local requests with
  `net::ERR_NETWORK_CHANGED`, failing random tests. Environmental, shelved in issue #3.

## Sources

- npm registry via `pnpm view`; `@module-federation/vite` 1.23.5 README; spike logs (this conversation).
- Earlier research (this conversation): VoidZero's recommendation of `@module-federation/vite`;
  single-spa import maps and overrides; free hosting options for a later opt-in CDN demo.
