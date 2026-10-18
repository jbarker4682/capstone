# Implementation Plan: Finish tools-build

**Branch**: `005-finish-tools-build` | **Date**: 2026-10-17 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/005-finish-tools-build/spec.md`

## Summary

Turn the `tools/build` skeleton into the workspace's app build tool: a `build <web|node>` bin that
drives Vite 8 (Rolldown bundler, Oxc strip-only transform, no plugins) through its JS API.
`web` emits a JavaScript-only micro-frontend (`main.js` with `mount`/`unmount` + named lazy chunks);
`node` emits a runnable entry with workspace libraries bundled from source, third-party packages
external, and a production-dependency manifest. Guards reject CSS imports, oversized assets,
undeclared packages, and built-ins in web builds; the output folder is deleted before each build.
Samples (web + test shell, REST/MCP service, stubbed-AI platform process, sample library) live
inside the tool and are proven by the tool's e2e suite. Spike: every scenario passed. See
[research.md](./research.md).

## Technical Context

**Language/Version**: TypeScript 7.0.2, ESM, Node ≥ 22.18

**Primary Dependencies**: `vite` 8.3.4 (already in the workspace). Sample-only dev dependencies:
`react`/`react-dom` 19.3.1, `zod` 4.6.5, `@modelcontextprotocol/sdk` 1.32.1 (new), linked
`sample-lib`. **Approval required** (research R11).

**Storage**: N/A

**Testing**: unit via `tools-test-isolated` (pure logic); e2e via `tools-test-e2e` (browser shell,
API, spawned processes against real build output)

**Target Platform**: browsers (ES2022 modules) for `web`; Node 22 for `node`

**Project Type**: workspace tooling package

**Performance Goals**: each sample builds in < 5 s; tool e2e suite < 60 s

**Constraints**: strip-only transform; JavaScript-only web output; consumers declare only
`tools-build`; tooling-only rule (nothing from the tool in build output); no Nx plugins

**Scale/Scope**: 1 tool finished; `nx.json` build outputs + `tool-build` input; catalog additions;
`tools-test-isolated` switches `vite` to `catalog:`

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Pre-design | Post-design | Notes |
|---|---|---|---|
| I. Monorepo Discipline | PASS | PASS | Samples inside the tool, outside workspace globs (confirm no Nx projects) |
| II. Tooling Through Tool Projects | PASS | PASS | Consumers declare `tools-build` only; tool holds no runtime code (`defineBuildConfig` is build-time); output path follows `dist/{projectRoot}` |
| III. Test-Backed Changes | PASS | PASS | Unit tests for logic; e2e against real output for every story |
| IV. Strict, Minimal TypeScript | PASS | PASS | Named `config` export (no default); strip-only matches `erasableSyntaxOnly` |
| V. Accessible UI & Bounded AI | PASS | PASS | Platform sample calls the model only through an interface backed by a stub; no network |
| Tech & dependency constraints | PASS | PASS | Catalog/`nx.json`/dependency changes listed for approval (R10, R11) |

## Project Structure

### Documentation (this feature)

```text
specs/005-finish-tools-build/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── build-cli.md
│   ├── micro-frontend.md
│   └── node-app.md
└── tasks.md             # /speckit-tasks
```

### Source Code (repository root)

```text
tools/build/
├── package.json                 # bin build; export . (defineBuildConfig); deps vite; sample devDeps
├── bin/build.js                 # imports ../src/cli.ts
├── src/
│   ├── index.ts                 # defineBuildConfig, BuildConfig
│   ├── cli.ts                   # args → config → clean → bundle → manifest
│   ├── config.ts                # resolve type/config/defaults, validation
│   ├── paths.ts                 # workspace root, dist/{projectRoot}
│   ├── web.ts / node.ts         # Vite option builders
│   ├── plugins/{deps,no-css,assets}.ts
│   ├── manifest.ts              # node production manifest
│   └── *.unit.ts
├── fixtures/
│   ├── sample-lib/              # package.json + src (zod)
│   ├── web/                     # React sample: lazy catalog group, style helper, build.config.ts
│   ├── service/                 # node:http REST + MCP (Streamable HTTP)
│   ├── platform/                # stubbed model client
│   ├── shell/                   # index.html + serve.ts (test shell server)
│   ├── playwright.config.ts
│   └── tests/e2e/*.spec.ts      # web, service, platform, failures
├── tsconfig.e2e.json
└── README.md                    # micro-frontend contract (FR-014)

nx.json                          # build outputs dist/{projectRoot}; tool-build input narrowed
pnpm-workspace.yaml              # catalog: vite, zod, @modelcontextprotocol/sdk
tools/test/isolated/package.json # vite → catalog:
```

**Structure Decision**: One bin, two option builders sharing the guards; samples are fixtures, not
projects.

## Complexity Tracking

| Item | Why Needed | Simpler Alternative Rejected Because |
|---|---|---|
| Custom dependency plugin + manifest writer | Node output must list exact production deps, including those of bundled libraries | Copying the app's `package.json` misses library dependencies and keeps `workspace:` entries |
| `preserveEntrySignatures: 'allow-extension'` | Required by Rolldown for named groups without eager dependency capture | Default grouping pulled shared modules into the lazy group and loaded it eagerly |
| Deploy-simulated e2e (offline install in a temp folder) | Node output is only runnable after installing its manifest | Running in place fails by design |
