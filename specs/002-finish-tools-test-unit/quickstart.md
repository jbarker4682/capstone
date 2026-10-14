# Quickstart: validate tools-test-unit

Run from the repo root. Contracts: [config-factory](./contracts/config-factory.md),
[test-globals](./contracts/test-globals.md).

## Prerequisites

- Approved dependencies added to `tools/test/unit/package.json`; `pnpm install` run.

## 1. Tool tests (US1–US3, FR-013)

```bash
pnpm nx run tools-test-unit:unit
```

Expected: config-factory tests (defaults, `dom`, overrides) and a11y tests (compliant markup
passes, `image-alt` violation fails, Node call throws the DOM-required message) all pass.

## 2. Generator tests (US1, SC-002)

```bash
pnpm nx run tools-workspace-generators:unit
```

Expected: all spec 001 generator tests pass; `generator.unit.ts` has no `vitest` import.

## 3. All consumers (SC-001)

```bash
pnpm nx affected -t lint typecheck typecheck-unit unit
```

Expected: pass for `tools-build`, `tools-test-unit`, `tools-test-functional`, `tools-test-e2e`,
`tools-workspace-generators`.

## 4. No leakage / no direct deps (FR-009, FR-012)

```bash
grep -rE '"(vitest|vi-axe|jsdom)"' tools/*/package.json tools/test/*/package.json tools/workspace/*/package.json
```

Expected: matches only in `tools/test/unit/package.json`.

## 5. Generated project (SC-003)

```bash
pnpm nx g tools-workspace-generators:create-tooling-project probe --skipInstall --dry-run
```

Expected: `tools/probe/tsconfig.unit.json` would extend
`["../../tsconfig.base.spec.json", "tools-test-unit/tsconfig.unit.json"]`. (Full generate + run
is optional; remove the project afterwards with approval.)

## 6. Cache (SC-006)

```bash
pnpm nx run tools-test-unit:unit
pnpm nx run tools-test-unit:unit
```

Expected: second run reports a local cache hit.
