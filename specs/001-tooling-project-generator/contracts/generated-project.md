# Contract: generated tooling project

Example values use `name: test/unit` → `tools/test/unit`, `offset` = `../../../`.

## Files

| File | Source template |
|---|---|
| `package.json` | `files/package.json.template` |
| `tsconfig.json` | `files/tsconfig.json.template` |
| `tsconfig.unit.json` | `files/tsconfig.unit.json.template` |
| `eslint.config.ts` | `files/eslint.config.ts.template` |
| `vitest.config.ts` | `files/vitest.config.ts.template` |
| `src/index.ts` | `files/src/index.ts.template` |

## `package.json`

| Field | Value |
|---|---|
| `name` | `<packageName>` |
| `version` | `0.0.1` |
| `private` | `true` |
| `description` | only when provided |
| `type` | `module` |
| `exports["."]` | `{ "types": "./.out-tsc/index.d.ts", "default": "./src/index.ts" }` |
| `scripts.lint` | `eslint .` (bin from `tools-lint`) |
| `scripts.typecheck` | `tsc -p tsconfig.json --pretty false` |
| `scripts.typecheck-unit` | `tsc -p tsconfig.unit.json --pretty false` |
| `scripts.unit` | `vitest run --passWithNoTests` (bin from `tools-test-unit`) |
| `nx.tags` | `["type:tool"]` |
| `devDependencies` | `tools-lint`, `tools-test-unit` as `workspace:*`, excluding itself |

Resulting Nx targets: exactly `lint`, `typecheck`, `typecheck-unit`, `unit` (SC-002). No `build`,
`functional`, or `e2e`.

## `tsconfig.json`

- `extends`: `<offset>tsconfig.base.typecheck.json`
- `compilerOptions`: `rootDir: src`, `outDir: .out-tsc`, `tsBuildInfoFile: .out-tsc/tsconfig.tsbuildinfo`
- `include`: `src/**/*.ts`, `src/**/*.tsx`
- `exclude`: `src/**/*.unit.ts`, `src/**/*.unit.tsx`

## `tsconfig.unit.json`

- `extends`: `<offset>tsconfig.base.spec.json`
- `compilerOptions`: `tsBuildInfoFile: .out-tsc/tsconfig.unit.tsbuildinfo`
- `include`: `src/**/*.ts`, `src/**/*.tsx`, `tests/unit/**/*.ts`, `tests/unit/**/*.tsx`

## `eslint.config.ts`

Default export of `createESLintConfig({ env: 'node' })` from `tools-lint`.

## `vitest.config.ts`

Default export of the unit-test config factory from `tools-test-unit` (interface defined when that
tool is finished; SC-005).

## `src/index.ts`

A single named export placeholder; no default export.
