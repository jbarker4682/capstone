# Research: Workspace generators for apps, libs, and packages

Decisions for [plan.md](./plan.md). Items marked **Spike (T001)** carry a risk the plan cannot settle by reading (a: R3, b: R11, c: R12):
Phase 1's first task proves them in a scratch copy, and a failing spike stops the phase (`AGENTS.md` §0.2) with the
listed fallback proposed for approval.

## R1. Generator layout and shared logic

- **Decision**: four new generators beside `create-tooling-project`, one folder each under
  `tools/workspace/generators/src/`: `create-web-app`, `create-platform-app`, `create-library`, `create-package`,
  each with `generator.ts`, `schema.json`, `schema.d.ts`, `files/`, and `generator.unit.ts`, registered in
  `generators.json`. `src/shared/` gains `names.ts` (segment validation, package names), `paths.ts` (existing
  path, glob, and package-name checks), `tags.ts` (tag sets per kind), `install.ts` (the post-generation
  `pnpm install` callback, with `install.unit.ts`), and keeps `workspace-globs.ts`. Manifests are written by each
  generator's templates, not a shared helper. `create-tooling-project` moves onto the shared helpers; its output is
  byte-identical except the three tags (FR-001, FR-005), proven by its existing tests with only the tag assertion
  changed.
- **Rationale**: owner decision (one folder per generator, shared logic in `src/shared/`); the existing generator
  already holds the validation the new ones need.
- **Alternatives**: one generator with a `--kind` option (rejected by the owner); Nx's `@nx/js` / `@nx/react`
  generators (need Nx plugins, ADR 0003).

## R2. Names, paths, and tags per kind

- **Decision**: segments match `^[a-z][a-z0-9]*(-[a-z0-9]+)*$` (lowercase kebab, one path segment each).

  | Kind | Path | Package / project name | Tags |
  |---|---|---|---|
  | web app | `apps/web/ui/<name>/app` | `<name>-app` | `scope:<name>`, `type:app`, `runtime:browser` |
  | web app page | `libs/web/pages/<name>` | `<name>-page` | `scope:<name>`, `type:page`, `runtime:browser` |
  | web app e2e | `apps/web/ui/<name>/e2e` | `<name>-e2e` | `scope:<name>`, `type:e2e`, `runtime:node` |
  | platform app | `apps/platform/<name>/app` | `platform-<name>-app` | `scope:<name>`, `type:app`, `runtime:node` |
  | platform app e2e | `apps/platform/<name>/e2e` | `platform-<name>-e2e` | `scope:<name>`, `type:e2e`, `runtime:node` |
  | library | `libs/<family>/<group>/<name>` | `<family>-<group>-<name>` | `scope:<group>` (`scope:shared` if group is `shared`), `type:<layer>`, family runtime |
  | package | `packages/<name>` | `@jrb-capstone/<name>` | `scope:shared`, `type:package`, `runtime:<option>` |
  | tool | `tools/<name>` | `tools-<name>` | `scope:tooling`, `type:tool`, `runtime:node` |

