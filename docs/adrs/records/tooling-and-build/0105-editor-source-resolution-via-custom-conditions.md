# 0105. Editor source resolution through `@capstone/source` and split project tsconfigs

- Status: Accepted; amends [ADR 0080](../testing-and-quality/0080-code-analysis-next-to-greptile.md) item 2 (`eslint-typed` reads `./tsconfig.lib.json` instead of `projectService: true`)
- Date: 2026-12-12
- Source: #29; plan exchange `docs/issues/29-editor-source-resolution/reviews/plan/` (`01-gemini.md`, `02-claude.md`, `03-gemini.md`, `04-owner.md`, `05-gemini.md`, private `capstone-governance-logs` archive)

## Context

In Cursor/VS Code (TypeScript 6.0.3), two navigation features failed intermittently across workspace projects:

1. **Go to Definition** opened generated `.out-tsc/*.d.ts` files instead of `.ts` source, and broke whenever `.out-tsc` files were missing or stale after edits, renames, or deletions.
2. **Find All References** missed usages in other projects (whose symbols were bound to stale `.out-tsc/*.d.ts` files) and missed test files (`src/**/*.unit.ts{x}` was excluded from `tsconfig.json`, while `tsconfig.unit.json` and `tsconfig.functional.json` are never opened by TS Server, dropping tests into the unnamed fallback project).

## Decision

- **One root IDE base (`tsconfig.base.ide.json`):** extends `./tsconfig.base.json`, enables `"customConditions": ["@capstone/source"]` (with `moduleResolution: "bundler"` already in `tsconfig.base.json`) and `"noEmit": true`, and lists opaque `./vendors.d.ts` entry files exported by `tools-*` packages (`./tools/lint/types/vendors.d.ts` and `./tools/test/isolated/types/vendors.d.ts`, each exported as `"./vendors.d.ts"` in its `package.json`). Each tool owns which third-party ambient declarations it exposes for external consumers (for example `eslint-plugin-jsx-a11y.d.ts` in `tools-lint`, and Vitest, axe `toHaveNoViolations`, and browser-test globals in `tools-test-isolated`) so root `tsconfig.base.ide.json` never deep-links individual third-party `.d.ts` files or adds root dependencies. Root `tsconfig.json` extends `./tsconfig.base.ide.json` with `"files": []` (so TS Server never scans the entire repository as one catch-all project) and `"references": []`.
- **`@capstone/source` export condition on workspace packages:** all 32 workspace packages (22 libraries and 10 tools) and 3 generator templates that export `"types": "./.out-tsc/..."` add `"@capstone/source"` pointing to the matching `./src/...ts` file as the first key in each export entry, before `"types"`. Published packages (`packages/*` and `create-package`) keep `dist`-only exports so `@capstone/source` never ships to npm.
- **Split check config vs. editor config across all 49 projects:**
  - The 44 projects with `typecheck` rename `tsconfig.json` → `tsconfig.lib.json`, update `package.json` `typecheck` to `tsc -p tsconfig.lib.json`, and add a new IDE `tsconfig.json` extending `tsconfig.base.ide.json` whose `include` is the union of that project's source, unit, functional, e2e, support, type-test, fixture, and `*.config.ts` globs (copying generated-folder excludes such as `fixtures/.tmp/**` and project-specific typecheck options such as `resolveJsonModule: true` in `host-app` and `exactOptionalPropertyTypes: false` in `tools/infra` and `tools/build`).
  - The 5 standalone e2e projects rename `tsconfig.json` → `tsconfig.e2e.json`, update `typecheck-e2e` to `tsc -p tsconfig.e2e.json`, and add a new IDE `tsconfig.json` extending `[<relative>/tsconfig.base.ide.json, "tools-test-e2e/tsconfig.e2e.json"]`.
  - Existing `tsconfig.unit.json`, `tsconfig.functional.json`, and `tsconfig.e2e.json` files stay unchanged (none extends `tsconfig.json`).
- **Pin `eslint-typed` and API Extractor to `tsconfig.lib.json` (amends ADR 0080 item 2):**
  - `tools/lint/src/configs/typed-config.ts` replaces `projectService: true` (which always discovers the nearest `tsconfig.json`) with `project: './tsconfig.lib.json'` and `tsconfigRootDir: cwd`, keeping `eslint-typed` on the exact same production program and `.out-tsc/*.d.ts` dependency boundary as `tsc -p tsconfig.lib.json`.
  - `tools/build/src/api-extractor.ts` points `compiler.tsconfigFilePath` at `<projectFolder>/tsconfig.lib.json`.
- **Update `nx.json` cache inputs and workspace generators:**
  - `targetDefaults.typecheck.inputs` replaces `{projectRoot}/tsconfig.json` with `{projectRoot}/tsconfig.lib.json`.
  - `targetDefaults.build.inputs` keeps `{projectRoot}/tsconfig.json` (Vite 8 reads the nearest `tsconfig.json` for its transform) and adds `{projectRoot}/tsconfig.lib.json` (API Extractor reads it).
  - All 5 workspace generators (`create-library`, `create-package`, `create-platform-app`, `create-tooling-project`, `create-web-app`) emit the split configs and `@capstone/source` exports by default.

## Consequences

- **Go to Definition** opens live `src/*.ts` across workspace packages without waiting for `typecheck` (note: `design-system` still requires `design-system:design-tokens` to have generated its gitignored `src/generated/tokens.ts` once).
- **Find All References** finds references in test files and across every workspace project that TS Server has loaded in the current session. Because there are no root TypeScript project `references`, TS Server only searches consumer projects after at least one file in that project has been opened.
- **IDE test globals:** in the IDE, a missing `describe`, `expect`, or `test` import is not flagged in production code or Playwright e2e specs because `tools/test/isolated/types/vendors.d.ts` is loaded by `tsconfig.base.ide.json`. CLI `typecheck` (`tsconfig.lib.json`) and `typecheck-e2e` (`tsconfig.e2e.json`) still catch missing or disallowed globals.
- **Published package hygiene:** `@capstone/source` never appears in published `packages/*` manifests.
- **SonarQube Cloud:** `sonar-project.properties` matches `apps/**/tsconfig*.json`, `libs/**/tsconfig*.json`, and `tools/**/tsconfig*.json`, so Sonar loads the new configs automatically while excluding all `tsconfig*.json` from its IaC JSON sensor.

## Alternatives considered

- **Root solution `tsconfig.json` with project `references`:** rejected because TypeScript refuses to reference projects with `"noEmit": true` (`TS6310`), which would require turning `composite` and declaration emit on for every test config and maintaining every cross-project reference list by hand (Nx plugins are forbidden by ADR 0003).
- **Root `compilerOptions.paths` aliases:** rejected because it duplicates every workspace package's `package.json` `exports` map (including multi-subpath tools such as `tools-test-isolated` and `tools-test-common`) and drifts whenever subpaths change.

## Terms

- **`@capstone/source`:** workspace-only `package.json` export condition matched by `customConditions` in `tsconfig.base.ide.json` so IDEs resolve workspace imports to `src/*.ts` before `"types"`.
- **Check config (`tsconfig.lib.json` / `tsconfig.e2e.json`):** the per-project TypeScript config run by `typecheck`, `typecheck-e2e`, `eslint-typed`, and API Extractor, keeping `.out-tsc/*.d.ts` boundaries intact.
- **IDE config (`tsconfig.json`):** the per-project TypeScript config opened by TS Server, extending `tsconfig.base.ide.json` and including source, tests, fixtures, and config files.

Shared repository terms are defined in the [glossary](../../../glossary.md) and the [ADR index](../../README.md#terms).
