# Quickstart: validate spec 009

Runs the spec's independent tests by hand. Prerequisites: `pnpm install` done, Chromium installed
(`pnpm nx run tools-test-common:install-browsers`). Scenarios 1, 3, 4, 5, and 6 run in a scratch copy of the
working tree (FR-029): copy the repository without `node_modules`, `dist`, and `.nx` into the scratchpad, run
`pnpm install` there, run the scenario, and delete the copy; the real working tree is never changed. Options: [contracts/generator-options.md](./contracts/generator-options.md);
expected files: [contracts/generated-projects.md](./contracts/generated-projects.md).

## 1. Web app loads in the host (US1)

```bash
pnpm nx g tools-workspace-generators:create-web-app demo --e2e
pnpm nx run-many -t lint typecheck typecheck-unit unit build -p demo-app --skip-nx-cache
pnpm nx run demo-e2e:e2e --skip-nx-cache        # builds, deploys to its test CDN, opens /capstone/demo
```

Also `pnpm nx run-many -t lint typecheck typecheck-unit unit typecheck-functional functional -p demo-page --skip-nx-cache`.

Expected: all targets pass; `libs/web/pages/demo` exists (`demo-page`, `scope:demo`, `type:page`); the e2e test
sees the heading with 0 axe violations and sees the app unmounted after navigating to `/capstone`;
`apps/web/ui/host/app/registry/local.json` has a `demo` entry. Local run: host-app's README with `demo-app` added
to the publish list, then open `http://127.0.0.1:4300/capstone/demo`.

## 2. host-e2e after the move (FR-010a, SC-009)

```bash
pnpm nx run host-e2e:e2e --skip-nx-cache
```

Expected: same test count as on `main` before this spec, all passing; `apps/web/ui/host/e2e/scripts/` no longer
exists.

## 3. Libraries per family (US2)

```bash
pnpm nx g tools-workspace-generators:create-library thread --family web --group demo --layer feature
pnpm nx g tools-workspace-generators:create-library store --family platform --group demo --layer domain
pnpm nx g tools-workspace-generators:create-library ids --family runtime-agnostic --group demo --layer util
pnpm nx g tools-workspace-generators:create-library x --family web --group demo --layer domain   # must fail
pnpm nx affected -t lint typecheck typecheck-unit unit typecheck-functional functional --skip-nx-cache
```

Expected: three libraries with the tags in research R2; the fourth command fails listing the web layers and writes
nothing.

## 4. Boundary rules (US3)

In the libraries from step 3, add one import at a time and run `pnpm nx run <project>:lint --skip-nx-cache`:

| Import | Expected |
|---|---|
| `web-demo-thread` → `platform-demo-store` | fails (runtime) |
| `platform-demo-store` (domain) → a new `adapters` library | fails (layer) |
| `web-demo-thread` → `shared-demo-ids` | passes |
| `web-demo-thread` → a `scope:other` web library | fails (scope) |
| `web-demo-thread` → `shared-other-types` (a `scope:other` shared-family `contracts` library) | fails (scope) |
| `web-demo-thread` → a second `feature` library in `scope:demo` | fails (layer: features combine in a page) |
| `demo-page` (a page generated with app `demo`) → `web-demo-thread` | passes |
| `web-demo-thread` → `demo-page` | fails (layer) |
| a page of another app → `demo-page` | fails (scope and layer) |
| a web app's e2e project → its `runtime:browser` app | passes (e2e is not runtime-constrained) |
| two libraries importing each other | fails (cycle) |
| two files inside one library importing each other | fails (file cycle) |
| a package → `web-demo-thread` | fails (package) |
| `web-demo-thread` → a package; a package → another package | passes |
| `tools-deploy` → `federation-core` (existing) | passes |
| a tool → `design-system` (browser) | fails (runtime) |
| a library in a new group whose scope is in no table → a library of another new group | fails (scope) |
| a web app → its own page | passes |
| a library or package → a web app | fails (typecheck: an app exports nothing, so the import cannot resolve; lint never sees it) |
| platform `adapters` → `domain`; `domain` → `adapters` | passes; fails (layer) |
| web `ui` → web `ui` | passes |
| `web-demo-thread` → a `runtime:node` package | fails (runtime) |
| `src/index.ts` → `tools-build` | fails (tooling in runtime source) |
| `vitest.config.ts` → `tools-test-isolated` | passes |

Then `pnpm nx run-many -t lint --skip-nx-cache`: every existing project passes (SC-005).

## 5. Platform app (US4)

```bash
pnpm nx g tools-workspace-generators:create-platform-app demo --e2e
pnpm nx run-many -t lint typecheck typecheck-unit unit build -p platform-demo-app --skip-nx-cache
PORT=3100 node dist/apps/platform/demo/app/main.js &
curl -si localhost:3100/health -H 'x-request-id: abc'   # 200, {"status":"ok"}, x-request-id: abc; log line has requestId abc
kill -TERM %1; wait %1; echo $?                          # 0
PORT=x node dist/apps/platform/demo/app/main.js; echo $? # 1, message names PORT
pnpm nx run platform-demo-e2e:e2e --skip-nx-cache
```

## 6. Package (US5)

```bash
pnpm nx g tools-workspace-generators:create-package demo --description "Demo package"
pnpm nx run-many -t lint typecheck typecheck-unit unit build package-check -p @jrb-capstone/demo --skip-nx-cache
cd packages/demo && pnpm pack --pack-destination /tmp/pkg && cd -
mkdir -p /tmp/consumer && cd /tmp/consumer && npm init -y >/dev/null && npm i /tmp/pkg/*.tgz \
  && node --input-type=module -e "import * as m from '@jrb-capstone/demo'; console.log(Object.keys(m))"
pnpm nx release --dry-run --yes
```

Expected: checks report 0 problems; the outside install imports; the dry run prints a version, changelog entry, and
publish dry run (a tarball file list from `pnpm pack`, no registry contact) and changes no file (`git status` clean apart from the generated package). A library importing the
package typechecks against the built output (`^build` runs first).

## 7. Records (US6)

Read `docs/adrs/README.md` (0025, 0026, 0027 listed; 0024 partly superseded), constitution Principle I (2.0.0), and
`AGENTS.md` §1 and §4.

## Definition of done

```bash
pnpm nx affected -t lint typecheck typecheck-unit unit typecheck-functional functional --skip-nx-cache
pnpm nx affected -t typecheck-e2e e2e --skip-nx-cache    # asked first (§4)
```
