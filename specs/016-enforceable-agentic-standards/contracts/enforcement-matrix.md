# Contract: Lowest-Rung Static AST & Fitness Function Enforcement Matrix (`tools-lint`)

**Feature**: `016-enforceable-agentic-standards` | **Implements**: `FR-013`–`FR-023`

---

## 1. Architecture Inside `tools/lint` (Zero New Nx Projects, Zero New Dependencies)

`tools/lint` (`tools-lint`) runs two complementary passes using existing dependencies (`eslint ^10`, `typescript-eslint ^8`, `eslint-plugin-import-x`, `@nx/devkit`, `typescript 6.0.2`):

1. **Fast Syntactic / AST Lint (`tools/lint/bin/eslint.js` -> `createESLintConfig()` in `tools/lint/src/configs/create-config.ts`):**
   - Evaluates `TSESTree` syntax without loading TypeScript's `TypeChecker`, keeping `lint` fast across all 49 workspace projects.
   - Uses per-project `eslint-suppressions.json` (ADR 0080).
   - Hosts built-in Rung 3a syntactic rules plus an internal ESLint flat-config plugin `capstone` (`tools/lint/src/standards/plugin.ts`) exporting the 7 custom Rung 3b AST rules under `tools/lint/src/standards/rules/*.ts`.
2. **Type-Aware Lint (`tools/lint/bin/eslint-typed.js` -> `createTypedConfig()` in `tools/lint/src/configs/typed-config.ts`):**
   - Runs inside `typecheck` against `./tsconfig.lib.json` (`ignores: [...TEST_FILES, ...NOT_TYPED]`).
   - Uses per-project `eslint-typed-suppressions.json` (`tools/lint/src/configs/typed-suppressions.ts`).
   - Hosts `@typescript-eslint/switch-exhaustiveness-check` alongside `recommendedTypeCheckedOnly` and `@typescript-eslint/no-deprecated`.
3. **Rung 4 Fitness Suite (`pnpm nx:local run tools-lint:unit`, Node built-in `node --test`):**
   - Runs `tools/lint/src/**/*.unit.ts` (already executed unconditionally in `.github/workflows/ci.yml`).
   - Hosts dedicated positive/negative unit suites for every Rung 3a/3b rule (`tools/lint/src/standards/tests/*.unit.ts`), the TypeScript Compiler API workspace entry-point symbol-collision test (`entry-point-symbols.unit.ts`), deep-import boundary regression tests (`deep-imports.unit.ts`), and the approved workspace project-dependency edge test (`project-edges.unit.ts`).

---

## 2. Rung 3a Built-In Rule Contracts

