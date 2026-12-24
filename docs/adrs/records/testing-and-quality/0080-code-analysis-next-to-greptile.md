# 0080. Code analysis next to Greptile: complexity limits in lint, type-aware rules in typecheck, recorded suppressions, coverage, knip and SonarQube Cloud

- Status: Accepted (2026-11-19: items 1 to 5 built in #255 commit 1, item 6 in commit 2, item 7 in commit 3;
  2026-11-20: item 8 in commit 4, item 9 in commit 5); item 2 amended by
  [0105](../tooling-and-build/0105-editor-source-resolution-via-custom-conditions.md) (`eslint-typed` reads `./tsconfig.lib.json`);
  item 8 amended by
  [0084](../cloud-and-delivery/0084-split-ci-sonar-gate-and-verified-merges.md) (Sonar's gate decides verify and deploys),
  [0085](0085-coverage-counts-code-with-logic.md) (coverage exclusions) and
  [0101](0101-duplication-leaves-out-generated-migrations.md) (duplication exclusions)
- Date: 2026-11-19
- Source: #255; its plan `docs/issues/255-code-analysis-sonarqube/reviews/plan/04-claude.md` and the amendment
  `07-claude.md`, agreed by Gemini (`05-gemini.md`, `08-gemini.md`); the owner's decisions in `03-owner.md` and in
  Claude Code's chat on 2026-11-19 (those turn files date them 2026-11-20, the UTC date); the measurements in
  `04-claude.md` P1 and P2

## Terms

- **ESLint, lint, cyclomatic complexity, type-aware rules, project service, suppressions file, Nx, affected,
  tools project, code coverage, LCOV, knip, dead code, Module Federation, Lambda:** see the
  [glossary](../../../glossary.md).
- **SonarQube Cloud, quality gate, secretless analysis, OIDC, dependency analysis (SCA), IaC JSON sensor, JSONC:**
  see the [glossary](../../../glossary.md).
- **Project code:** anything from this repo or its dependencies that runs: scripts, tests, package install scripts.
- **LOC (Sonar):** lines of code, neither blank nor comment; the Free plan caps a private organization at 50k, and
  test code does not count.
- **MCP server, OAuth scope, user token (Sonar), plugin variable, workspace plugin:** see the
  [glossary](../../../glossary.md).
- **Entry (knip):** a file a tool or runtime starts from; knip follows imports from the entries and reports what no
  entry reaches. **Plugin (knip):** knip's knowledge of one tool's config files and entries. **Fixture:** a sample
  project or file a test hands to the tool under test.
- **V8 coverage:** coverage counted by Node's and Chromium's JavaScript engine while the tests run, with no
  rewriting of the code.
- **Cache outputs (Nx):** the folders Nx stores with a task's result and puts back when it reuses that result.
- **`typecheck` target:** each project's `tsc -p tsconfig.json` run over its production and tooling code; `build`
  waits for it. `typecheck-unit`, `typecheck-functional` and `typecheck-e2e` check the test code.
- **Production and tooling code:** a project's code outside its tests: not `tests/`, `*.unit.*`, `*.test.*`,
  `*.spec.*`, `fixtures/` or `live/` (`TEST_FILES`, `tools/lint/src/configs/test-files.ts`).
- **Prune:** ESLint's `--prune-suppressions`, which removes recorded entries whose violations are gone.
- **TypeScript 7 (native compiler):** the Go port of the TypeScript compiler that `tsc` runs here (7.0.2); it has no
  JavaScript API, so tools that need one (typescript-eslint) use TypeScript 6.

## Context

#255 asks for repeatable code checks next to Greptile's pull request review. `lint` had no complexity limits and no
type information: typescript-eslint's `recommended` rules only. Measured on 2026-11-19 with each limit at 0, so every
function reported its score: 21 functions over complexity 15, 7 blocks nested deeper than 3, 24 functions with more
than 4 parameters and 2 callback chains deeper than 3, in production and tooling code. With type information on every
file, the type-aware rules found 294 findings and ESLint's own time went from 23.5 s to 164.5 s over all projects; on
production and tooling code alone, 53. The owner decided (`03-owner.md`): the type-aware rules run only on production
and tooling code, inside the existing `typecheck` target, through the project service; the complexity limits stay in
`lint` and skip tests too; existing findings are recorded with a Backlog issue to fix them after the remaining 12-1
blockers.

## Decision

1. **Complexity limits in `lint`, production and tooling code only.** `complexity` 15, `max-depth` 3, `max-params` 4
   and `max-nested-callbacks` 3, as errors (`COMPLEXITY_LIMITS`, `tools/lint/src/configs/complexity-limits.ts`), in
   `createESLintConfig` with `TEST_FILES` ignored (`create-eslint-config.ts` 162). ESLint's defaults are 20, 4, 3 and 10;
   these sit where today's long tail starts, so only the outliers are flagged.
2. **Type-aware rules inside `typecheck`, through the project service.** Every project with a `typecheck` script, and
   the six generator templates that write one, runs `tsc -p tsconfig.json --pretty false && eslint-typed`
   (`tools-lint` itself: `node bin/eslint-typed.js`). The bin (`tools/lint/bin/eslint-typed.js`) runs ESLint with
   `createTypedConfig` (`tools/lint/src/configs/typed-config.ts`): typescript-eslint's `base` config for its parser and
   plugin, and only the type-aware rules of `recommendedTypeCheckedOnly`, the ones typescript-eslint's
   `disableTypeChecked` lists; its `eslint-recommended` block's core rules stay in `lint`. `projectService: true`, with
   `tsconfigRootDir` the project folder, gives each file the type information of its nearest `tsconfig.json`, the one
   `typecheck` compiles. Tests, configs, declarations, bins and build output are skipped (`TEST_FILES`, `NOT_TYPED`).
   `lint` gets no type information, and the test type checks stay `tsc` only.
3. **No compiler shared between `tsc` and ESLint.** `tsc` is TypeScript 7.0.2, the native compiler, with no JavaScript
   API; typescript-eslint needs TypeScript 6's (`@typescript/typescript6` 6.0.2). What is reused is each dependency's
   compiled `.d.ts`: `typecheck` already waits for `^typecheck`, and a project's program loads its workspace
   dependencies from their `.out-tsc`. A `.tsbuildinfo` holds file names, hashes, the import graph and options, no
   type information to hand over.
4. **Existing findings recorded with ESLint's bulk suppressions; #258 fixes them.** Each project with findings keeps
   `eslint-suppressions.json` (`lint`, 54 findings in 16 projects) and `eslint-typed-suppressions.json` (`typecheck`,
   54 in 11 projects, `tools-lint`'s own included). Two files, because ESLint exits 2 on unused suppressions and `lint`
   never runs the type-aware rules. ESLint refuses a named suppressions file that does not exist (`lib/cli.js`
   406-413), so a project with no type-aware findings reads `tools-lint`'s one empty file,
   `no-typed-suppressions.json`, instead of keeping its own; record and prune runs always write the project's own file
   (`typedSuppressionsLocation`, `tools/lint/src/configs/typed-suppressions.ts`; owner, 2026-11-19). A fixed finding
   fails its target until the file is pruned in the same change; nothing passes
   `--pass-on-unpruned-suppressions`. AGENTS.md section 4 names this as the one recorded exception to its
   `eslint-disable` rule. #258 holds the counts per project and rule, is queued after the remaining 12-1 blockers,
   and, once the last suppression of both kinds is fixed, removes the shared file, the fallback, the bin's
   `--suppressions-location` and this exception.
5. **Cache inputs.** `nx.json`: `lint` adds `{projectRoot}/eslint-suppressions.json`; `typecheck` adds `tool-lint`
   and `{projectRoot}/eslint-typed-suppressions.json`. Its dependency `.d.ts` input already covers the types the rules
   read.
6. **Coverage from every unit and functional run, as LCOV named from the repo root.** `tools-test-isolated`'s unit
   and functional configs turn on `@vitest/coverage-v8` 5.0.5 on every run, in CI and locally (`coverageSettings`,
   `tools/test/isolated/src/shared/coverage-settings.ts`): `src/**/*.{ts,tsx}` without test files or generated sources (#283), written to
   `dist/reports/<project>/<kind>/coverage/lcov.info`, with the LCOV writer's `projectRoot` set to the workspace root
   so each `SF:` path is unique across the repo, as SonarQube Cloud needs for one project per repo. A second run in
   the same target names its own folder (`coverageDir`), since Vitest empties and locks a coverage folder per run.
   `tools-lint` and `tools-test-common`, which test with `node --test`, run from the repo root with Node's coverage and
   its `lcov` reporter. `nx.json` keeps `dist/reports/{projectRoot}/unit` and `.../functional` as the targets' cache
   outputs, so a cached result brings its reports back.
7. **knip over the whole workspace on every CI run; today's findings recorded.** `tools-lint`'s `knip` script runs
   knip 6.46.1 from the repo root with `tools/lint/knip.json`; `ci.yml`'s `verify` runs `pnpm nx run tools-lint:knip`
   after the lint-to-functional step. Not affected-based, and the target is never cached: knip reads every
   workspace, and a change in one project can leave another's export unused. `includeEntryExports` is on, since
   nothing here is published yet (`packages/` is empty): an unused export of an entry file is dead code.
   `knip.json` keeps two kinds of settings apart by form: layout rules (globs and plugin settings) say how our
   projects start and what they use where knip cannot see it (Vitest, ESLint and Playwright arrive through the
   tools-* projects; `build.config.ts`, `node --test` unit files, type tests and fixture sources are entries;
   exports a runtime reads by name, not by import, are not findings); recorded findings are `ignoreIssues` entries
   with an exact file path, one per file and issue type, fixed under #258 like the suppressions of item 4.
8. **SonarQube Cloud on pull requests into `main` and pushes to `main`, secretless, never deciding a gate.** One
   project for the repo (`sonar-project.properties`: organization `capstone-consulting`, project
   `jbarker4682_capstone`; sources and tests `apps,libs,packages,tools`, test code by `TEST_FILES` plus `templates/`;
   each project's own tsconfigs). Dependency analysis reads only the root `pnpm-lock.yaml` (`sonar.sca.npmNoResolve`),
   and tsconfig files stay out of the index, since Sonar's IaC JSON sensor cannot parse their comments, while
   `sonar.typescript.tsconfigPaths` still loads them (#283). Sign-in is Sonar's secretless analysis: `SonarSource/sonarqube-auth-action` trades
   the job's GitHub OIDC token for a Sonar token that lasts 30 minutes, handed to the scan step alone
   (`export-env: false`); no Sonar token is stored in GitHub (owner, 2026-11-20). The job that holds `id-token` runs
   no project code: no `nx`, tests or repo scripts, and its install skips every install script
   (`pnpm install --frozen-lockfile --ignore-scripts`, there so Sonar can resolve each tsconfig's `extends`). Its
   coverage comes from the reports artifact of the job before it, where `pnpm nx run-many -t unit functional` (mostly
   cache) gathers every project's LCOV, since Sonar takes the whole pull request as new code. `ci.yml`: `verify` finds
   the branch's open pull request into `main` (the Free plan analyses no other pull request) and the `sonar` job
   passes its number, branch, base, provider, repository and `sonar.scm.revision`. `deploy.yml`: a `sonar` job beside
   `deploy`, after a passing `verify`, scans `main` with no branch parameter. Sign-in and scan are
   `continue-on-error` with a warning, so neither `verify` nor a deploy depends on Sonar; the quality gate shows as
   Sonar's own check and is not required.
9. **Sonar's hosted MCP server for both agents, read-only** (owner, 2026-11-20). Endpoint
   `https://api.sonarcloud.io/mcp`. Claude Code (`.mcp.json` `sonarqube`, `type: http`): OAuth through `/mcp`, so no
   token is typed or stored by hand, and `oauth.scopes` `mcp:tools:read` keeps out Sonar's two write tools
   (`change_sonar_issue_status`, `change_security_hotspot_status`). It sets no header: an `Authorization` header would
   turn OAuth off, and a `SONARQUBE_ORG` header makes an OAuth request fail, so calls pass
   `organization: capstone-consulting`. Antigravity is not one of Sonar's OAuth clients: its own workspace plugin
   `.agents/plugins/capstone-sonar/` sends `Bearer ${SONAR_USER_TOKEN}`, a plugin variable it asks for in a setup
   dialog, with `SONARQUBE_ORG: capstone-consulting` and `SONARQUBE_READ_ONLY: true`. Its own plugin, not `capstone`:
   a plugin whose variables are not filled in stays off (`agy plugin validate`: "the plugin is off until the user
   fills them in"), which would take `nx-mcp` with it. Changing an issue's or hotspot's status takes it out of the
   quality gate, a decision that stays the owner's, like recording a suppression (item 4).

## Consequences

- Every new function, block and call in production and tooling code is held to the limits and the type-aware rules
  at once; tests keep the rules they had.
- `typecheck` takes longer. Fresh `run-many`, all projects, 2026-11-19: `typecheck` 55.5 s (critical path 37.9 s, 9
  tasks), against 9.9 s (5.5 s) before; `lint` 31.7 s against 34.4 s. `build` and the e2e runs wait for `typecheck`,
  so they wait longer too; the Nx caches skip unchanged projects.
- Coverage costs a little time on every test run: fresh `run-many -t unit functional`, all projects, 2026-11-19:
  2 min 28 s (critical path 1 min 25 s) against 2 min 12 s (1 min 18 s) before; 47 LCOV reports.
  `tools-test-isolated`'s own functional runs point Vitest's `root` at fixture folders, so their reports cover the
  fixture apps, not the tool's `src/` (the PostgreSQL fixture's report is empty).
- knip found, on 2026-11-19: 7 unused dependencies, 144 unused exports and 150 unused types in 116 files, 1 duplicate
  export and 1 `catalog:` reference to a package the catalog does not list (`yaml` in `tools-infra`, which resolves
  only through an override); all recorded, #258. A recorded entry covers its whole file for its issue type, so a new
  unused export in a recorded file goes unreported until #258 removes the entry: coarser than ESLint's counted
  suppressions, since knip has no baseline of its own. knip takes about 4 s.
- The repository is private, so the Free plan's 50k LOC cap applies; on 2026-11-20, about 21.9k lines of production
  and tooling code (neither blank nor comment) against 30.0k in tests, fixtures and templates, which do not count.
  The test classification in `sonar-project.properties` is what keeps the project under the cap.
- A `/verify` run on a branch with a pull request into `main` takes longer: the full unit and functional run, mostly
  from the cache, then the `sonar` job. Sonar's first `main` analysis is the push that merges #255, so #255's own
  pull request analysis is a first look, not a comparison with a baseline.
- The organization setting "Enable secretless analysis for GitHub Actions" is the owner's; until it is on, sign-in
  fails with a warning and nothing else changes.
- Each developer signs in once: Claude Code through `/mcp` (Claude Code keeps and refreshes the token), Antigravity
  with a Sonar user token in the `capstone-sonar` setup dialog. Antigravity's docs do not say where it keeps that
  value, or whether a plugin placed in the repo, not installed with its CLI, gets the dialog; both are checked on its
  first use.
- A TypeScript file in production or tooling code that no `tsconfig.json` includes fails `typecheck` with the
  parser's own message, so a gap in a tsconfig shows.
- A new project from a generator needs no suppressions file.
- One root suppressions file for every project is not possible while ESLint runs in each project's folder: entries
  are keyed by path relative to that folder (`lib/services/suppressions-service.js` 267-270), so `src/index.ts` in
  many projects would share one key, and a prune drops every entry whose file it cannot find from there (117-123).

## Alternatives considered

- **Type-aware rules in `lint`, waiting for `^typecheck`** (the first plan, `01-claude.md` P2 and P4): the owner put
  them in `typecheck` instead.
- **Type information for every file through a `project` list** (`01-claude.md` option A): covers tests, which the
  owner ruled out; 294 findings, and ESLint's time 164.5 s instead of about 66 s.
- **`parserOptions.programs` built from `typecheck`'s compiler:** impossible, TypeScript 7 has no JavaScript API.
- **ESLint's default limits, or complexity 10:** the defaults flag fewer outliers (complexity 20: 10), and
  `max-params` 3 flags 101 functions over all files; complexity 10 flags 67 in production code, most of which would
  be suppressed.
- **Fixing every finding in this change:** a large, behavior-touching diff outside lint configuration.
- **An empty `eslint-typed-suppressions.json` in every project:** the owner chose one shared empty file, so no
  project and no generator template carries an empty one.
- **One suppressions file at the root:** see Consequences.
- **`@vitest/coverage-istanbul`:** the same reports, but it instruments the code first, which is slower.
- **c8 around the test runner:** a second tool outside Vitest's config.
- **Coverage only in CI:** a local run would then not show what CI reports; #255 asks for every run.
- **`@nx/dependency-checks`, depcheck, ts-prune, ts-unused-exports** instead of knip: dependencies only (and the Nx
  rule only where a `build` target exists), unmaintained, or exports only without workspaces (`01-claude.md` P7).
- **knip affected-based, or cached by `tools-lint`'s inputs:** would miss an export left unused by a change elsewhere.
- **Fixing today's knip findings in this change:** removals across most projects; recorded instead, as for item 4.
- **A `SONAR_TOKEN` repository secret** (`01-claude.md` P9): a personal token of up to a year, stored in GitHub; the
  owner chose secretless analysis.
- **SonarQube Cloud's automatic analysis, or automatic configuration:** automatic analysis takes no coverage and
  makes any CI scan of the project fail; automatic configuration ignores `sonar.sources` and `sonar.tests`. Both off
  (owner, 2026-11-20).
- **The scan inside `verify`:** `verify` runs every test; holding `id-token` there would let any test or dependency
  ask for a token.
- **Sonar's MCP server with its write tools:** agents could accept issues or mark false positives, taking them out
  of the gate; the owner chose read-only (2026-11-20).
- **Sonar's server inside the `capstone` plugin** (`01-claude.md` P10): a developer without a Sonar token would lose
  `nx-mcp` too.
