# Quickstart: validate tools-test-isolated

Contracts: [unit-config](./contracts/unit-config.md),
[functional-config](./contracts/functional-config.md), [a11y](./contracts/a11y.md).

## Prerequisites

- Migration, dependencies, catalog, overrides, hoisting applied; `pnpm install` run.
- Chromium installed once per machine: `pnpm nx run tools-test-isolated:install-browsers`
  (already present from the spike; same Playwright version).

## 0. Baseline before migration (SC-001)

```bash
pnpm nx run-many -t unit -p tools-test-unit,tools-workspace-generators --skip-nx-cache
```

Record test counts (expected today: tools-test-unit 9, generators 18).

## 1. Projects after migration (FR-001, SC-006)

```bash
pnpm nx show projects | grep -E '^tools-test-'
grep -rn 'tools-test-unit\|tools-test-functional' --include='*.json' --include='*.ts' --include='*.md' . \
  | grep -v node_modules | grep -v '^./specs/'
```

Expected: `tools-test-isolated`, `tools-test-e2e`; no references outside `specs/`.

## 2. Unit parity (US1)

```bash
pnpm nx affected -t lint typecheck typecheck-unit unit
```

Expected: same counts as step 0.

## 3. Functional fixture (US2, US3)

```bash
pnpm nx run tools-test-isolated:functional
```

Expected: render test and a11y tests pass in headless Chromium (violation case asserts `button-name`).

## 4. Version policy (SC-003, SC-004)

```bash
for p in vitest react react-dom axe-core; do ls node_modules/.pnpm | grep -cE "^$p@"; done   # 1 each
ls node_modules | grep -E '^(vitest|@vitest)$'
grep -lE '"(vitest|@vitest/[^"]+|playwright|axe-core|vi-axe|jsdom)"' \
  tools/*/package.json tools/test/*/package.json tools/workspace/*/package.json libs/*/package.json
```

Expected: only `tools/test/isolated/package.json` matches the last grep.

## 5. Cache precision (SC-005)

Touch `tools/test/isolated/src/functional/config.ts`, then run
`pnpm nx run tools-workspace-generators:unit`; expect a cache hit.
