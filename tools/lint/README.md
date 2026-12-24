# tools-lint

ESLint for every project: one flat config with the module boundaries, import cycles, runtime globals, complexity
limits and the standing-rule checks, run by each project's `lint` target; and typescript-eslint's type-aware rules, run
inside each project's `typecheck` target.

- **Decision:** Projects call this tool's bins and config, and never import ESLint or its plugins themselves
  ([ADR 0004](../../docs/adrs/records/tooling-and-build/0004-tooling-through-tool-projects.md)).
- **Tooling only:** It is tooling only: nothing here reaches an app's runtime output.

---

## How it fits together

[View in Mermaid Chart](https://mermaid.ai/d/0cf81c3a-91f6-4bf6-ade1-f946e3fe69bf)

```mermaid
flowchart LR
  subgraph proj["each project"]
    LINT["lint target<br/>eslint ."]
    TC["typecheck target<br/>tsc, then eslint-typed"]
    SUP1["eslint-suppressions.json"]
    SUP2["eslint-typed-suppressions.json"]
  end
  subgraph tl["tools-lint (tools/lint)"]
    CFG["createESLintConfig()<br/>recommended rules, runtime globals,<br/>complexity limits, module boundaries,<br/>no import cycles, optional jsx-a11y"]
    TYPED["createTypedConfig<br/>the type-aware rules only"]
    EMPTY["no-typed-suppressions.json<br/>(shared, empty)"]
    BT["boundary rule table, FAMILY_LAYERS<br/>(src/boundaries/)"]
    KNIP["knip target<br/>knip.json, the whole workspace"]
    LINKS["check-links target<br/>relative Markdown links"]
    ADR["unit target<br/>validateAdrTopics on docs/adrs/"]
  end
  LINT -- "bin eslint,<br/>the project's eslint.config.ts" --> CFG
  TC -- "bin eslint-typed" --> TYPED
  SUP1 --> CFG
  SUP2 --> TYPED
  EMPTY -- "when the project has no file" --> TYPED
  BT --> CFG
  BT -- "tools-lint/boundaries" --> GEN["tools-workspace-generators"]
  CI["pull request gate<br/>(ci.yml)"] --> KNIP
  CI --> ADR
```

---

## Bins

| Bin | Run by | What it does |
|---|---|---|
| `eslint` | each project's `lint` (`eslint .`) | ESLint's own CLI, with the project's `eslint.config.ts` (`createESLintConfig()`) |
| `eslint-typed` | each project's `typecheck` (`tsc -p tsconfig.lib.json --pretty false && eslint-typed`) | ESLint with `src/configs/typed.eslint.config.ts` on the project folder: the type-aware rules only ([ADR 0080](../../docs/adrs/records/testing-and-quality/0080-code-analysis-next-to-greptile.md), amended by [ADR 0105](../../docs/adrs/records/tooling-and-build/0105-editor-source-resolution-via-custom-conditions.md)) |

knip has no bin here: only this project's own `knip` script runs it (below).

Both pass any further arguments on to ESLint, such as `--prune-suppressions`.

---

## `createESLintConfig(options)`

The `tools-lint` export a project's `eslint.config.ts` default-exports (`src/configs/create-eslint-config.ts`). In
order:

- ESLint's and typescript-eslint's `recommended` rules, with a `_` prefix marking an intentionally unused name;
- the globals of the project's `runtime:*` tag, and on runtime source the other runtimes' globals forbidden by name
  ([ADR 0030](../../docs/adrs/records/workspace-and-boundaries/0030-runtime-tag-declares-environment.md));
- the complexity limits on production and tooling code (`COMPLEXITY_LIMITS`, `src/configs/complexity-limits.ts`):
  complexity 15, blocks nested at most 3 deep, at most 4 parameters, at most 3 nested callbacks; test files
  (`TEST_FILES`, `src/configs/test-files.ts`) keep the rules they had;
- the module boundaries between projects (`@nx/enforce-module-boundaries`, the rule table in `src/boundaries/`) and
  no import cycles between files (`import-x/no-cycle`)
  ([ADR 0026](../../docs/adrs/records/workspace-and-boundaries/0026-module-boundaries.md));
- on every linted file, tests included: braces on every block (`curly`), no default export outside `*.config.*` and
  `global-setup.ts` files, no inline ESLint configuration, and no type assertion other than `as const`
  (`@typescript-eslint/consistent-type-assertions` and `no-restricted-syntax`);
- the seven `capstone/*` standing-rule checks, also on every linted file (`CAPSTONE_PLUGIN` and `capstoneRules`,
  `src/standards/plugin.ts`): `upper-case-constants`, `no-filler-suffixes`, `no-cross-project-reexport`,
  `no-refactor-alias`, `interface-hygiene` (`readonly`, which `--fix` adds), `role-layout-and-filename` and
  `no-option-branching`, as the [spec 016 contract](../../specs/016-enforceable-agentic-standards/contracts/enforcement-matrix.md)
  defines them; each gate is listed in the [standing rules](../../docs/ai-workflow/standing-rules.md);
- `jsxA11y: 'recommended' | 'strict'` adds jsx-a11y's rules for `.jsx` and `.tsx`; `ignores` and `overrides` extend
  the config.

`tools-lint/boundaries` exports the layer table (`FAMILY_LAYERS`, `src/boundaries/family-layers.ts`) that the boundary
rules and the generators read.

---

## Type-aware rules (`eslint-typed`)

`createTypedConfig` (`src/configs/typed-config.ts`) takes only the type-aware rules of typescript-eslint's
`recommendedTypeCheckedOnly`, the ones its `disableTypeChecked` lists, so no rule runs twice, plus
`@typescript-eslint/no-deprecated` and `@typescript-eslint/switch-exhaustiveness-check` (a `switch` over a union names
every member, so a new member fails instead of falling into `default`). Type information comes
from `./tsconfig.lib.json`, the check config `typecheck` compiles (rather than the project service, which always loads
the nearest `tsconfig.json`, now the editor config: [ADR 0105](../../docs/adrs/records/tooling-and-build/0105-editor-source-resolution-via-custom-conditions.md)),
so a production file outside `tsconfig.lib.json` fails with the parser's message.

Tests, configs (`*.config.ts`), declarations, `bin/`, `dist/` and `.out-tsc/` are never type-checked. `tsc` is
TypeScript 7, which has no JavaScript API, so typescript-eslint builds its own program with TypeScript 6; dependencies'
compiled `.d.ts` are what the two share.

---

## Suppressions

The findings that existed when these rules came in are recorded, not fixed (owner, 2026-11-19); #258 fixes them. The
spec 016 rules came in the same way: their existing findings are recorded for Batch G code hygiene (#19) and Batch
I's injection fixes (#33), except tools-review's 4 `capstone/no-option-branching` findings (the Anthropic option
imported by `consult/functions/seats-with.ts` and `consult/types.ts`), which go with making Claude a normal reviewer
option in tools-review (#60).

- `eslint-suppressions.json`: a project's `lint` findings, read by `eslint` from the project folder.
- `eslint-typed-suppressions.json`: its type-aware findings. A project without one reads
  `src/configs/no-typed-suppressions.json` (`{}`), since ESLint refuses a named file that does not exist and, given
  no name, would read lint's file (`typedSuppressionsLocation`, `src/configs/typed-suppressions.ts`).
- A fixed finding fails the target until it is pruned in the same change:
  `pnpm nx run <project>:lint --skip-nx-cache -- --prune-suppressions`, or the same with `typecheck`.
- Recording new ones needs the owner's decision: `-- --suppress-rule=<rule>` (lint) or `-- --suppress-all`
  (typecheck) writes the project's own file.

---

## Dead code (knip)

`pnpm nx run tools-lint:knip` runs knip 6.46.1 from the repo root with `knip.json` over every workspace: files,
exports, types and dependencies nothing reaches. CI runs it on every `verify` after the lint-to-functional step, over
the whole workspace, since a change in one project can leave another's export unused; the target is never cached
(`"cache": false` in this `package.json`) for the same reason ([ADR 0080](../../docs/adrs/records/testing-and-quality/0080-code-analysis-next-to-greptile.md)).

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

---

## Docs checks

Two checks keep the docs' links and the ADR folder's layout right. Neither is ESLint; both read Markdown
(`src/docs/`).

- **Relative links (`check-links`).** `pnpm nx run tools-lint:check-links` checks every relative link in the root
  `README.md` and `AGENTS.md`, every Markdown file under `docs/`, `packages/README.md` and each project's `README.md`
  (the projects come from the Nx project graph). With paths after `--`, as in
  `pnpm nx run tools-lint:check-links -- docs/adrs AGENTS.md`, it checks only the Markdown files that are one of them
  or sit under one. A link passes when its target is a file or folder that Git lists and that is on disk, so a link
  into an ignored folder fails. URLs with a scheme, links inside code and anchors are not checked (#111). It prints
  each broken link as `file:line: target`, then the counts, and exits 1 when a link is broken. Nx never caches the
  target.
- **ADR topic layout (`validateAdrTopics`, `src/docs/validate-adr-topics.ts`).** The seven rules of the ADR folder
  ([index](../../docs/adrs/README.md)): its root holds only `README.md`, `0000-template.md`, `records/` and the
  `<topic>-000.md` entry files; every topic folder under `records/` has an entry file, and every entry file has a
  topic folder that holds an ADR; no ADR number is used twice; every ADR is linked from its topic's entry file and
  from the index; and every relative link in the index and the entry files points at a file on disk. The `unit`
  target runs the rules on the workspace's own `docs/adrs/`, and the pull request gate (`ci.yml`) runs
  `tools-lint:unit` in a step of its own, because `nx affected` picks no project for a change to `docs/` alone.

---

## Own tests

`pnpm nx run tools-lint:unit` (`node --test`, `src/**/tests/*.unit.ts`):

- **ESLint configs:** the boundary table and constraints, which files the limits and the type-aware rules cover
  (through ESLint's own `calculateConfigForFile`), that only type-aware rules run in `typecheck` and none in `lint`,
  and which suppressions file `eslint-typed` reads;
- **Docs checks:** the link scanner and each ADR topic rule on generated folders, then the rules on the workspace's
  own `docs/adrs/`;
- **Standing-rule checks:** each `capstone/*` rule's passing and failing cases through ESLint's `RuleTester`
  (`src/standards/rules/tests/`), and that `createESLintConfig()` turns all seven on as errors in source and test
  files (`plugin.unit.ts`);
- **Fitness suites** (`src/standards/tests/`): no name exported by two projects' entry points past the recorded legacy
  collisions (`entry-point-symbols.unit.ts`, TypeScript's compiler API); a dependent reaches each declared entry point
  and no internal file, which `package.json` `exports` refuses for a bare path and the boundary rule for a relative one
  (`deep-imports.unit.ts`); every dependency between projects is on the approved list, and every listed one exists
  (`project-edges.unit.ts`); and each item of the Wave 2 audit BOM either triggers its gate on a seeded fixture or
  names what covers it (`wave-2-bom-recall.unit.ts`). The `unit` target's inputs include every project's
  `package.json` and the source of every library, package and tool, so a change to any of them runs the suites
  again.

`tools-lint` has no `lint` target of its own; its `typecheck` runs `node bin/eslint-typed.js`. The `unit` script runs
from the repo root with Node's coverage on and writes `dist/reports/tools/lint/unit/coverage/lcov.info`, each file
named from the repo root ([ADR 0080](../../docs/adrs/records/testing-and-quality/0080-code-analysis-next-to-greptile.md)); the tests take their
project folder from their own location (`PROJECT_DIR`), not from the folder they run in.

---

## Competencies

What this project does for items of the [competency register](../../docs/competencies.md), which alone holds each
item's status and target. Diagrams: ["How it fits together"](#how-it-fits-together) above and the
[architecture overview](../../docs/competencies.md#architecture-overview-c4-container-level).

### Implemented

- **[Enforced module boundaries and layers](../../docs/competencies.md#enforced-module-boundaries-and-layers):** the
  module boundaries between projects (the rule table in `src/boundaries/`) and no import cycles between files, in
  every project's `lint`.
- **[Complexity limits in lint, type-aware rules in typecheck](../../docs/competencies.md#complexity-limits-in-lint-type-aware-rules-in-typecheck):**
  complexity limits in lint and type-aware rules in typecheck, on production and tooling code (#255,
  [ADR 0080](../../docs/adrs/records/testing-and-quality/0080-code-analysis-next-to-greptile.md)).
- **[Standing rules checked by lint and fitness tests](../../docs/competencies.md#standing-rules-checked-by-lint-and-fitness-tests):**
  the seven `capstone/*` rules in every project's `lint`, and the four fitness suites in this project's `unit` (spec
  016).
- **[Code coverage from every unit and functional run (LCOV)](../../docs/competencies.md#code-coverage-from-every-unit-and-functional-run-lcov):**
  code coverage from its own unit run (LCOV) (#255).
- **[Unused files, exports and dependencies found on every CI run (knip)](../../docs/competencies.md#unused-files-exports-and-dependencies-found-on-every-ci-run-knip):**
  dead-code checks with knip on every CI run (#255).
- **[Decisions recorded as ADRs](../../docs/competencies.md#decisions-recorded-as-adrs):** ADR topic layout and
  relative Markdown links checked (spec 015).

### Planned

- **Recorded findings fixed:** the recorded suppressions and knip findings fixed, then the shared empty file and its
  fallback removed (#258).

---

## Terms

- **Suppressions file:** ESLint's tracked baseline file recording owner-approved rule suppressions (ADR 0080), pruned
  with `--prune-suppressions` as violations are resolved.

Shared repository terms are defined in the [glossary](../../docs/glossary.md) and the
[ADR index](../../docs/adrs/README.md#terms).