- **Rationale**: matches existing names (`host-app`, `host-e2e`); the `platform-` prefix avoids a clash with a web
  app of the same name (spec Assumptions). Packages use the npm scope `@jrb-capstone` (owner, 2026-10-23); nothing is
  published in this spec, and claiming the scope on a registry is part of CI (#18).
- **Alternatives**: `@jbarker4682/*` (the owner's user scope; the owner chose a project scope); unscoped package
  names (collide with the public registry).

## R3. Module boundary rule: `@nx/enforce-module-boundaries` inside `tools-lint` — Spike (T001 a)

- **Decision**: `tools-lint` adds `@nx/eslint-plugin` 23.2.1 (matches the `nx` catalog version; published
  2026-09-09) and turns `@nx/enforce-module-boundaries` on in `createESLintConfig` by default. Tags live in each
  `package.json` `nx.tags` (already the case). The rule's `depConstraints` are generated from one data file,
  `tools/lint/src/boundaries/rules.ts` (R4), which is the single place the rules live (FR-022a). The rule also
  reports circular project dependencies (`allowCircularSelfDependency: false`, the default) and static imports of
  a project's own package name are already forbidden by the constitution.
- **File scoping**: runtime source (`src/**`, excluding test files) gets the full rule set; config files
  (`*.config.ts`), test files (`*.unit.ts(x)`, `tests/**`), and fixtures get the same rules plus `type:tool` allowed,
  so tooling stays out of runtime source (FR-023) while configs and tests keep calling tool interfaces.
- **File-level cycles**: `@nx/enforce-module-boundaries` sees only project-level cycles. `tools-lint` also adds
  `eslint-plugin-import-x` 4.17.1 (2026-06-28; peers `eslint ^10`, `@typescript-eslint/utils ^8.56`) and turns on
  `import-x/no-cycle` for every file, so features inside a page (and files in any project) cannot import each
  other in a loop (owner, 2026-10-24). Relative `.ts`/`.tsx` imports resolve through import-x's built-in resolver;
  with `import-x/extensions: ['.ts', '.tsx', '.js', '.jsx']` and import-x's own `createNodeResolver` for those
  extensions (without them `.ts` files are skipped and no cycle is reported); `no-cycle` runs with
  `ignoreExternal: true` (without it the rule walks `node_modules`: about 5.4 s per project, about 0.1 s with it;
  spike T001 a, 2026-10-25). No extra resolver package.
- **Lint cache**: `nx.json` `lint` inputs gain `^packageJson`, so a tag change in a dependency re-runs its
  dependents' lint. A new import changes the importer's source, which already re-runs its lint.
- **TypeScript for Nx (spike T001 a)**: the rule asks `nx` and `@nx/js` to resolve imports, and both load
  `typescript`'s JavaScript API from the workspace root, which is TypeScript 7 (no JS API: `readConfigFile is not a
  function`). `pnpm-workspace.yaml` `packageExtensions` give each of them `typescript: npm:@typescript/typescript6@6.0.2`
  (the TypeScript 6 `tools-lint` already uses), with a comment. An Nx upgrade that adds another package loading
  TypeScript shows up as the same crash, not a silent pass.
  - **Install scripts**: `eslint-plugin-import-x` brings `unrs-resolver`, whose install script pnpm 12 refuses unless
    listed; `allowBuilds: unrs-resolver: false` (its prebuilt platform binary installs as an optional dependency).
  - **Types**: `@nx/eslint-plugin` types its legacy configs with string severities, which ESLint 10's `Plugin` type
    rejects; `tools-lint` registers it through a type guard that narrows `unknown` to ESLint's `Plugin` (checks `rules` is an
    object), with a comment (`eslint-plugin-import-x`
    needs none).
  - **Graph**: the rule reads Nx's cached project graph. Through `nx run … lint` the graph is always built first;
    a plain ESLint run with no cached graph skips the rule with a warning (file cycles are still checked).
- **Spike (T001 a)**: with ESLint 10.12 (the workspace's version) and pnpm 12's isolated layout, the rule loads
  through `tools-lint`'s bin, finds the Nx project graph for inferred `package.json` projects, and reports a
  forbidden import and a cycle, and `import-x/no-cycle` reports a two-file cycle of relative `.ts`/`.tsx` imports.
  `@nx/eslint-plugin` lists `@typescript-eslint/parser` ^8 (already present through
  `typescript-eslint`) and `eslint-config-prettier` as peers; the spike confirms the second is optional for our use.
  It brings `@nx/js` and `@nx/devkit` as dependencies: installed as libraries under `tools-lint` only, never
  registered in `nx.json` `plugins`, so no targets are inferred (ADR 0003, refined in R13).
- **Existing code (critique R3-C5)**: spike (a) also runs the boundary rule, with R5's tags, and
  `import-x/no-cycle` on a scratch copy of the real repository and lists every violation and its lint time; any
  violation goes to the owner (retag, fix in this feature, or an owner-approved spec change; no deferral, FR-025)
  before T012. Result (2026-10-25): no violations in 13 of 14 linted projects; `tools-build`'s fixtures import
  `sample-lib` (a sample package linked inside `tools-build`), read as importing its own package name. Owner: the
  boundary rule is off for `fixtures/**` (samples, not projects); `import-x/no-cycle` still applies.
- **Fallback if the spike fails**: `eslint-plugin-boundaries` with the same rule data, plus a small cycle check over
  `nx graph --file` output in `tools-lint`; proposed for approval before use.
- **Alternatives**: `eslint-plugin-boundaries` (path-pattern based, keeps a second map of folders; owner chose the
  Nx rule); `dependency-cruiser` (separate tool and config format, not ESLint).

## R4. Boundary rule data

- **Decision**: the rules are a table of tag → tags it may depend on, by dimension, combined by the rule as "all
  dimensions must allow it":
  - **runtime** (applies to `type:app`, `type:page`, `type:package`, `type:tool`, and library layers): browser → browser, agnostic;
    node → node, agnostic; agnostic → agnostic. Tools are `runtime:node` and constrained like other Node
    projects (never a browser library). `type:e2e` is not runtime-constrained (it drives the apps it tests): runtime
    constraints use `allSourceTags: [<runtime>, <type>]` per constrained type, so e2e projects match none.
  - **type**: see [contracts/boundary-rules.md](./contracts/boundary-rules.md) (layers per family from FR-022,
    `type:page` → web `feature`, `ui`, `data-access`, `util` and `contracts`; only `type:app` and `type:e2e` →
    `type:page`; `type:feature` never → `type:feature`; `type:app` → its page, libraries, and packages, `type:e2e` → apps, libraries, packages, `type:package` → packages,
    `type:tool` → tools, `contracts`, `util`, packages (not browser-only; never adapters), critique R7-C2).
  - **scope**: `scope:X` → `scope:X`, `scope:shared`; `scope:shared` → `scope:shared`; `scope:tooling` → `scope:tooling`,
    `scope:shared`; scope constraints are generated at lint-config load from every `scope:*` tag present in the
    workspace, because Nx leaves a tag with no constraint unrestricted and scopes are open-ended (critique R3-C1)
    (tools may read shared libraries and packages, for example `tools-deploy` uses
    `federation-core`, but never a domain's libraries; owner, 2026-10-23).
- **Extensibility (FR-022a)**: adding a layer is one new row and the rows that may import it; existing rows don't
  change and no project is retagged. `rules.unit.ts` asserts every tag has a row, no row references an unknown
  tag, the layer order has no cycles, and a sample added layer leaves all existing allowed pairs allowed.
- **Correction to spec FR-023**: the spec said tool projects import only tool projects, but `tools-deploy` imports
  `federation-core` to validate registries, which is correct: tools may read shared runtime libraries and packages
  (`scope:shared`, not browser-only); runtime code may not read tools. FR-023 is updated accordingly (see plan,
  Spec corrections).
- **Rationale**: one data table is reviewable, testable, and extendable; generating `depConstraints` from it keeps
  the Nx-specific shape in one function.

## R5. Tags for existing projects (FR-025)

| Project | Tags | Notes |
|---|---|---|
| `host-app` | `scope:host`, `type:app`, `runtime:browser` | |
| `host-e2e` | `scope:host`, `type:e2e`, `runtime:node` | |
| `design-system-sample-app` | `scope:design-system-sample`, `type:app`, `runtime:browser` | |
| `design-system` | `scope:shared`, `type:ui`, `runtime:browser` | moves to `libs/web/shared/design-system` in #13 |
| `federation-core` | `scope:shared`, `type:contracts`, `runtime:agnostic` | no browser-only or Node-only APIs (uses `URL` and `URLSearchParams`, which both provide; owner, 2026-10-26: renamed from `agnostic`, ADR 0030); moves to `libs/runtime-agnostic/shared/federation-core` in #13 |
| `ollama-lib` | `scope:shared`, `type:adapters`, `runtime:node` | cross-cutting AI adapter every domain's Node code reaches models through (Principle V); runtime keeps browser apps out (owner, 2026-10-24); moves to `libs/platform/shared/ollama` in #13 |
| `tools-*` (9 projects) | `scope:tooling`, `type:tool`, `runtime:node` | |

T012 writes these tags and checks that every project has exactly one tag of each dimension. Every current
dependency is allowed by R4 (checked against each `package.json`: apps → shared libraries, tools →
tools and `federation-core`, `host-e2e` → `host-app` and `federation-core`). `ollama-lib` mixes a client and a
smoke script; it is listed for #13. The tag change replaces `type:lib`, which no rule or target reads today.

## R6. Web app starter and host registration

- **Decision**: the app mirrors `design-system-sample-app` as a thin wrapper: `src/main.tsx` exports `mount` /
  `unmount` typed by `federation-core`'s `MicroFrontendModule`, creates the React root, wraps in `DesignSystemRoot`,
  and renders `<Name>Page` from its page library with the base path; React and React DOM as peer and dev
  dependencies (shared with the host, ADR 0017); scripts `lint`, `typecheck`, `typecheck-unit`, `unit`, `build`
  (`build web`), `publish` (`publish`); a unit test (jsdom) for mount and unmount. No `build.config.ts`: `build web`'s
  defaults produce the federated build and the host-shared libraries, as for the sample app.
- **Page (owner, 2026-10-24)**: the generator also writes `libs/web/pages/<name>` (`<name>-page`,
  `scope:<name>`, `type:page`, `runtime:browser`), consumed from source: `<Name>Page({ basePath })` renders the
  heading and base path with the design system; unit test plus a functional test with axe. The app's features
  are folders inside the page; a feature moves into a `feature` library only when a second page needs it. This is
  how features combine without feature-to-feature library imports (critique R1-C14).
- **Host registration (FR-008)**: the generator appends an entry to `apps/web/ui/host/app/registry/local.json`:
  `id: <name>`, `name: <Title Case name>`, `path: /capstone/<name>`, `location: /<name>-app/0.0.1/`, and refuses a
  path that equals or overlaps an existing entry, or a duplicate `id`, by running `federation-core`'s
  `parseRegistry` on the updated registry before writing it (the real validator, not a copy of its rule;
  owner, 2026-10-26). Local run
  then follows host-app's README (`publish`, `release`, `serve-cdn`) with the new project added to the publish list.
- **Dependencies**: React, React DOM, and types from `catalog:`, `design-system` and the page from `workspace:*`, so
  the app never pins a second React; sharing with the host comes from `build web`'s defaults. Spike T001(d)
  checks a template-shaped app builds a federation manifest, shares React as the host does, and loads in the local
  host (critique R3-C6).
- **Rationale**: the sample is the proven shape; one registry file is today's source of truth until #9.

## R7. Shared e2e steps move into `tools-test-e2e` (FR-010a)

- **Today**: `host-e2e` has four scripts: `build-fixtures.ts` (build each fixture folder with `build web`),
  `fixture-apps.ts` (list fixture folders), `deploy.ts` (empty a CDN folder, `publish` apps, fixtures, and the host,
  `release` a registry), and `cdn.ts` (the CDN folder path), plus `createE2EConfig` with a `serve-cdn` web server.
- **Decision**: `tools-test-e2e` gains:
  - bin `e2e-fixtures`: builds every folder under the project's `fixtures/` that has a `package.json`, with
    `build web`.
  - bin `e2e-deploy`: reads `e2e.deploy.json` in the e2e project (apps to publish, each optionally with extra
    versions; fixture apps on or off; the host; the registry file), empties the project's test CDN, publishes, and
    releases. It finds each project's folder through `@nx/devkit`'s `createProjectGraphAsync()` (constitution
    2.1.0 allows `@nx/*` libraries in tools; ADR 0028; owner, 2026-10-26).
  - `createE2EConfig({ cdn: { port? } })`: serves the project's test CDN with `serve-cdn`, ready on
    `/registry.json`, CDN folder `dist/reports/{projectRoot}/cdn` (a new `cdnDir()` helper next to `reportDir()`
    in `tools-test-common`).
  - no dependency on `tools-build` or `tools-deploy`: its bins call `build`, `publish`, `release`, and `serve-cdn`
    from the e2e project's own install (each e2e project declares both, as `host-e2e` already does).
    `tools-build`'s own e2e tests use `tools-test-e2e`, so the links would make a project cycle, which Nx refuses
    (`tools-build:typecheck --> tools-test-e2e:typecheck --> tools-build:typecheck`; spike T001 e, owner 2026-10-25).
- `host-e2e` keeps only `fixtures/` (its test micro-frontends and `registry.json`), `e2e.deploy.json`, its tests,
  and a three-line `playwright.config.ts`; its `scripts/` folder is deleted. Its six spec files run unchanged and
  must report the same test count (SC-009).
- **Parallel runs**: both e2e projects serve a CDN on a fixed port; `nx.json` `e2e` gains `"parallelism": false`
  so Nx never runs two e2e targets at once.
- **Generated web app e2e**: `e2e.deploy.json` publishes the app and the host and releases its own
  `fixtures/registry.json` with one entry for the app; one test opens `/capstone/<name>`, sees the heading, runs
  `checkA11y`, then navigates to `/capstone` and checks the app is unmounted (US1 scenario 3).
- **Alternatives**: keeping the scripts and copying them into each new e2e project (the duplication §1 forbids);
  per-project ports chosen by the generator (works, but `parallelism: false` is simpler and also avoids two
  Chromium-heavy suites competing for CPU).

## R8. Platform app starter

- **Decision**: a Node HTTP service on `node:http` with no third-party runtime dependencies:
  - `src/config.ts`: reads `PORT` (default 3000), `SHUTDOWN_TIMEOUT_MS` (default 10000), `LOG_LEVEL`
    (`debug|info|warn|error`, default `info`); collects every missing or invalid value and exits 1 naming them all
    before listening (FR-012a).
  - `src/server.ts`: `GET /health` → `200 {"status":"ok"}`; every request gets an ID from `x-request-id` or a new
    UUID, echoed in the response header and attached to its log lines through the logging library (R9).
  - `src/main.ts`: on `SIGTERM` / `SIGINT`, stops accepting connections, waits for in-flight requests, closes idle
    connections, exits 0; exits 1 if the timeout passes first (FR-012).
  - Unit tests for config parsing, the health route, request IDs, and shutdown with an in-flight request.
- **Workspace libraries**: `build node` bundles them (here `platform-shared-logging`) into the app output, so the
  built `main.js` runs with `node` alone; libraries stay source-only (FR-016).
- **Rationale**: zero third-party runtime dependencies means the `node` build output runs in place (workspace
  libraries are bundled, ADR 0013), so the platform e2e can start `node dist/apps/platform/<name>/app/main.js`
  directly. A config schema library (`zod` is in the catalog) is the obvious next step once a service has real
  settings; adding it then also needs the deploy-simulated start that `tools-build`'s own e2e already uses, moved
  into `tools-test-e2e` when the first app needs it.
- **Alternatives**: Fastify or Express (a dependency and framework decision no service has asked for yet);
  validating config with `zod` now (forces the deploy-simulated start into this spec).

## R9. Logging library `libs/platform/shared/logging`

- **Decision**: created with `create-library` (`platform`, `shared`, `logging`, layer `util`; package
  `platform-shared-logging`; `scope:shared`, `type:util`, `runtime:node`). Interface: `createLogger({ name, level, stream? })` (stream defaults to stdout; tests capture it)
  returns `{ debug, info, warn, error, child(fields) }`, each taking `(message, fields?)`; `withRequestContext(id,
  fn)` runs `fn` with an `AsyncLocalStorage` context so every line written inside carries `requestId`. Output is
  one JSON object per line on stdout (`time`, `level`, `name`, `message`, `requestId?`, fields). No logger or
  telemetry vendor appears in the interface or dependencies (FR-012b); #50 changes only this library.
- **Alternatives**: pino behind the interface (a vendor choice #50 should make, not this spec); `console.log` in
  each app (the rework the owner wants to avoid).

## R10. Package build, output location, and consumption

- **Output location (owner, 2026-10-23)**: a package builds into its own `packages/<name>/dist/`, the npm
  convention (`"files": ["dist"]`, `exports` pointing into `./dist`). Root `dist/` stays for app builds and test
  reports. `.gitignore`'s `dist/` rule already ignores a `dist/` folder at any depth. This changes the constitution's
  output rule (R13) and partly supersedes ADR 0011 (R14).
- **Build**: `tools-build` gains a third type, `build package`: Vite library mode (Rolldown, strip-only like the
  others) emits ESM `dist/index.js`, with every declared dependency and peer external, targeting the package's
  runtime tag (`node`: Node platform, `node:` built-ins external, `engines.node` set; `browser`: browser platform,
  no `engines.node`; `agnostic`: one ESM entry, Rolldown `platform: 'neutral'`); declarations are rolled up
  from `.out-tsc` into `dist/index.d.ts` by API Extractor (R11). The source `package.json` is the published
  manifest: `exports`, `types`, and `files` point into `dist`, and `pnpm publish` from the package folder replaces
  `workspace:` ranges. The package's `build` target sets `outputs: ["{projectRoot}/dist"]` in its `nx.targets`.
- **Consumption from built output (FR-017b)**: workspace consumers link to `packages/<name>` with `workspace:*` and
  resolve `./dist` through its `exports`, exactly what a registry install gives. At the start of the package phase
  (no earlier: nothing builds packages before it), `nx.json` gives `typecheck`, `typecheck-unit`, `unit`,
  `typecheck-functional`, `functional`, `build`, and `e2e` a `dependsOn` entry for `^build` (every target that can
  read a package); no path or Vite alias points at a package's source; projects without a `build` target (libraries)
  are skipped by Nx, so only packages and apps are built first, and their cached results reused.
- **Version linking**: in-repo consumers declare packages with `workspace:` ranges and always use the package as it
  is in the current commit; releases matter only to outside consumers. A package that depends on another package
  declares `workspace:^`, which pnpm rewrites to `^<version>` on publish, so outside users get a normal range.
- **Future option (not adopted)**: versioned internal consumption, where in-repo apps and libraries depend on
  published versions of a package and adopt new versions on their own schedule. Large monorepos turn to it when
  separate teams own packages and apps and need to decouple upgrades. It gives up atomic changes across a package
  and its consumers, needs a release for every change before uptake, and lets consumers drift onto old versions.
  Revisit if ownership splits across teams or a package's release cadence starts blocking its consumers.
- **Alternatives**: build output under root `dist/packages/<name>` with pnpm `publishConfig.linkDirectory` (keeps
  one output root, but a non-standard layout that needed its own spike); tsdown (a second bundler beside Vite);
  `tsc` emit only (no bundling, many output files).

## R11. Package checks and public API report — Spike (T001)

- **Decision**: `tools-build` gains bin `check-package`, run by a package's `package-check` target after `build`:
  `publint` 0.3.25 (metadata, exports, files) and `@arethetypeswrong/cli` 0.18.5 (types resolve for each
  consumer resolution mode) on the package; and the API report: API Extractor 7.59.4 compares the rolled-up API
  with `packages/<name>/api/<name>.api.md` (committed). Locally a changed API rewrites the report (the diff shows
  in review); on CI (`CI=true`) a difference fails.
- **One TypeScript JavaScript API (owner, 2026-10-23)**: TypeScript 7 (the native compiler) has no JavaScript
  compiler API, so tools that read code through that API carry their own TypeScript. `tools-lint` already aliases
  `typescript` to `@typescript/typescript6` for typescript-eslint. API Extractor pins `typescript` 5.9.3; a
  `pnpm-workspace.yaml` override (`"@microsoft/api-extractor>typescript": "npm:@typescript/typescript6@6.0.2"`)
  replaces it with the same TypeScript 6, so the workspace has TypeScript 7 for compiling and one TypeScript 6 for
  tools, and no 5.x. `@arethetypeswrong/core` pins `typescript` 5.6.1-rc and gets the same override
  (`"@arethetypeswrong/core>typescript"`). The TypeScript 6.0 release notes keep API compatibility with 5.9 (its
  breaking changes are tsconfig defaults, removed options, and deprecations); spike T044 (2026-10-26) ran attw on
  TypeScript 6.0.3: a correct package resolves in every mode and a broken `types` path is reported in `node10`,
  `node16`, and `bundler`.
  - **Pinned at both levels (owner, 2026-10-26)**: `@typescript/typescript6` is a wrapper (bin `tsc6`, so it never
    shadows TypeScript 7's `tsc`) whose own dependency `@typescript/old` is `npm:typescript@^6`. Every reference
    pins the wrapper at `6.0.2`, and the override `"@typescript/typescript6>@typescript/old": "npm:typescript@6.0.3"`
    pins the compiler; upgrading TypeScript 6 is those two version strings.
- **Spike (T001 b)**: the `build package` sequence on a two-file package with one external dependency: Vite library
  mode emits `index.js` with the dependency external; TypeScript 7 emits declarations to `.out-tsc`; API Extractor,
  on TypeScript 6 through the override, rolls them up into `dist/index.d.ts` and writes a correct report. It fails
  if the rollup is wrong or `pnpm why typescript` shows a TypeScript other than 7 and the one 6. (The `typescript@6.0.3` in the lockfile is the wrapper's own compiler, now pinned.)
- **Fallback**: without API Extractor, roll up declarations another way and commit the rolled-up `index.d.ts` as
  the API report; proposed for approval if the spike fails.
- **Alternatives**: API Extractor's bundled 5.9.3 (a third TypeScript; owner wants one JS-API version); no API
  report (API changes invisible in review).

## R12. Package release with `nx release` and `@nx/js` version actions — Spike (T001)

- **Decision**: `nx.json` gets a `release` block: `projects: ["packages/*"]`, `projectsRelationship:
  "independent"`, `version.specifierSource: "conventional-commits"`, `version.currentVersionResolver:
  "git-tag"` with `version.fallbackCurrentVersionResolver: "disk"` (Nx requires git tags as the last-release
  marker for conventional commits; until the first tag the version comes from `package.json`; never a registry
  query), project changelogs on with `changelog.automaticFromRef: true` (from the first commit until a tag exists),
  workspace changelog off, `git.commit: false` (the milestone workflow owns commits), `git.tag: false` (no tags until #18 turns tagging
  on with real publishing; with no tags the version always comes from the disk fallback). Before 1.0 Nx turns a `feat` into a patch bump
  (0.1.0 → 0.1.1). The shorthand `version.conventionalCommits` can't be combined with these settings (spike T001 c). When a package's version changes, packages that depend on it
  get their dependency range and version bumped too (independent versioning's dependent updates).
- **Version actions**: `nx release` uses `@nx/js`'s version actions, used as a library (R13). The root may hold only
  `nx` and `typescript`, so `tools-deploy` declares `@nx/js` (catalog, 23.2.1) and re-exports its version actions
  from `tools/deploy/src/release/version-actions.cjs` (`module.exports = require(...)`): `@nx/js` is CommonJS, and
  an ES-module re-export hands Nx the whole `module.exports` object as `default` (`VersionActionsClass is not a
  constructor`; a typed default import doesn't typecheck either; spike T001 c); `nx.json`
  `release.version.versionActions` points at that file.
- **Publish**: each package has an `nx-release-publish` script calling `tools-deploy`'s new `publish-package` bin,
  which with `--dry-run` runs `pnpm pack` into a temporary folder and prints the tarball's files and manifest; it
  never runs `pnpm publish`, contacts a registry, or reads credentials (critique R1-C16), and refuses without
  `--dry-run` (a future CI flag in #18 enables real publishing). `nx release` asks before publishing and skips it when not interactive, so the dry
  run is `pnpm nx release --dry-run --yes`. Nx doesn't pass `--dryRun` to a script target, so each package's
  `nx-release-publish` script is `publish-package --dry-run` (the flag written into the script).
- **Spike (T001 c)**: Nx loads the re-exported version actions from `tools-deploy` and a dry run versions a package
  and its dependent package, with `npm_config_registry` pointing at an unreachable local port (proves no registry
  call), and the packed dependent's manifest has `^<version>` in place of `workspace:^`; after installing `@nx/js`, `nx.json` still has no `plugins` entry and no target uses
  an Nx executor.
- **Fallback**: a `tools-deploy` bin that computes the next version and changelog from `git log` conventional
  commits for the package path (no `nx release`).
- **Alternatives**: `@nx/js` as a root dependency (breaks the root rule); Changesets (contributor-written change
  files; the owner chose conventional commits); a real publish (owner: dry run only; CI #18).

## R13. Constitution and `AGENTS.md`

- **Decision**: constitution 1.7.0 → 2.0.0 (MAJOR: Governance calls for MAJOR when a principle is redefined;
  Principle I's plugin rule and Principle II's output rule both change meaning; owner, 2026-10-24):
  - Code locations: `apps/web/ui/<name>/{app,e2e}`, `apps/platform/<name>/{app,e2e}`,
    `libs/{web,platform,shared}/<group>/<name>`, `libs/web/ui/pages/<name>`, `packages/<name>`, `tools/*`; the
    existing `libs/design-system`, `libs/federation/core`, and `libs/ollama` stay allowed until #13 moves them.
  - Principle II's sentence "Nx plugins remain forbidden (Principle I)" is reworded to point at the new Principle I
    rule (no inference, no executors), so the two principles agree.
  - Technology & Dependency Constraints: "ESLint 9 (flat config)" becomes "ESLint 10 (flat config)", the version
    the workspace already uses (`tools-lint` declares `eslint ^10`; critique R1-C15).
  - Order: the amendment is approved and committed in Phase 1 before any Nx package is installed (critique R1-C2).
  - "Nx plugins MUST NOT be added" becomes: Nx plugins MUST NOT be used to infer targets or to stand between a
    target and its tool's own CLI (no `nx.json` `plugins` entries, no Nx executors). Nx packages MAY be used as
    libraries: `@nx/devkit` for generators, `@nx/eslint-plugin` rules through `tools-lint`, and `@nx/js` version
    actions for `nx release` through `tools-deploy`.
  - Principle II output rule: app build output goes to `dist/{projectRoot}/`; package build output to
    `{projectRoot}/dist/` (npm convention); test reports unchanged; the e2e test CDN at
    `dist/reports/{projectRoot}/cdn` (already used by `host-e2e`, next to Playwright's `e2e/` folder because
    Playwright empties that folder at start).
  - Every project carries scope, type, and runtime tags, and lint enforces the boundary rules.
  - Packages are self-contained, MIT licensed, and consumed from their built output; everything else stays
    `UNLICENSED`.
- `AGENTS.md` §1 (layout including pages, packages, e2e steps now in `tools-test-e2e`, `tools/lint` on ESLint 10),
  §4 "Never" (Nx plugins wording) match.
- **Process**: `/speckit-constitution` with owner approval and a Sync Impact Report (Governance).

## R14. ADRs

- **Decision**: three new records, each Accepted, dated the decision day (2026-10-23):
  - `0025-project-layout.md`: families (`web`, `platform`, `runtime-agnostic`), groups as scopes, layers, web app → page
    (`libs/web/pages/<name>`, one to one) → internal features → shared libraries, feature extraction when a
    second page needs it, platform starter as one app whose layers move into libraries as it grows, `packages/`,
    `apps/web/bff` reserved; alternatives: platform under web, flat `libs/<name>`, domain-first folders, apps
    composing feature libraries directly.
  - `0026-module-boundaries.md`: tags, rule table, project and file cycle detection (`import-x/no-cycle`), tools
    allowed in configs and tests only, `@nx/eslint-plugin` through `tools-lint`, why feature libraries may not
    import each other (pages compose); alternatives: `eslint-plugin-boundaries`, `dependency-cruiser`, no
    enforcement, feature → feature within a scope.
  - `0027-package-standards-and-license.md`: self-contained packages, built-output consumption, output in
    `packages/<name>/dist`, metadata and checks, API report, release dry run with `@nx/js` version actions, MIT for
    `packages/*`; the dry-run publish never contacts a registry; partly supersedes 0024 (license) and 0011 (package
    output location); notes versioned internal consumption as a future option.
- ADR 0024's status becomes `Accepted; partly superseded by 0027 (packages are MIT)`, and ADR 0011's
  `Accepted; partly superseded by 0027 (packages build into their own dist/)`. ADR 0003's status becomes
  `Accepted; refined by 0026 (Nx packages allowed as libraries)`. Changing only the status line
  is the supersede mechanism ADR 0001 defines, not a rewrite.

## R15. Dependencies to approve

| Package | Version | Where | Why |
|---|---|---|---|
| `@nx/eslint-plugin` | 23.2.1 (catalog, with `nx`) | `tools-lint` | boundary rule (R3) |
| `eslint-plugin-import-x` | 4.17.1 | `tools-lint` | file-level cycles (R3) |
| `publint` | 0.3.25 | `tools-build` | package metadata check (R11) |
| `@arethetypeswrong/cli` | 0.18.5 | `tools-build` | type resolution check (R11) |
| `@microsoft/api-extractor` | 7.59.4 | `tools-build` | declaration rollup and API report (R10, R11) |
| `@nx/js` | catalog (23.2.1) | `tools-deploy` | version actions for `nx release`, re-exported (R12) |
| `@nx/devkit` | catalog (23.2.1) | `tools-test-e2e` | project folders for `e2e-deploy` (R7; constitution 2.1.0) |
| `federation-core` | `workspace:*` | `tools-workspace-generators` | `parseRegistry` validates the registry entry (R6) |
| override `@microsoft/api-extractor>typescript` | `npm:@typescript/typescript6@6.0.2` | `pnpm-workspace.yaml` | one TypeScript JS API (R11) |
| override `@arethetypeswrong/core>typescript` | `npm:@typescript/typescript6@6.0.2` | `pnpm-workspace.yaml` | one TypeScript JS API (R11) |
| override `@typescript/typescript6>@typescript/old` | `npm:typescript@6.0.3` | `pnpm-workspace.yaml` | pins the compiler inside the wrapper (R11) |
| `allowBuilds` `unrs-resolver: false` | — | `pnpm-workspace.yaml` | import-x's resolver install script (R3) |
| `packageExtensions` `nx`, `@nx/js` → `typescript: npm:@typescript/typescript6@6.0.2` | — | `pnpm-workspace.yaml` | Nx resolves imports through TypeScript's JS API (R3) |

Installed in Phase 1: `@nx/eslint-plugin`, `eslint-plugin-import-x`, the `allowBuilds` entry, and the two
`packageExtensions`. Installed in Phase 3: `@nx/devkit` in `tools-test-e2e` and `federation-core` in
`tools-workspace-generators`. Installed at
the start of the package phase (critique R1-C1): `publint`, `@arethetypeswrong/cli`, `@microsoft/api-extractor`, the
override, and `@nx/js`.

All versions are older than two weeks except where pnpm's minimum release age already allows them; T001 confirms
the install passes with no `minimumReleaseAgeExclude` additions.
