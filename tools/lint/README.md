# tools-lint

ESLint for every project: one flat config with the module boundaries, import cycles, runtime globals and
complexity limits, run by each project's `lint` target; and typescript-eslint's type-aware rules, run inside each
project's `typecheck` target. Projects call this tool's bins and config, and never import ESLint or its plugins
themselves ([ADR 0004](../../docs/adr/0004-tooling-through-tool-projects.md)). It is tooling only: nothing here
reaches an app's runtime output.

## Bins

| Bin | Run by | What it does |
|---|---|---|
| `eslint` | each project's `lint` (`eslint .`) | ESLint's own CLI, with the project's `eslint.config.ts` (`createESLintConfig()`) |
| `eslint-typed` | each project's `typecheck` (`tsc -p tsconfig.json --pretty false && eslint-typed`) | ESLint with `src/configs/typed.eslint.config.ts` on the project folder: the type-aware rules only ([ADR 0080](../../docs/adr/0080-code-analysis-next-to-greptile.md)) |

knip has no bin here: only this project's own `knip` script runs it (below).

Both pass any further arguments on to ESLint, such as `--prune-suppressions`.

## `createESLintConfig(options)`

The `tools-lint` export a project's `eslint.config.ts` default-exports. In order:

- ESLint's and typescript-eslint's `recommended` rules, with a `_` prefix marking an intentionally unused name;
- the globals of the project's `runtime:*` tag, and on runtime source the other runtimes' globals forbidden by name
  ([ADR 0030](../../docs/adr/0030-runtime-tag-declares-environment.md));
- the complexity limits on production and tooling code (`COMPLEXITY_LIMITS`, `src/configs/complexity-limits.ts`):
  complexity 15, blocks nested at most 3 deep, at most 4 parameters, at most 3 nested callbacks; test files
  (`TEST_FILES`, `src/configs/test-files.ts`) keep the rules they had;
- the module boundaries between projects (`@nx/enforce-module-boundaries`, the rule table in `src/boundaries/`) and
  no import cycles between files (`import-x/no-cycle`)
  ([ADR 0026](../../docs/adr/0026-module-boundaries.md));
- `jsxA11y: 'recommended' | 'strict'` adds jsx-a11y's rules for `.jsx` and `.tsx`; `ignores` and `overrides` extend
  the config.

`tools-lint/boundaries` exports the layer table (`FAMILY_LAYERS`) that the boundary rules and the generators read.

## Type-aware rules (`eslint-typed`)

`createTypedConfig` (`src/configs/typed-config.ts`) takes only the type-aware rules of typescript-eslint's
`recommendedTypeCheckedOnly`, the ones its `disableTypeChecked` lists, so no rule runs twice. Type information comes
from the project service: each file uses its nearest `tsconfig.json`, the one `typecheck` compiles, so a production
file in no tsconfig fails with the parser's message. Tests, configs (`*.config.ts`), declarations, `bin/`, `dist/`
and `.out-tsc/` are never type-checked. `tsc` is TypeScript 7, which has no JavaScript API, so typescript-eslint
builds its own program with TypeScript 6; dependencies' compiled `.d.ts` are what the two share.

## Suppressions

The findings that existed when these rules came in are recorded, not fixed (owner, 2026-11-19); #258 fixes them.

- `eslint-suppressions.json`: a project's `lint` findings, read by `eslint` from the project folder.
- `eslint-typed-suppressions.json`: its type-aware findings. A project without one reads
  `src/configs/no-typed-suppressions.json` (`{}`), since ESLint refuses a named file that does not exist and, given
  no name, would read lint's file (`typedSuppressionsLocation`, `src/configs/typed-suppressions.ts`).
- A fixed finding fails the target until it is pruned in the same change:
  `pnpm nx run <project>:lint --skip-nx-cache -- --prune-suppressions`, or the same with `typecheck`.
- Recording new ones needs the owner's decision: `-- --suppress-rule=<rule>` (lint) or `-- --suppress-all`
  (typecheck) writes the project's own file.

## Dead code (knip)

`pnpm nx run tools-lint:knip` runs knip 6.46.1 from the repo root with `knip.json` over every workspace: files,
exports, types and dependencies nothing reaches. CI runs it on every `verify` after the lint-to-functional step, over
the whole workspace, since a change in one project can leave another's export unused; the target is never cached
(`"cache": false` in this `package.json`) for the same reason ([ADR 0080](../../docs/adr/0080-code-analysis-next-to-greptile.md)).

`knip.json` holds two kinds of settings, told apart by their form:

