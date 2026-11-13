# Capstone

A capstone project that demonstrates core competencies in **web UI engineering** and **AI-driven
development**: a micro-frontend platform (a host that loads independently released apps at runtime),
an accessible design system, first-class tooling projects, and a spec-driven workflow in which AI
agents do the implementation under explicit human approval.

- [Purpose](#purpose)
- [Architecture](#architecture)
- [Repository layout](#repository-layout)
- [Technologies](#technologies)
- [Tooling projects](#tooling-projects)
- [Testing](#testing)
- [AI-assisted workflow](#ai-assisted-workflow)
- [Getting started](#getting-started)
- [Status and roadmap](#status-and-roadmap)
- [License](#license)

## Purpose

The repository is built to show, end to end, how a production-minded web platform is put together:

- **Independent delivery.** Each web app is built once, published to an immutable versioned folder,
and made live by changing one registry entry. No app (including the host) is rebuilt to release
another, and rolling back is pointing the entry at the previous version.
- **Accessibility as a gate.** Components are built on React Aria, `jsx-a11y` lint rules run on all UI,
and axe checks run in unit, functional, and end-to-end tests.
- **Tooling as code.** Lint, build, test, design tokens, and deploy are workspace projects with their
own bins and tests, so every app uses them the same way and upgrades happen in one place.
- **AI-driven development, with guardrails.** Features are specified with Spec Kit, implemented by AI
agents (Claude Code, Cursor) under an operating contract (`AGENTS.md`), and delivered as one GitHub
issue, branch, and squash-merged pull request per phase.

## Architecture

```mermaid
flowchart LR
  subgraph Build["Build (per app)"]
    SRC[app source] -->|tools-build: build web| DIST["dist/{projectRoot}/<br/>main.js, remoteEntry.js,<br/>chunks/, mf-manifest.json"]
  end
  subgraph Deploy["Deploy (tools-deploy)"]
    DIST -->|publish| VER["<cdn>/<app-id>/<version>/<br/>(immutable)"]
    REG[registry/*.json] -->|release: validate| LIVE["<cdn>/registry.json"]
  end
  subgraph Browser
    PAGE["/capstone page"] --> HOST[host-app]
    HOST -->|1. fetch + validate| LIVE
    HOST -->|2. resolve URL to entry| ENTRY[registry entry]
    HOST -->|3. load mf-manifest.json + ./mount| VER
    HOST -->|4. mount / unmount| MFE[micro-frontend<br/>in its container]
    HOST -. shared singletons:<br/>React, React DOM, TanStack Router .-> MFE
  end
```

1. **Build.** `build web` turns each micro-frontend into a Module Federation remote: JavaScript plus a

   federation manifest, no HTML or CSS, usable from any folder.
2. **Publish.** `publish` copies the files a browser needs into `<cdn>/<app-id>/<version>/`. Existing

   versions are never overwritten.
3. **Release.** `release` validates a registry document (ids, paths, locations, nothing unpublished)

   and makes it the live `registry.json`. This is the only step that changes what users see.
4. **Run.** The host page loads the registry, maps the URL to the entry that owns it, loads that

   entry's `./mount` module through `@module-federation/runtime`, and calls `mount(container, props)`.
    Leaving the entry calls `unmount`. React and the router are provided by the host once.
5. **Contain failures.** A missing bundle, a wrong module shape, a throwing `mount`, a reported fatal

   error, or a 10 s timeout replaces only that app with an error view and "Try again".

Details: [docs/architecture/micro-frontends.md](docs/architecture/micro-frontends.md).
Why it is built this way: the [architecture decision records](docs/adr/README.md).

## Repository layout

```text
apps/web/ui/<name>/app     web app (Nx project <name>-app), a thin wrapper around its page
apps/web/ui/<name>/e2e     its end-to-end tests and test micro-frontends (<name>-e2e)
apps/platform/<name>/app   Node service (platform-<name>-app), optional e2e beside it
libs/web/pages/<name>      a web app's page (<name>-page): the screen and its feature folders
libs/<family>/<group>/<name>  libraries by family (web, platform, runtime-agnostic), group (scope), and layer
libs/*                     earlier libraries (design system, federation contract, model client), moving in #13
packages/<name>            publishable MIT packages (@jrb-capstone/<name>), built into their own dist/
tools/*                    tooling projects (lint, build, test, design tokens, deploy, review, generators)
specs/NNN-*                Spec Kit specifications, plans, tasks, and research per feature
.specify/                  Spec Kit templates, scripts, and the project constitution
.claude/, .cursor/         agent skills, commands, and rules
```

| Project | Path | Role |
|---|---|---|
| `host-app` | `apps/web/ui/host/app` | the site shell at `/capstone` ([README](apps/web/ui/host/app/README.md)) |
| `host-e2e` | `apps/web/ui/host/e2e` | host behavior end to end, with its own test micro-frontends |
| `design-system-sample-app` | `apps/web/ui/design-system-sample/app` | a micro-frontend built from the design system |
| `design-system` | `libs/design-system` | accessible components ([README](libs/design-system/README.md)) |
| `federation-core` | `libs/federation/core` | host/micro-frontend contract, registry, routing, overrides ([README](libs/federation/core/README.md)) |
| `ollama-lib` | `libs/ollama` | local-model client (early: a structured-output smoke script) |
| `platform-shared-logging` | `libs/platform/shared/logging` | JSON-line logging with request IDs for platform code ([README](libs/platform/shared/logging/README.md)) |
| `tools-*` | `tools/*` | see [Tooling projects](#tooling-projects) |

The live list is always `pnpm nx show projects`. New projects come from the generators
([README](tools/workspace/generators/README.md)); the layout and its reasons are
[ADR 0025](docs/adr/0025-project-layout.md), and lint enforces the boundaries between projects
([ADR 0026](docs/adr/0026-module-boundaries.md)).

## Technologies

### Nx (monorepo task runner), without plugins

Nx runs every task, caches results (locally and in Nx Cloud), and computes `affected` projects from
the project graph. Targets are inferred from each project's `package.json` scripts; **no Nx plugins**
are used, so a project's build and test behavior is visible in its own manifest and comes from the
workspace's tools rather than from generated configuration.

### pnpm workspaces and catalog

pnpm gives strict, non-hoisted `node_modules` (a project can only import what it declares). Shared
versions live once in the `catalog:` of `pnpm-workspace.yaml`; `overrides` force single instances of
React and axe-core across the workspace; pnpm's minimum release age holds back brand-new package versions
(exceptions are listed in `minimumReleaseAgeExclude`). The
root `package.json` holds only `nx` and `typescript`.

### TypeScript (strict, ESM only)

TypeScript 7 in strict mode everywhere, ESM only, named exports. `any`, `@ts-ignore`, and
`eslint-disable` are not allowed; `unknown` with narrowing is. Type checking is its own Nx target
(`typecheck`, plus `typecheck-unit`, `typecheck-functional`, `typecheck-e2e` for test code), and
builds only strip types, so type errors never hide behind a passing build.

### Vite 8 (Rolldown + Oxc)

`tools-build` drives Vite's JS API for both web micro-frontends and Node processes. Rolldown bundles
and Oxc strips TypeScript and JSX, without Babel. Web builds emit JavaScript only; styles are created
in code from design tokens.

### Module Federation

`@module-federation/vite` turns each web app into a remote with a manifest; the host uses
`@module-federation/runtime` to register and load remotes at runtime from registry locations. Shared
libraries (the app's `peerDependencies`) are singletons the host provides, so React is downloaded once.
Chosen over import maps because it handles shared-library negotiation and manifests out of the box.

### React 19 and TanStack Router

React renders the host and the apps. TanStack Router gives the host typed routes, route loaders for
the registry and module loading, pending and error states, and intent-based preloading (hovering or
focusing a link starts downloading its app). One catch-all route per entry keeps an app mounted while
the user moves within its paths.

### React Aria Components and design tokens (Terrazzo)

The design system builds on React Aria for behavior, keyboard support, and ARIA semantics, and styles
components only from design tokens. `tools-design-tokens` uses Terrazzo to turn DTCG token files into
a typed TypeScript module with light and dark themes. Styles are added when components render, scoped
to their container, and removed on unmount, so two micro-frontends never affect each other's styles.

### ESLint 10 and jsx-a11y

One flat config in `tools-lint` (with `typescript-eslint` and `eslint-plugin-jsx-a11y`) used by every
project through the tool's `eslint` bin. It also enforces the module boundaries (tags, a rule table through
`@nx/enforce-module-boundaries`, and file cycles with `import-x/no-cycle`). Zero warnings is part of the
definition of done.

### Vitest 5

`tools-test-isolated` provides Vitest for **unit** tests (Node, or jsdom by opt-in; `*.unit.ts` in a `tests/` folder next to the code) and
**functional** tests (Vitest browser mode in real Chromium via Playwright, under `tests/functional`).

### Playwright and axe-core

`tools-test-e2e` provides Playwright for **end-to-end** tests against built, deployed output, plus
`checkA11y` (axe-core) and re-exported Playwright types. One axe-core version serves all three test
levels.

### Zod

Validates untrusted data at boundaries: the registry document in `federation-core`, and model output
in `ollama-lib`.

### Ollama and MCP

`ollama-lib` is the start of the AI integration: a local model (Ollama) asked for structured output
validated with Zod, isolated behind a library so apps never call model providers directly. The MCP SDK
is in the catalog for the upcoming agent chat app.

## Tooling projects

Every capability a project needs (lint, build, test, tokens, deploy) comes from a tool project's bin;
projects never depend on `eslint`, `vite`, `vitest`, or `playwright` directly. Tool code never ships
in an application's runtime output.

| Tool | Bin(s) | Docs |
|---|---|---|
| `tools-lint` | `eslint` | [docs/tooling](docs/tooling/README.md#tools-lint) |
| `tools-build` | `build web`, `build node`, `build package`, `check-package` | [README](tools/build/README.md) |
| `tools-design-tokens` | `design-tokens` | [README](tools/design-tokens/README.md) |
| `tools-deploy` | `publish`, `release`, `serve-cdn`, `publish-package` | [README](tools/deploy/README.md) |
| `tools-test-common` | (shared browser and axe helpers) | [docs/tooling](docs/tooling/README.md#tools-test-common) |
| `tools-test-isolated` | `vitest` | [docs/tooling](docs/tooling/README.md#tools-test-isolated) |
| `tools-test-e2e` | `playwright`, `serve-static`, `e2e-fixtures`, `e2e-deploy` | [docs/tooling](docs/tooling/README.md#tools-test-e2e) |
| `tools-review` | `review` (plan critique and PR review checks) | [README](tools/review/README.md) |
| `tools-workspace-generators` | Nx generators `create-web-app`, `create-platform-app`, `create-library`, `create-package`, `create-tooling-project` | [README](tools/workspace/generators/README.md) |

Overview: [docs/tooling/README.md](docs/tooling/README.md).

## Testing

| Level | Runner | Runs in | Where | Target |
|---|---|---|---|---|
| unit | Vitest | Node (jsdom by opt-in) | `src/**/tests/*.unit.ts` | `unit` |
| functional | Vitest browser mode | Chromium | `tests/functional/` | `functional` |
| end to end | Playwright | Chromium, against deployed output | `tests/e2e/` or an `<name>-e2e` project | `e2e` |

New behavior ships with tests and bug fixes with a regression test. End-to-end suites follow the
CI shape **build → deploy → test**: Nx builds the apps, a deploy step publishes them to a test CDN,
and Playwright only serves and tests. Reports go to `dist/reports/{projectRoot}/{unit|functional|e2e}/`.

Details: [docs/testing/strategy.md](docs/testing/strategy.md).

## AI-assisted workflow

```mermaid
flowchart LR
  S[/speckit-specify/] --> C[/speckit-clarify/] --> P[/speckit-plan/] --> T[/speckit-tasks/]
  T --> M["milestone start<br/>(issue + branch)"] --> I["/speckit-implement<br/>one phase"]
  I --> A{{plan approved?}} -->|yes| E[edit + verify] --> F["milestone finish<br/>(commit, PR)"] --> G["merge<br/>(explicit)"]
```

- **Spec Kit** turns a feature description into `spec.md`, `plan.md`, `research.md`, contracts, and a
phased `tasks.md` under `specs/NNN-*`, checked against the project constitution
(`.specify/memory/constitution.md`).
- `AGENTS.md` is the operating contract for every agent (Claude Code reads it through `CLAUDE.md`):
no edits without an approved plan, stop on any failing target, a fixed definition of done, and
hard limits (no history rewrites, no secrets, no new dependencies without approval).
- **Milestone workflow**: one GitHub issue per spec phase in the spec's milestone, one branch and one
squash-merged pull request per issue; every change to tracked files is tied to an issue.
- **Context tools**: the Nx MCP server for project-level questions and graphify (a knowledge graph of
the code) for code-level questions.

Details: [docs/ai-workflow/README.md](docs/ai-workflow/README.md).

## Getting started

Requirements: Node 22.23.4 or later, pnpm (version pinned in `package.json`), Docker (functional and e2e tests),
gitleaks v8.30.1 on the PATH (the pre-commit hook refuses every commit without it;
[install](https://github.com/gitleaks/gitleaks#installing)), and `jq` (the agent hooks,
[ADR 0058](docs/adr/0058-repo-agent-settings-tracked.md)). `pnpm install` turns on the pre-commit hook in `.githooks/`
(secret scan, then generated schema files up to date and staged); if it was skipped, run `pnpm run prepare`.

```bash
pnpm install
pnpm nx run tools-test-common:install-browsers          # Chromium for functional and e2e tests

pnpm nx affected -t lint typecheck typecheck-unit unit typecheck-functional functional
pnpm nx run host-e2e:e2e                                # builds, deploys to a test CDN, tests
```

Run the site locally: see [host-app's README](apps/web/ui/host/app/README.md#run-locally).

## Status and roadmap

| Spec | Delivered |
|---|---|
| 001 | `tools-workspace-generators`: scaffold a tooling project |
| 002 – 004 | `tools-test-isolated` (unit, functional) and `tools-test-e2e` |
| 005 | `tools-build`: web micro-frontends and Node processes |
| 006 | `design-system` and `tools-design-tokens` |
| 007 | `host-app`, `federation-core`, `tools-deploy`: host and registry |
| 008 | `tools-review`: cross-family AI review of plans (Grok and Gemini, through their APIs) and pull requests (Greptile) |
| 009 (in progress) | generators for web apps, platform apps, libraries, and packages; module boundaries; package build, checks, and dry-run release |

Next (GitHub `Backlog` milestone): registry discovery without hand-written registry files
([#9](../../issues/9)), the agent chat app and feature libraries ([#10](../../issues/10)), Storybook
([#11](../../issues/11)), GitHub Actions CI ([#18](../../issues/18)), and a cleanup spec
([#13](../../issues/13)) with a documentation pass ([#14](../../issues/14)).

## Terms

- **gitleaks:** a scanner that finds secrets (keys, tokens, passwords) in files and git history.
- **Pre-commit hook:** a script git runs before each commit; a non-zero exit stops the commit.
- **jq:** a command-line JSON processor.
- The rest of this README's terms (Nx, affected, module federation, and others) and their plain-words definitions:
  [docs/glossary.md](docs/glossary.md). Backfilling a full Terms section here is #152.

## License

All rights reserved; see [LICENSE](LICENSE).
