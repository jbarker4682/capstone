# Quickstart: validate tools-build

## Prerequisites

`pnpm install` done; Chromium installed (`pnpm nx run tools-test-common:install-browsers`).

## 1. Tool checks (SC-006)

```bash
pnpm nx run-many -t lint typecheck typecheck-unit unit typecheck-e2e -p tools-build
```

## 2. Samples end to end (US1–US3, SC-001, SC-002)

```bash
pnpm nx run tools-build:e2e
```

Expected: samples build to `dist/tools/build/fixtures/{web,service,platform}/`; browser tests pass
(mount, lazy chunk requested only on use, unmount leaves 0 styles, two instances independent);
service REST + MCP and platform exit-code tests pass against deploy-simulated output.

## 3. Output shape (FR-006, FR-008)

```bash
find dist/tools/build/fixtures/web -type f ! -name '*.js'      # empty
ls dist/tools/build/fixtures/web/chunks                          # catalog-<hash>.js
cat dist/tools/build/fixtures/service/package.json               # exact versions, no workspace: entries
```

## 4. Failures (US4, SC-005)

Covered by e2e specs running the bin on temporary broken copies: `.css` import, large asset,
unresolved import, undeclared package, built-in in web, missing type argument. Each exits 1 with the
message from `contracts/build-cli.md` and leaves no output folder.

## 5. Nx wiring (FR-003, FR-011, SC-004)

```bash
pnpm nx show projects                        # no fixture projects listed
pnpm nx show project tools-build --json      # targets include e2e, typecheck-e2e; no build
```

A consumer's `build` output is `dist/{projectRoot}`; a second unchanged run reports a cache hit.

## 6. Single versions, clean consumers (SC-003)

```bash
ls node_modules/.pnpm | grep -cE '^vite@'       # 1
ls node_modules/.pnpm | grep -cE '^rolldown@'   # 1
```
