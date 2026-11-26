# tools-workspace-generators

Local Nx generators that create every kind of project in the layout of
[ADR 0025](../../../docs/adr/0025-project-layout.md), with its tags, scripts, configs, and a starter that passes lint,
typecheck, and tests as generated.

```bash
pnpm nx g tools-workspace-generators:<generator> <name> [options]
```

Every generator also takes `--dry-run` (Nx: shows the files, writes nothing) and `--skipInstall` (default `false`;
otherwise `pnpm install` runs after the files are written). Every check runs before the first write, so an invalid
option or a taken path or package name stops with a message and leaves the workspace unchanged. Names are one
lowercase segment (letters, digits, single hyphens, starting with a letter), except `create-tooling-project`'s path. `shared` and `tooling` are reserved
scopes, so no app may use them as its name.

## Generators

| Generator | Creates | Projects | Tags |
|---|---|---|---|
| `create-web-app` | `apps/web/ui/<name>/app`, its page `libs/web/pages/<name>`, optional `apps/web/ui/<name>/e2e`; an entry in the host's `registry/local.json` | `<name>-app`, `<name>-page`, `<name>-e2e` | `scope:<name>`; `type:app` / `type:page` / `type:e2e`; `runtime:browser` (e2e: `runtime:node`) |
| `create-platform-app` | `apps/platform/<name>/app`, optional `apps/platform/<name>/e2e` | `platform-<name>-app`, `platform-<name>-e2e` | `scope:<name>`; `type:app` / `type:e2e`; `runtime:node` |
| `create-library` | `libs/<family>/<group>/<name>` | `<family>-<group>-<name>` | `scope:<group>`; `type:<layer>`; runtime from the family |
| `create-package` | `packages/<name>` | `@jrb-capstone/<name>` | `scope:shared`; `type:package`; `runtime:<runtime>` |
| `create-tooling-project` | `tools/<name>` | `tools-<name with / as ->` | `scope:tooling`; `type:tool`; `runtime:node` |

### `create-web-app <name> [--title <text>] [--e2e]`

A thin app that mounts its page (the micro-frontend contract, `mount`/`unmount`), the page library where the
screen and its feature folders live, and a host registry entry at `/capstone/<name>` served from
`/<name>-app/0.0.1/`. `--title` is the display name (default: the name in Title Case). With `--e2e`, an e2e project
that deploys the app and the host to its test CDN (`e2e.deploy.json`) and opens the app through the host.
Refused: a registry id that exists, or a path that equals or overlaps another entry's (`/capstone/chat` and
`/capstone/chat/room` overlap; `/capstone/chatbot` does not).

### `create-platform-app <name> [--e2e]`

A Node service on `node:http`: validated configuration (`PORT`, `SHUTDOWN_TIMEOUT_MS`, `LOG_LEVEL`; every bad value
reported at once, exit 1 before listening), read with the shared settings reader `runtime-agnostic-shared-config` (a
dependency of every generated app); its `config.ts` notes that a secret is never a setting's value, only named by a
`*_SECRET` setting and read at run time through the secret source
([ADR 0089](../../../docs/adr/0089-secrets-off-the-file-system.md)); `GET /health`, a request ID on every request and log line
(`x-request-id`), JSON logs through `platform-shared-logging`, and graceful shutdown on SIGTERM/SIGINT. Its
`build.config.ts` sets `bundleDependencies: true`, like every platform app, so `main.js` carries the npm packages its
libraries import (OpenTelemetry through `platform-shared-logging`) and `node dist/apps/platform/<name>/app/main.js`
runs with no install. With `--e2e`, an e2e project that starts the built `main.js` on port 4360.

### `create-library <name> --family <web|platform|runtime-agnostic> --group <group> --layer <layer>`

| Family | Runtime | Layers |
|---|---|---|
| `web` | `runtime:browser` | `feature`, `ui`, `data-access`, `util` |
| `platform` | `runtime:node` | `domain`, `application`, `adapters`, `api`, `util` |
| `runtime-agnostic` | `runtime:agnostic` | `contracts`, `util` |

The group is the scope (`shared` means `scope:shared`). The web group `pages` is reserved for pages, and a group may not be a family or layer name. Web `feature` and
`ui` libraries get a React component starter and functional tests. The layer table comes from `tools-lint`, the
same table the boundary rules use ([ADR 0026](../../../docs/adr/0026-module-boundaries.md)).

