# Quickstart: validate tools-test-e2e

Contracts: [e2e-config](./contracts/e2e-config.md), [a11y](./contracts/a11y.md).

## Prerequisites

- `tools-test-common` created; dependencies, catalog, override applied; `pnpm install` run.
- Chromium 1248 installed (`pnpm nx run tools-test-common:install-browsers` if not).

## 1. Fixture e2e (US1, US2, SC-001, SC-002, SC-005)

```bash
pnpm nx run tools-test-e2e:e2e
ss -ltn | grep -c ':4310 '     # 0 — fixture server stopped
```

Expected: interaction test, compliant a11y test, and `image-alt` violation test pass.

## 2. Failure diagnostics (US3)

Add a temporary failing spec to `tools/test/e2e/fixtures/app/tests/e2e/`, run step 1, expect exit 1
and `dist/reports/tools/test/e2e/e2e/**/trace.zip`; delete the spec.

## 2b. CI reports (FR-011, FR-012, SC-007)

```bash
CI=1 pnpm nx run-many -t unit,functional,e2e -p tools-test-isolated,tools-test-e2e --skip-nx-cache
find dist/reports -name junit.xml
find . -name test-results -o -name playwright-report | grep -v node_modules   # nothing
```

Expected: `dist/reports/tools/test/isolated/{unit,functional}/junit.xml`,
`dist/reports/tools/test/e2e/e2e/junit.xml`, and `dist/reports/tools/test/e2e/e2e/html/`.

## 3. Tool checks (SC-006)

```bash
pnpm nx run-many -t lint,typecheck,typecheck-unit,unit,typecheck-e2e -p tools-test-e2e,tools-test-common
```

## 4. Isolated still green after moving shared code

```bash
pnpm nx run-many -t unit,functional -p tools-test-isolated
```

## 5. Single versions, clean consumers (SC-003, SC-004)

```bash
ls node_modules/.pnpm | grep -cE '^axe-core@'           # 1
ls node_modules/.pnpm | grep -cF '@playwright+test@'     # 1
ls node_modules/.pnpm | grep -cE '^playwright@'          # 1
grep -lE '"(@playwright/test|playwright|@axe-core/playwright|axe-core)"' \
  tools/*/package.json tools/test/*/package.json tools/workspace/*/package.json libs/*/package.json
```

Expected: only `tools/test/{common,isolated,e2e}/package.json`.
