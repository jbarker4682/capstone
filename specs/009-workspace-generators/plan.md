# Implementation Plan: Workspace generators for apps, libs, and packages

**Branch**: `009-workspace-generators` | **Date**: 2026-10-23 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/009-workspace-generators/spec.md`

## Summary

Add four generators to `tools-workspace-generators` (`create-web-app`, `create-platform-app`, `create-library`,
`create-package`), one folder each with shared logic in `src/shared/`, producing the layout decided in
conversation: `apps/web/ui/<name>`, `apps/platform/<name>`, `libs/{web,platform,runtime-agnostic}/<group>/<name>`,
`libs/web/pages/<name>`, `packages/<name>`. Every project gets `scope:*`, `type:*`, and `runtime:*` tags, and
`tools-lint` enforces the allowed directions and project cycles with `@nx/enforce-module-boundaries`, driven by one
rule table that can grow new layers, and file-level cycles with `import-x/no-cycle`. Web apps are thin federated
micro-frontends registered in the host's local registry, each wrapping a one-to-one page library that holds the
app's features; their e2e projects use build, deploy, and serve steps moved from `host-e2e` into
`tools-test-e2e`. Platform apps are Node services with no third-party runtime dependencies with validated configuration, structured logging through a new `libs/platform/shared/logging`,
a health check, and graceful shutdown. Packages (`@jrb-capstone/*`) are self-contained and MIT licensed, built by a
new `build package` mode in `tools-build` into their own `dist/`, consumed from that built output, checked
(publint, type resolution, API report on the workspace's single TypeScript 6 JS API), and released as a dry run with
`nx release` using `@nx/js` version actions re-exported by `tools-deploy`; the dry-run publish packs locally and
never contacts a registry. Three ADRs and a constitution amendment record the
decisions. Research: [research.md](./research.md).

## Technical Context

**Language/Version**: TypeScript 7 (catalog `7.x`), strict, ESM; Node ≥ 22.18; React 19.3.1 for web templates

**Primary Dependencies**: `@nx/devkit` 23.2.1 (generators, existing); new, approval required (research R15):
`@nx/eslint-plugin` 23.2.1 and `eslint-plugin-import-x` 4.17.1 (`tools-lint`), `publint` 0.3.25, `@arethetypeswrong/cli` 0.18.5,
`@microsoft/api-extractor` 7.59.4 (`tools-build`, its TypeScript overridden to TypeScript 6), `@nx/js` 23.2.1
(`tools-deploy`), `@nx/devkit` 23.2.1 (`tools-test-e2e`) and `federation-core` (`tools-workspace-generators`)
(Phase 3, constitution 2.1.0)

**Storage**: files: templates, `apps/web/ui/host/app/registry/local.json`, `e2e.deploy.json`, API reports

**Testing**: generator unit tests on an in-memory tree (`@nx/devkit/testing`); rule-table unit tests; boundary
fixtures linted in tests; e2e for generated web and platform apps and the moved `host-e2e`; the quickstart's
generate-and-run checks ([quickstart.md](./quickstart.md))

**Target Platform**: developer machines and CI running `pnpm nx`; generated apps target browsers (ES2022) and
Node 22

**Project Type**: Nx local generators plus tool changes (`tools-lint`, `tools-build`, `tools-deploy`,
`tools-test-e2e`, `tools-test-common`), one new runtime library, workspace config

**Performance Goals**: generation < 1 minute excluding install (SC-003); lint time per project not noticeably
changed by the boundary rule (graph read from the Nx cache) and `import-x/no-cycle` (its lint time on the real
repository is measured in spike T001(a))

**Constraints**: no Nx inference plugins (only the ESLint rule package); no root dependencies; tools only
through bins and interfaces; app builds under `dist/{projectRoot}`, package builds under `{projectRoot}/dist`;
one TypeScript for compiling (7) and one for tool JS APIs (6); packages never publish for real; generated starters pass every target with zero edits

**Scale/Scope**: 4 generators (the web app generator also writes a page) + shared refactor; 16 existing projects
retagged; 5 tool projects changed; 1 new library; `nx.json`, `pnpm-workspace.yaml`, constitution, `AGENTS.md`; 3 ADRs

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Check | Result |
|---|---|---|
| I. Monorepo Discipline | New paths are under `apps/`, `libs/`, `packages/` with matching globs (FR-026); entry-point imports only. `@nx/eslint-plugin` and `@nx/js` are used as libraries only (nothing in `nx.json` `plugins`, no executors, asserted after install); `@nx/js` also comes with `@nx/eslint-plugin` in `tools-lint` as its dependency; the R13 amendment is committed in Phase 1 before either is installed; the 2.1.0 amendment (ADR 0028) allows any `@nx/*` library in `tools/*`, so `tools-test-e2e` uses `@nx/devkit`'s project graph (R7); the 2.1.1 PATCH renames the library family `shared` to `runtime-agnostic` and 2.1.2 moves pages to `libs/web/pages/<name>` (owner, 2026-10-27) | Pass, with amendments (R13, 2.1.0, 2.1.1, 2.1.2) |
| II. Tooling Through Tool Projects | The rule lives in `tools-lint`; package build and checks in `tools-build`; release in `tools-deploy`; e2e steps in `tools-test-e2e`; consumers declare only tools. Tools may import `scope:shared` non-browser libraries and packages (`tools-deploy` → `federation-core`); runtime source never imports a tool, config and test files may (FR-023). Package builds go to `{projectRoot}/dist` and the e2e test CDN to `dist/reports/{projectRoot}/cdn` (already used by `host-e2e`); the R13 amendment widens the output rule (constitution Principle II) for both | Pass, with amendment (R13) |
| III. Test-Backed Changes | Every generator, the rule table, the logging library, the platform starter, the e2e bins, and the package tooling have tests; generated starters ship with passing tests | Pass |
| IV. Strict, Minimal TypeScript | Templates strict, named exports, relative self-imports; config files keep tool-required default exports (as today) | Pass |
| V. Accessible UI & Bounded AI | Web starter uses the design system, jsx-a11y strict, axe in unit and e2e; no AI or external service; nothing sent outside (release is a dry run) | Pass |
| Tech & Dependency Constraints | New dependencies, `nx.json`, `pnpm-workspace.yaml`, and tool interface changes listed for approval (R15 and below) | Pass, pending approval |
| Development Workflow | Phased, single concern per phase; spikes first; any failing target stops | Pass |
| Governance | Constitution 1.7.0 → 2.0.0 (MAJOR: Principles I and II redefined), then 2.0.0 → 2.1.0 (MINOR: Nx libraries in tools; owner, 2026-10-26), then 2.1.0 → 2.1.1 (PATCH: library family `runtime-agnostic`) and 2.1.1 → 2.1.2 (PATCH: pages at `libs/web/pages/<name>`; owner, 2026-10-27), each via `/speckit-constitution`, Sync Impact Report, owner approval | Pass |

**Post-design re-check**: the contracts add no new principle concern. Packages' license (MIT) differs from the
repository's (`UNLICENSED`); the constitution says nothing on licensing today, and the amendment states it.

### Approvals this plan asks for

- Dependencies (R15).
- `nx.json`: Phase 1: `lint` inputs `^packageJson`, `e2e` `parallelism: false`. Package phase: `^build` in
  `typecheck`, `typecheck-unit`, `unit`, `typecheck-functional`, `functional`, `typecheck-e2e`, `build`, `e2e`
  `dependsOn` (as T045); `release` block; `package-check` target defaults.
- `pnpm-workspace.yaml`: globs `apps/platform/*/*` and `libs/*/*/*`, which also covers `libs/web/pages/<name>` (the
  `apps/platform/*` glob is replaced); override `"@microsoft/api-extractor>typescript"` and `"@arethetypeswrong/core>typescript"`: `"npm:@typescript/typescript6@6.0.2"`, with the compiler pinned at `typescript@6.0.3` (R11),
  added in the package phase; Phase 1: `allowBuilds` `unrs-resolver: false` and `packageExtensions` giving `nx`
  and `@nx/js` TypeScript 6 (R3).
- Tool interfaces: `tools-lint` (boundary rule and `import-x/no-cycle` on by default; scope constraints generated
  from the workspace's tags at config load; new export `tools-lint/boundaries` with the family → layers table, which
  `tools-workspace-generators` imports, moving `tools-lint` to its dependencies), `tools-build` (`build package`, `check-package`),
  `tools-deploy` (`publish-package`, re-exported `@nx/js` version actions), `tools-test-e2e` (`e2e-fixtures`, `e2e-deploy`, `cdn`
  option), `tools-test-common` (`cdnDir`).
- Deleting `apps/web/ui/host/e2e/scripts/` (moved into `tools-test-e2e`).
- Constitution amendment (R13), `AGENTS.md` §1 and §4.

### Spec corrections made during planning

- FR-015 and FR-022: the platform family has a `util` layer (cross-cutting helpers such as logging), which every
  platform layer may import.
- FR-023: tools may import `scope:shared` non-browser libraries and packages, never a domain's libraries; runtime
  source may not import tools (the earlier "tools import only tools" contradicted `tools-deploy` →
  `federation-core`).
- FR-018, FR-027, FR-028 (owner, 2026-10-23): packages build into `{projectRoot}/dist`; ADR 0011 is partly
  superseded and ADR 0003 refined; the plugin rule forbids inference and CLI wrapping, not Nx packages as
  libraries.
- Critique round 1 (owner, 2026-10-24): web apps wrap a one-to-one page library (`libs/web/ui/pages/<name>`,
  FR-007a, FR-022, R6), feature libraries still never import each other, and file-level cycles fail lint (R3);
  FR-001 lets `create-tooling-project` gain its tags and drops "manifest writing" from the shared helpers; FR-016
  requires functional tests for web `feature` and `ui` only; FR-022 states that every dimension must allow an
  import and that e2e is not runtime-constrained (round 3 constrained tools); SC-001 and SC-004 cover pages, packages, and file
  cycles; the platform starter is one app whose layers move into libraries later (not a thin composition root).
- Critique round 3 (owner, 2026-10-24): FR-014 reserves the web group `ui`; FR-022 constrains tools by runtime (only
  e2e is exempt); FR-022a requires scope rules to cover every scope in the workspace without a table edit and the
  generators to read layers from the rules' source; FR-022b states that layer rules apply between projects only.

## Project Structure

### Documentation (this feature)

```text
specs/009-workspace-generators/
├── spec.md
├── handoff.md
├── plan.md              # this file
├── research.md          # R1–R15
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── generator-options.md
│   ├── generated-projects.md
│   ├── boundary-rules.md
│   ├── e2e-tooling.md
│   └── package-tooling.md
├── checklists/requirements.md
├── critique.md          # /review-critique (owner-started)
└── tasks.md             # /speckit-tasks
```

### Source Code (repository root)

```text
tools/workspace/generators/
├── generators.json                      # + 4 generators
├── README.md                            # new: generators, options, layout, tags (FR-030)
└── src/
    ├── shared/{names,paths,tags,install,workspace-globs}.ts + *.unit.ts (incl. install.unit.ts)
    ├── create-tooling-project/          # uses shared helpers; adds scope/runtime tags
    ├── create-web-app/{generator.ts,schema.json,schema.d.ts,generator.unit.ts,files/,files-page/,files-e2e/}
    ├── create-platform-app/{…,files/,files-e2e/}
    ├── create-library/{…,files/,files-web/}
    └── create-package/{…,files/}

tools/lint/src/
├── boundaries/{rules.ts,constraints.ts}  # rule table → depConstraints (FR-022a) + *.unit.ts
├── boundaries/fixtures/                  # tagged mini-projects linted in tests
└── configs/create-config.ts             # boundary rule and import-x/no-cycle on by default; file scoping

tools/build/src/{package.ts,check-package.ts} + bin/check-package.js   # build package, check-package
tools/deploy/src/{publish-package.ts (dry run = pnpm pack),release/version-actions.cjs (re-exports @nx/js)} + bin/publish-package.js
tools/test/e2e/src/{fixtures.ts,deploy.ts} + bin/{e2e-fixtures,e2e-deploy}.js; src/config.ts (+ cdn)
tools/test/common/src/reports.ts         # + cdnDir()

libs/platform/shared/logging/            # new, generated by create-library (R9)

apps/web/ui/host/e2e/
├── e2e.deploy.json                      # new
├── playwright.config.ts                 # createE2EConfig({ cdn: {} })
└── scripts/                             # deleted (moved, R7)

every existing package.json             # tags in the new scheme (R5)
nx.json, pnpm-workspace.yaml
.specify/memory/constitution.md          # 2.1.2
AGENTS.md                                # §1, §4
docs/adrs/records/workspace-and-boundaries/{0025,0026,0027}-*.md, status lines of 0003, 0011, 0024, README.md index
docs/tooling/README.md                   # generators, boundaries, package tooling
```

**Structure Decision**: generators stay in `tools-workspace-generators`, one folder each; every capability the
generated projects need is added to the existing tool that owns it (lint, build, deploy, e2e), so generated
projects only call tool bins. The logging library is the first project generated in the new layout and the
dogfood for `create-library`.

### Phase outline (for `/speckit-tasks`)

1. Setup: spikes (T001 a–c: R3, R11, R12); constitution 2.0.0 and `AGENTS.md` before any Nx package is installed;
   lint dependencies, globs, `nx.json` (lint inputs, e2e parallelism).
2. Foundation: shared generator helpers; tag scheme on existing projects.
3. US1 web app: e2e tooling move (R7), `create-web-app` with its page, host registration.
4. US2 libraries: `create-library`.
5. US3 boundaries: rule table, `tools-lint` integration, lint passes everywhere.
6. US4 platform app: logging library (generated), `create-platform-app`.
7. US5 packages: package dependencies, override, `^build`, `package-check` defaults; `build package`,
   `check-package`, release dry run, `create-package`.
8. US6 records and docs: ADRs 0025–0027, 0024 status, tooling docs, generators README.
9. Polish: rename the library family `shared` to `runtime-agnostic` (constitution 2.1.1); move pages to
   `libs/web/pages/<name>` (constitution 2.1.2); #13 comment; generate every kind in a fresh scratch copy and run all targets (FR-029); full
   verification.

## Complexity Tracking

| Item | Why Needed | Simpler Alternative Rejected Because |
|---|---|---|
| `@nx/eslint-plugin` pulls `@nx/js` as a lint-time dependency | The owner chose Nx's boundary rule; it reads the same project graph and tags Nx already has | `eslint-plugin-boundaries` keeps a second, path-based map of the layout (fallback only if spike R3 fails) |
| `packageExtensions` giving `nx` and `@nx/js` TypeScript 6 | The boundary rule resolves imports through TypeScript's JS API, which TypeScript 7 lacks | R3's fallback, `eslint-plugin-boundaries` plus a graph cycle check, rewrites the rule layer (R3) |
| Packages consumed from built output (`^build` before consumers' typecheck and tests) | Owner decision: in-repo consumers see exactly what outside consumers get | Consuming source would hide packaging defects until publish |
| `@nx/js` version actions re-exported from `tools-deploy` | `nx release` needs version actions; root dependencies are limited to `nx` and `typescript` | `@nx/js` at the root breaks the root rule; a `git log` based release bin is the fallback (R12) |
| `tools/deploy/src/release/version-actions.cjs` is CommonJS (Principle IV: ESM only) | Nx loads the file named in `release.version.versionActions`; `@nx/js` is CommonJS, and an ES-module re-export hands Nx the whole `module.exports` object as `default` (spike T001 c) | An ES-module re-export fails at run time, and a typed default import fails typecheck (R12) |
| pnpm override pinning API Extractor's TypeScript to 6 | Owner: one TypeScript JS API in the workspace; TypeScript 7 has none | API Extractor's bundled 5.9.3 adds a third TypeScript (R11) |
| `e2e` `parallelism: false` | Two e2e suites serve CDNs on fixed ports | Generator-assigned ports work but add bookkeeping, and parallel Chromium suites compete for CPU |
| Output rule widened twice (packages `{projectRoot}/dist`, test CDN `dist/reports/{projectRoot}/cdn`) | npm convention for packages; the CDN sits beside Playwright's `e2e/` folder because Playwright empties that folder at start | One output root for packages needed `publishConfig.linkDirectory` and a non-standard layout; the CDN inside `e2e/` is deleted by Playwright |
| A page library per web app | Owner: features combine inside the page; the app stays a thin lifecycle wrapper | Feature → feature library imports let features chain across projects; apps composing features directly put screen structure in the app |