### `create-package <name> --description <text> [--runtime <agnostic|node|browser>]`

An MIT package that builds into its own `dist/` (`build package`), passes `package-check`, and dry-runs a release
(`nx-release-publish` is `publish-package --dry-run`), with `LICENSE` (owner from the root `package.json` `author`),
`README.md`, `repository` (from the root `package.json`), and the initial API report `api/<name>.api.md`. The
runtime defaults to `agnostic`; node and agnostic packages set `engines.node`
([ADR 0027](../../../docs/adr/0027-package-standards-and-license.md)).

### `create-tooling-project <name> [--description <text>]`

A tool project at `tools/<name>`, where `/` nests (`test/unit` → `tools/test/unit`, `tools-test-unit`), with `lint`,
`typecheck`, `typecheck-unit`, and `unit` targets (spec 001).

Both app generators give the e2e project `nx.implicitDependencies` on what it tests (`create-web-app`: the app and
`host-app`; `create-platform-app`: the app), so `nx affected` reaches the e2e project when those apps change; the
`dependsOn` build tasks alone add no project-graph edge (spec 013 research Q4).

Every generated project with a `typecheck` target (all but e2e projects) runs
`tsc -p tsconfig.json --pretty false && eslint-typed`: the TypeScript check, then `tools-lint`'s type-aware rules on
its production and tooling code ([ADR 0080](../../../docs/adr/0080-code-analysis-next-to-greptile.md)). A new
project needs no suppressions file: until it has a recorded finding, `eslint-typed` reads `tools-lint`'s shared
empty one.

## Layout of this project

One folder per generator under `src/<generator>/`: `generator.ts`, `schema.json`, `schema.d.ts`, templates under
`templates/<kind>/`, and unit tests in `tests/`. Shared checks (names, paths, tags, install) live in `src/shared/`.
Generators are registered in `generators.json`. Unit tests: `pnpm nx run tools-workspace-generators:unit`.

## Competencies

Rows in [docs/competencies.md](../../../docs/competencies.md); diagrams: the overview in that file (this project has
no diagram of its own yet, #14).

- Implemented:
  - Enforced module boundaries and layers (every generated project gets its tags): Built. Row: the same name in
    [1. System design and architecture](../../../docs/competencies.md#1-system-design-and-architecture).
  - Generated e2e projects carry the implicit dependencies that let `nx affected` reach them when an app they drive
    changes (#127): Built (spec 013 Phase 1). No row of its own.
  - PR gate: affected lint, typecheck, unit, functional, e2e, as the required `verify` check: Built (spec 013;
    required since spec 013's merge, [ADR 0065](../../../docs/adr/0065-github-actions-ci-and-cd.md)). Row: "PR gate:
    affected lint, typecheck, unit, functional, e2e and Lighthouse, ..." in
    [5. Cloud, CI and CD](../../../docs/competencies.md#5-cloud-ci-and-cd).
  - A generated platform app is a Node HTTP service with a health check and typed config whose `build.config.ts`
    bundles its npm packages, so `main.js` runs with no install: Built (spec 012 Phase 1, with a unit test); since
    #272 commit 4 its config is read with the shared settings reader. Row: "Node HTTP service with health check and
    typed config" in [3. Backend and API](../../../docs/competencies.md#3-backend-and-api).
  - Complexity limits in lint and type-aware rules in typecheck (every generated project's `typecheck` runs
    `eslint-typed`): Built (#255 commit 1). Row: "Complexity limits in lint and type-aware rules in typecheck, on
    production and tooling code" in
    [1. System design and architecture](../../../docs/competencies.md#1-system-design-and-architecture).
- Planned: nothing open for this project.

## Terms

- **Generator:** an Nx command that writes a new project from templates.
- **Implicit dependency:** a project-graph edge declared in `package.json` `nx.implicitDependencies`, for a link no
  import shows.
- **Affected:** Nx running tasks only for projects changed between two commits, and the projects that depend on them.
- **Type-aware rules, suppressions file:** see the [glossary](../../../docs/glossary.md).
- **Secret source, secret-name setting:** see the [glossary](../../../docs/glossary.md); the one interface every secret
  is read through, and a `*_SECRET` setting that names a secret in it, never the secret.
- More terms: [docs/glossary.md](../../../docs/glossary.md).