| Rule / Setting | Config Home | Exact Options & Scope | Exemptions & Rollout |
| --- | --- | --- | --- |
| `linterOptions.noInlineConfig` | `create-config.ts` | `{ linterOptions: { noInlineConfig: true, reportUnusedDisableDirectives: 'error' } }` across all linted files (`src/**` and `tests/**`). | None (Constitution Principle IV forbids `eslint-disable`). `0` hits on `main` -> immediate unsuppressed `error`. |
| `import-x/no-default-export` | `create-config.ts` | `'import-x/no-default-export': 'error'` across all `.ts`, `.tsx`, `.js`, `.mjs` files. | Override turning rule `'off'` for `['**/*.config.{ts,js,mjs}', '**/*.config.ts.template', '**/templates/**/*.template']` (`K2`). `0` non-config hits -> immediate unsuppressed `error`. |
| `curly` | `create-config.ts` | `curly: ['error', 'all']` across all linted files (`src/**` and `tests/**`). | None. `~740–924` hits autofixed mechanically via `eslint --fix` in Phase 4 (`0` suppressions). |
| `@typescript-eslint/consistent-type-assertions` | `create-config.ts` | `['error', { assertionStyle: 'as', objectLiteralTypeAssertions: 'never' }]` (permits `as const`; bans angle-bracket casts and object-literal `{} as T` workarounds; paired with `no-explicit-any`). Note: full general `as T` ban beyond object literals is paired or supplemented in `capstone` AST check / `eslint-suppressions.json` per exact Phase 4 measurement. | To enforce Pillar 7 (*"zero type assertions other than `as const`"*), Phase 4 configures general non-`as const` `TSAsExpression` / `TSTypeAssertion` detection (either via `no-restricted-syntax` / `capstone` AST check or `consistent-type-assertions`), fixes straightforward casts, and records legacy `main` assertions in `eslint-suppressions.json` (ADR 0080, #19/#258). |
| `@typescript-eslint/switch-exhaustiveness-check` | `typed-config.ts` (`typeAwareRules()`) | `['error', { allowDefaultCaseForExhaustiveSwitch: true, considerDefaultExhaustiveForUnions: false }]` on production & tooling code (`tsconfig.lib.json`). | Ensuring `considerDefaultExhaustiveForUnions: false` prevents a `default:` branch from silently swallowing newly added union variants in a **Data-conversion switch**. Measured in Phase 4 (`eslint-typed-suppressions.json` if needed). |

---

## 3. Rung 3b Custom AST Rule Contracts (`capstone/*` in `tools/lint/src/standards/rules/`)

Every custom rule runs at `'error'` across full scope (`src/**` and `tests/**`, unless file-role scoped below) to enforce **Full-scope parity** (Pillar 6):

### 3.1 `capstone/upper-case-constants` (`FR-015`)
- **Target AST nodes:** Program-scope (top-level module) `VariableDeclaration` (`kind === 'const'`) where `VariableDeclarator.id` is an `Identifier` and `init` is a static constant expression: primitive `Literal` / `TemplateLiteral` (with no `CallExpression` expressions), `ObjectExpression`, `ArrayExpression`, `TSAsExpression` / `TSSatisfiesExpression` wrapping any of those (`as const`, `satisfies Record<...>`), `NewExpression` of `Map` / `Set` / `RegExp`, or `Object.freeze(...)`.
- **Exclusions (never flagged):** Functions (`ArrowFunctionExpression`, `FunctionExpression`), classes, React components/contexts (`forwardRef`, `memo`, `createContext`), hooks, destructuring bindings, local `const` bindings inside functions/blocks, and runtime factory/builder `CallExpression`s (such as `z.object(...)`, `defineConfig(...)`, `styleSheet(...)` unless static `_CSS` string/sheet constants, or test spies).
- **Invariant:** Identifier must match `/^[A-Z][A-Z0-9]*(_[A-Z0-9]+)*$/`. Catches `camelCase` option registries (`providers`, `secretSources`, `chatCatalog`) and `camelCase` i18n constant maps (`*MessageKeys`, `*Messages`).

### 3.2 `capstone/no-cross-project-reexport` (`FR-016`)
- **Target AST nodes:** `ExportNamedDeclaration` (with `source !== null`) and `ExportAllDeclaration`.
- **Workspace project lookup:** Uses the cached `workspaceProjects()` set (`package.json` `name` values across the monorepo, `tools/lint/src/configs/create-config.ts:80`). Flags any `source.value` equal to `<projectName>` or starting with `<projectName>/` (excluding a project's own name, which `@nx/enforce-module-boundaries` already forbids).
- **Exemptions:**
  1. Relative intra-project re-exports (`./*`, `../*`) — allowed for a project's own `src/index.ts` entry point.
  2. Third-party npm specifiers (`@playwright/test`, `axe-core`, `vitest/browser`) — preserves `tools/*` type facades (Constitution Principle II).
  3. **Phase 5 Drizzle/schema-DSL verification gate:** Before finalizing `src/schema/index.ts` handling, Phase 5 tests whether `tools-schema` and `drizzle-kit` discover `platform-shared-iam-data/schema` helpers without `libs/platform/shared/{fin,chat}-data/src/schema/index.ts:4` re-exporting them. If `tools-schema` can import them directly, the re-exports are removed; if `drizzle-kit` requires single-entry module exports, `**/src/schema/index.ts` re-exporting `platform-shared-iam-data/schema` is encoded and documented as the sole generator-entry exception.

### 3.3 `capstone/no-refactor-alias` (`FR-017`)
- **Prohibited AST shapes:**
  1. **Bare type alias:** `TSTypeAliasDeclaration` whose `typeAnnotation` is a `TSTypeReference` with no `typeArguments` (e.g., `type ReviewChoice = SeatChoice`, `type FormComponent = A2UIFormResponse`). Generic utility applications (`Pick<...>`, `Omit<...>`, `z.infer<...>`, `ReturnType<...>`), `TSTypeOperator` (`keyof typeof REGISTRY`), `TSIndexedAccessType`, unions, and intersections are allowed at Rung 3 (collisions on derived types are caught at Rung 4).
  2. **Workspace export rename:** `ExportSpecifier` where `exported.name !== local.name` (`export { X as Y }`) and either `ExportNamedDeclaration.source === null` or `source.value` is a relative path (`./*`, `../*`) or workspace project specifier.
  3. **Workspace import rename:** `ImportSpecifier` where `local.name !== imported.name` (`import { X as Y }`) and `ImportDeclaration.source.value` is either a workspace project specifier or a relative path (`./*`, `../*`) that does **not** match `/\/generated\//`.
- **Exemptions:** Third-party package import renames (`import { Table as AriaTable } from 'react-aria-components'`) and generated artifact option imports (`import { option as capstone } from './generated/systems/capstone.ts'`).

### 3.4 `capstone/no-filler-suffixes` (`FR-018`)
- **Target AST nodes:** Declaration `Identifier`s of `TSInterfaceDeclaration`, `TSTypeAliasDeclaration`, `ClassDeclaration`, `FunctionDeclaration`, and top-level `VariableDeclarator`s.
- **Prohibited patterns:**
  1. PascalCase/camelCase identifiers ending in `Entry`, `Data`, `Info`, `Helper`, `Manager`, `Util`, `Spec`, or `Parts` (word-boundary suffix `/(Entry|Data|Info|Helper|Manager|Util|Spec|Parts)$/`), or `UPPER_CASE` identifiers ending in `_(ENTRY|DATA|INFO|HELPER|MANAGER|UTIL|SPEC|PARTS)`.
  2. Type/interface identifiers ending in `Component` inside non-JSX `.ts` files (catches non-React JSON wire contracts like `FormComponent`, `CardComponent`, `DataTableComponent` while permitting React `*Component` prop/view wrappers in `.tsx` if ever needed).
  3. Standalone `Model` (`/^Model$/`) or trailing `*Model` / `*_MODEL` on types, functions, and constants **except** `LanguageModel`, `*LanguageModel`, `*LanguageModels`, `LANGUAGE_MODEL*`, `*LANGUAGE_MODELS`, and ADR-locked `ModelClient` and `AI_MODEL` (`research.md` §1.2). Catches `ProviderModel`, `SurfaceModel` (`A6`), `readSupportedModel` (`N1`), and bare `Model`.
- **Explicit non-targets:** `*Item` collection-member nouns (`MenuButtonItem`, `NavListItem`, `SelectItem`, `D1`), prefixes (`DataTable`, `InfoBanner`), file names, project names, and external wire property keys (`component` in A2UI JSON).

### 3.5 `capstone/interface-hygiene` (`FR-019`)
- **Target AST nodes:** `TSInterfaceDeclaration` and object-shape `TSTypeLiteral` directly inside `TSTypeAliasDeclaration` across `src/**` (and `tests/support/**` / `mocks/**` type declarations).
- **Deterministic check (`readonly` only; JSDoc/`@example` and member-ordering checks dropped by owner decision):**
  1. **Immutability (`readonly`):** Every `TSPropertySignature` must have `readonly === true`; any property whose type (or union branch) is `TSArrayType` (`T[]`) or `TSTupleType` (`[A, B]`) must be wrapped in `TSTypeOperator` (`operator === 'readonly'`) or `ReadonlyArray<T>`.

### 3.6 `capstone/role-layout-and-filename` (`FR-020`)
- **Five file-role & filename checks (evaluated from `context.filename` relative to project root):**
  1. **No generic `classes/` folder:** Report an error on any file matching `/\/src\/classes\//` (domain role folders `src/errors/`, `src/zod-schemas/`, etc. are required).
  2. **No `*.unit.*` inside `mocks/`:** Report an error on any file matching `/\/mocks\/.*\.unit\.[jt]sx?$/` (`K15`; must use `*.mock.ts` / `*.mock.tsx`).
  3. **No barrel index tests (`no-barrel-index-tests`):** Report an error on any file matching `/\/index\.(unit|test)\.[jt]sx?$/` (`index.ts` is barrel-only; tests belong beside the source module they test).
  4. **Single runtime export in `functions/`:** Any non-test file matching `/\/functions\/[^/]+\.ts$/` (excluding `index.ts`) may export at most `1` value declaration (function/const), preventing multi-function grab-bag modules.
  5. **Primary-export filename match (amended ADR 0050, `Q2`):** For `src/**/*.{ts,tsx}` files outside fixed role-bucket names (`index.ts`, `types.ts`, `constants.ts`, `styles.ts`, `functions.ts`, `cli.ts`, `main.tsx`, `mount.tsx`) and outside `generated/**`, `*.d.ts`, `*.mock.{ts,tsx}`, and `tests/**`:
     - Icon files (`<Name>Icon.tsx`) must export `<Name>Icon` as their primary export (one icon component per file).
     - React component `.tsx` files (`PascalCase.tsx`) must export `<PascalCase>` matching the basename.
     - All other `.ts` source modules must use `kebab-case.ts` matching the kebab-case conversion of their primary exported symbol (`valueSchema` -> `value-schema.ts`, `A2UIFormResponse` -> `a2ui-form-response.ts`, `createAnthropicClient` -> `create-anthropic-client.ts`), when the module declares a single primary export. Pre-2026-11-05 legacy files are recorded in `eslint-suppressions.json`.

### 3.7 `capstone/no-option-branching` (`FR-021`)
- **Scope:** Generic source files under `apps/**/src/**`, `libs/**/src/**`, and `tools/**/src/**` outside composition modules (modules declaring an `UPPER_CASE` option registry or `cli.ts` / `main.ts` wiring) and outside concrete option folders (`**/providers/*/**`, `**/accounts/*/**`, `**/sources/*/**`, `**/vendors/*/**`, `**/auth/*/**`, `**/generated/systems/**`; a role folder there, such as `functions/` or `tests/`, is not an option).
- **Checks:**
  1. Flags direct relative imports into a concrete option sibling subfolder from a non-composition module.
  2. Flags `BinaryExpression` (`===`, `!==`) or `SwitchCase` tests comparing a setting/selector identifier (`/(Provider|Source|Strategy|Harness|AI_PROVIDER|SECRET_SOURCE)/i`) against string literals naming concrete options, catching ADR 0081 violations deterministically while leaving fixed-contract **Data-conversion switches** inside a concrete option untouched.

---

## 4. Rung 4 Fitness Suite Contracts (`tools/lint/src/standards/tests/`)

1. **`entry-point-symbols.unit.ts` (`FR-022`, `node --test`, zero new CLI bins):**
   - Discovers every consumable workspace project (`libs/**`, `packages/**`, `tools/**`) that declares `exports` in its `package.json`, resolving each declared TypeScript source entry point (`@capstone/source` or `default` `.ts`/`.tsx` target).
   - Builds one `ts.Program` using root `tsconfig.base.json` compiler options and uses `checker.getExportsOfModule(moduleSymbol)` (resolving `ts.SymbolFlags.Alias` via `checker.getAliasedSymbol`) to map every exported identifier -> `(projectName, declarationFile:line)`.
   - **Failure conditions:**
     - Fails if any exported identifier is declared by two or more distinct consumable workspace projects and is not listed in `KNOWN_LEGACY_COLLISIONS` (an explicit readonly table tied to Batch G `#19`, empty if `0` legacy collisions exist after measurement).
     - **Auto-pruning invariant:** Also fails if any entry in `KNOWN_LEGACY_COLLISIONS` no longer collides, guaranteeing legacy entries cannot go stale once cleaned.
   - **Nx cache invalidation:** `tools/lint/package.json` `nx.targets.unit.inputs` adds `"{workspaceRoot}/{libs,packages,tools}/**/package.json"` and `"{workspaceRoot}/{libs,packages,tools}/**/src/index.{ts,tsx}"` alongside existing `"^production"` so any entry-point edit re-runs `tools-lint:unit`.
2. **`deep-imports.unit.ts` (`FR-022`):**
   - Programmatically exercises `createESLintConfig()` (`tools/lint/src/configs/create-config.ts:92-111`) with ESLint's `Linter` / `ESLint` Node API against synthetic positive (root entry point + declared `package.json` subpath export) and negative (`<workspace-project>/src/...` deep import) fixtures, locking Rung 3 deep-import rejection against regression.
3. **`project-edges.unit.ts` (`FR-022`):**
   - Reads every workspace project's `package.json` (`apps/**`, `libs/**`, `packages/**`, `tools/**`) and collects all `workspace:*` dependency edges between workspace projects (`dependencies`, `devDependencies`, `peerDependencies`), excluding edges whose target starts with `tools-`.
   - Compares the live edge set against a checked-in approved edge list and fails on any unlisted edge (unauthorized coupling) and on any stale entry (removed dependency not pruned from the approved list).
   - `tools/lint/package.json` `nx.targets.unit.inputs` includes `"{workspaceRoot}/apps/**/package.json"` alongside `"{workspaceRoot}/{libs,packages,tools}/**/package.json"` so any workspace manifest change invalidates `tools-lint:unit`.

---

## 5. ADR 0080 Suppression & Zero-Warning Rollout Protocol (`FR-023`)

1. Every rule in §2 and §3 is configured only at `'error'` severity — never `'warn'` (`AGENTS.md` §5: zero new lint warnings).
2. When turning on a rule that flags pre-existing untouched `main` files outside Spec 016's own touched files (`tools/lint`, `tools/review`), run `eslint --suppress-rule=<ruleId>` (or `--suppress-all` on a clean baseline, followed by `--prune-suppressions` after in-phase fixes) to record exact per-project counts in `eslint-suppressions.json` (or `eslint-typed-suppressions.json` for `eslint-typed`).
3. Spec 016 fixes its own touched files and zero/low-hit or autofixable targets (`curly`, etc.) and links deferred legacy suppressions to Batch G code hygiene (#19).

---

## Terms

- **Auto-pruning allowlist:** a baseline suppression table in a fitness test that fails the test suite as soon as a recorded legacy violation is fixed in code, forcing the stale allowlist entry to be removed in the same commit.
- **Dual-pass lint (`eslint` + `eslint-typed`):** `tools-lint`'s separation between fast AST-only linting (`lint` target, `eslint-suppressions.json`) and TypeScript type-checked linting (`typecheck` target, `eslint-typed-suppressions.json`).

Shared repository terms are defined in the [glossary](../../../docs/glossary.md) and workflow terms in [AI-assisted workflow](../../../docs/ai-workflow/README.md#terms).
