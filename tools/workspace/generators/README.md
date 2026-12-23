# tools-workspace-generators

Local Nx generators that create every kind of project in the layout of
[ADR 0025](../../../docs/adrs/records/workspace-and-boundaries/0025-project-layout.md), with its tags, scripts, configs, and a starter that passes lint,
typecheck, and tests as generated.

```bash
pnpm nx g tools-workspace-generators:<generator> <name> [options]
```

- **Options:** Every generator also takes `--dry-run` (Nx: shows the files, writes nothing) and `--skipInstall`
  (default `false`; otherwise `pnpm install` runs after the files are written).
- **Checks first:** Every check runs before the first write, so an invalid option or a taken path or package name
  stops with a message and leaves the workspace unchanged.
- **Names:** Names are one lowercase segment (letters, digits, single hyphens, starting with a letter), except
  `create-tooling-project`'s path. `shared` and `tooling` are reserved scopes, so no app may use them as its name.

---

## How it fits together

[View in Mermaid Chart](https://mermaid.ai/d/5617e763-aacd-4941-b2d7-8daae4e08e25)

```mermaid
flowchart TB
  CMD["pnpm nx g tools-workspace-generators:GENERATOR NAME"] --> REG["generators.json<br/>the five generators"]
  REG --> GEN["src/GENERATOR/generator.ts<br/>options from schema.json"]
  GEN --> CHK["every check before the first write (src/shared/):<br/>names, paths, tags,<br/>a taken path or package name"]
  LAYERS["layer table FAMILY_LAYERS<br/>(tools-lint/boundaries)"] -- "create-library" --> CHK
  CHK -- "a check fails" --> STOP["message,<br/>workspace unchanged"]
  CHK -- "all pass" --> TPL["templates/KIND/<br/>files with tags, scripts, configs and a starter"]
  TPL --> OUT["the new project or projects:<br/>web app, page and e2e; platform app and e2e;<br/>library; package; tooling project"]
  TPL -- "create-web-app" --> REGL["an entry in the host's<br/>registry/local.json"]
  OUT --> INST["pnpm install<br/>unless --skipInstall"]
```

---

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
`/<name>-app/0.0.1/`. `--title` is the display name (default: the name in Title Case).

With `--e2e`, an e2e project that deploys the app and the host to its test CDN (`e2e.deploy.json`) and opens the app
through the host. Refused: a registry id that exists, or a path that equals or overlaps another entry's
(`/capstone/chat` and `/capstone/chat/room` overlap; `/capstone/chatbot` does not).

### `create-platform-app <name> [--e2e]`

A Node service on `node:http`:

- **Configuration:** validated configuration (`PORT`, `SHUTDOWN_TIMEOUT_MS`, `LOG_LEVEL`; every bad value reported at
  once, exit 1 before listening), read with the shared settings reader `runtime-agnostic-shared-config` (a dependency
  of every generated app).
- **Secrets:** its `config.ts` notes that a secret is never a setting's value, only named by a `*_SECRET` setting and
  read at run time through the secret source
  ([ADR 0089](../../../docs/adrs/records/security-and-auth/0089-secrets-off-the-file-system.md)).
- **Service:** `GET /health`, a request ID on every request and log line (`x-request-id`), JSON logs through
  `platform-shared-logging`, and graceful shutdown on SIGTERM/SIGINT.
- **Build:** Its `build.config.ts` sets `bundleDependencies: true`, like every platform app, so `main.js` carries the
  npm packages its libraries import (OpenTelemetry through `platform-shared-logging`) and
  `node dist/apps/platform/<name>/app/main.js` runs with no install.
- **E2e:** With `--e2e`, an e2e project that starts the built `main.js` on port 4360.

### `create-library <name> --family <web|platform|runtime-agnostic> --group <group> --layer <layer>`

| Family | Runtime | Layers |
|---|---|---|
| `web` | `runtime:browser` | `feature`, `ui`, `data-access`, `util` |
| `platform` | `runtime:node` | `domain`, `application`, `adapters`, `api`, `util` |
| `runtime-agnostic` | `runtime:agnostic` | `contracts`, `util` |

The group is the scope (`shared` means `scope:shared`). The web group `pages` is reserved for pages, and a group may
not be a family or layer name. Web `feature` and `ui` libraries get a React component starter and functional tests.
The layer table comes from `tools-lint`, the same table the boundary rules use
([ADR 0026](../../../docs/adrs/records/workspace-and-boundaries/0026-module-boundaries.md)).

### `create-package <name> --description <text> [--runtime <agnostic|node|browser>]`

An MIT package that builds into its own `dist/` (`build package`), passes `package-check`, and dry-runs a release
(`nx-release-publish` is `publish-package --dry-run`), with `LICENSE` (owner from the root `package.json` `author`),
`README.md`, `repository` (from the root `package.json`), and the initial API report `api/<name>.api.md`.

The runtime defaults to `agnostic`; node and agnostic packages set `engines.node`
([ADR 0027](../../../docs/adrs/records/workspace-and-boundaries/0027-package-standards-and-license.md)).

### `create-tooling-project <name> [--description <text>]`

A tool project at `tools/<name>`, where `/` nests (`test/unit` → `tools/test/unit`, `tools-test-unit`), with `lint`,
`typecheck`, `typecheck-unit`, and `unit` targets (spec 001).

Both app generators give the e2e project `nx.implicitDependencies` on what it tests (`create-web-app`: the app and
`host-app`; `create-platform-app`: the app), so `nx affected` reaches the e2e project when those apps change; the
`dependsOn` build tasks alone add no project-graph edge (spec 013 research Q4).

Every generated project with a `typecheck` target (all but e2e projects) runs
`tsc -p tsconfig.lib.json --pretty false && eslint-typed`: the TypeScript check, then `tools-lint`'s type-aware rules on
its production and tooling code ([ADR 0080](../../../docs/adrs/records/testing-and-quality/0080-code-analysis-next-to-greptile.md), amended by [ADR 0105](../../../docs/adrs/records/tooling-and-build/0105-editor-source-resolution-via-custom-conditions.md)).

A new project needs no suppressions file: until it has a recorded finding, `eslint-typed` reads `tools-lint`'s shared
empty one.

---

## Layout of this project

One folder per generator under `src/<generator>/`: `generator.ts`, `schema.json`, `schema.d.ts`, templates under
`templates/<kind>/`, and unit tests in `tests/`. Shared checks (names, paths, tags, install) live in `src/shared/`.
`src/tests/templates-lint.unit.ts` renders every template and lints each rendered project with this project's lint
config, failing on any error or warning. Generators are registered in `generators.json`. Unit tests:
`pnpm nx run tools-workspace-generators:unit`.

---

## Competencies

What this project does for items of the [competency register](../../../docs/competencies.md), which alone holds each
item's status and target. Diagrams: ["How it fits together"](#how-it-fits-together) above and the
[architecture overview](../../../docs/competencies.md#architecture-overview-c4-container-level).

### Implemented

- **[Enforced module boundaries and layers](../../../docs/competencies.md#enforced-module-boundaries-and-layers):** every generated project
  gets its tags.
- **[PR gate: affected checks, started by hand, a required `verify` status](../../../docs/competencies.md#pr-gate-affected-checks-started-by-hand-a-required-verify-status):**
  affected lint, typecheck, unit, functional, e2e, as the required `verify` check (spec 013;
  [ADR 0065](../../../docs/adrs/records/cloud-and-delivery/0065-github-actions-ci-and-cd.md)).
- **[Node HTTP service with health check and typed config](../../../docs/competencies.md#node-http-service-with-health-check-and-typed-config):**
  a generated platform app is a Node HTTP service with a health check and typed config whose `build.config.ts`
  bundles its npm packages, so `main.js` runs with no install (spec 012, with a unit test); since #272 its config is
  read with the shared settings reader.
- **[Complexity limits in lint, type-aware rules in typecheck](../../../docs/competencies.md#complexity-limits-in-lint-type-aware-rules-in-typecheck):**
  every generated project's `typecheck` runs `eslint-typed` (#255).
- **Implicit dependencies:** generated e2e projects carry the implicit dependencies that let `nx affected` reach them
  when an app they drive changes (#127, spec 013).

### Planned

Nothing open for this project.

---

## Terms

Shared repository terms are defined in the [glossary](../../../docs/glossary.md).
