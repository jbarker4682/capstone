# Quickstart: validate the host and registry

## 0. Fresh results

`pnpm nx reset` (AGENTS §5). Chromium installed (`pnpm nx run tools-test-common:install-browsers`).

## 1. Library and tools

```bash
pnpm nx run-many -t lint typecheck typecheck-unit unit -p federation-core tools-deploy tools-build host design-system-sample
```

Registry validation messages (contracts/registry.md), path resolution, override parsing, federated
web options (peer → shared) are unit-tested.

## 2. Build and publish locally

```bash
pnpm nx run-many -t publish -p design-system-sample host   # publish dependsOn build
pnpm nx run host:release                                  # release --registry registry/local.json
```

Expected: `dist/cdn/design-system-sample/<version>/`, `dist/cdn/host/<version>/`, `dist/cdn/capstone/index.html`, `dist/cdn/registry.json`;
re-publishing the same version fails with the immutability message.

## 3. End to end (US1–US5)

```bash
pnpm nx run host:e2e
```

Expected: deep links; home and not found; A → B → back → forward with exactly one mount per switch and
0 leftover content/styles; inner navigation without remount; React downloaded once; incompatible
shared fallback; failures (missing bundle, wrong shape, mount throws, onError, 10 s timeout, broken
registry) with "Try again"; version switch by registry edit; override banner; 0 axe violations.

## 4. Existing suites still pass

```bash
pnpm nx run-many -t e2e -p tools-build design-system tools-test-e2e
```

## 5. Output rule

`find dist/apps/web/ui -type f ! -name '*.js' ! -name 'mf-manifest.json'` → empty.