- **Layout rules** (globs and plugin settings): where knip cannot see how our projects start or what they use.
  - Vitest, ESLint and Playwright come to a project only through the tools-* projects, so their plugins are on for
    every workspace (`"vitest": true`, `"eslint": true`); Playwright's configs are entries but not loaded, since the
    e2e ones need a running database (`"config": []`).
  - Entries knip has no plugin for: `build.config.ts` (read by `tools-build`), `src/main.*` (each app's build entry),
    unit tests run by `node --test`, the type tests in `tests/types/` (compiled by `typecheck-functional`),
    every fixture source (each a sample a tool builds or runs; fixtures are not workspaces, so their imports are
    their parent's dependencies) and `tools-deploy`'s `version-actions.cjs` (named in `nx.json`'s `release`).
  - `ignoreDependencies`: the Vitest coverage provider and `jsdom`, which `tools-test-isolated` installs for every
    config; `@arethetypeswrong/cli` and `@lhci/cli`, whose bins `tools-build` and `tools-test-e2e` run by path.
  - `ignoreIssues` globs: exports a runtime reads by name, not an import (`config` in `build.config.ts`, an app's
    `mount` and `unmount`, the Lambda `handler`), and exports of fixtures.
  - `ignore`: Nx's agent skills (`.agents/skills`, `.github/skills`, installed by Nx) and `specs/` (records).
- **Recorded findings** (`ignoreIssues` entries with an exact file path): what knip found on 2026-11-19, one entry per
  file and issue type, recorded rather than fixed like the lint suppressions (owner, 2026-11-19). #258 lists each
  name and fixes them; a fixed file's entry is removed in the same change (knip reports an entry that matches
  nothing as a configuration hint).

## Own tests

`pnpm nx run tools-lint:unit` (`node --test`, `src/**/tests/*.unit.ts`): the boundary table and constraints, which
files the limits and the type-aware rules cover (through ESLint's own `calculateConfigForFile`), that only
type-aware rules run in `typecheck` and none in `lint`, and which suppressions file `eslint-typed` reads.
`tools-lint` has no `lint` target of its own; its `typecheck` runs `node bin/eslint-typed.js`. The `unit` script runs
from the repo root with Node's coverage on and writes `dist/reports/tools/lint/unit/coverage/lcov.info`, each file
named from the repo root ([ADR 0080](../../docs/adr/0080-code-analysis-next-to-greptile.md)); the tests take their
project folder from their own location (`PROJECT_DIR`), not from the folder they run in.

## Competencies

Rows in [docs/competencies.md](../../docs/competencies.md); diagrams: the overview in that file (this project has no
diagram of its own yet, #14).

- Implemented:
  - Enforced module boundaries and layers: Built. Row: the same name in
    [1. System design and architecture](../../docs/competencies.md#1-system-design-and-architecture).
  - Complexity limits in lint and type-aware rules in typecheck, on production and tooling code: Built (#255 commit
    1, [ADR 0080](../../docs/adr/0080-code-analysis-next-to-greptile.md)). Row: the same name in
    [1. System design and architecture](../../docs/competencies.md#1-system-design-and-architecture).
  - Code coverage from its own unit run (LCOV): Built (#255 commit 2). Row: "Code coverage from every unit and
    functional run (LCOV)" in [10. Testing](../../docs/competencies.md#10-testing).
  - Dead-code checks with knip on every CI run: Built (#255 commit 3). Row: "Unused files, exports and dependencies
    found on every CI run (knip)" in
    [1. System design and architecture](../../docs/competencies.md#1-system-design-and-architecture).
- Planned:
  - The recorded suppressions and knip findings fixed, then the shared empty file and its fallback removed: Later,
    #258.

## Terms

- **ESLint, lint, cyclomatic complexity, type-aware rules, project service, suppressions file, LCOV, knip, dead
  code:** see the [glossary](../../docs/glossary.md).
- **Entry (knip):** a file a tool or runtime starts from; knip follows imports from the entries and reports what no
  entry reaches. **Workspace (pnpm):** a project folder `pnpm-workspace.yaml` lists. **Plugin (knip):** knip's
  knowledge of one tool's config files and entries. **Fixture:** a sample project or file a test hands to the tool
  under test.
- **Module Federation, Lambda:** see the [glossary](../../docs/glossary.md).
- **Flat config:** ESLint's config format: an array of objects, each with the files it applies to and its rules.
- **Bin:** a command a package puts in `node_modules/.bin` for the projects that depend on it.
- **Production and tooling code:** a project's code outside its tests (`TEST_FILES`).
- **Prune:** `--prune-suppressions`, which removes recorded entries whose violations are gone.
- More terms: [docs/glossary.md](../../docs/glossary.md).
