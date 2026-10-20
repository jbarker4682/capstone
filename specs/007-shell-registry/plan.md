# Implementation Plan: Host and registry

**Branch**: `007-shell-registry` | **Date**: 2026-10-18 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/007-shell-registry/spec.md`

## Summary

A host at `/capstone` (React + TanStack Router) loads micro-frontends with Module Federation's
runtime from immutable versioned folders listed in a separately deployed `registry.json`.
`tools-build` builds web apps as federated remotes (`@module-federation/vite`), sharing their
`peerDependencies` (React) with the host and falling back to their own copies when versions don't
match. A new `tools-deploy` publishes builds to versioned folders and serves a local CDN for
development and e2e. Contract types, registry validation, and path resolution live in a new runtime
library `federation-core`. The design-system sample becomes the first real micro-frontend app. Spike:
every scenario passed ([research.md](./research.md)).

## Technical Context

**Language/Version**: TypeScript 7.0.2, ESM, React 19.3.1, Node ≥ 22.18

**Primary Dependencies**: `@module-federation/vite` 1.23.5 (tools-build), `@module-federation/runtime`
2.9.2 and `@tanstack/react-router` 1.170.45 (host), `zod` 4.6.5 (micro-frontend). **Approval
required** (research R10).

**Storage**: registry document (static JSON); local CDN folder `dist/cdn/`

**Testing**: unit (`tools-test-isolated`) for registry, resolution, overrides, federated options,
publish; e2e (`tools-test-e2e`) for the host against the local CDN; existing tools-build and
design-system e2e updated to load through the federation runtime

**Target Platform**: browsers (ES2022); Node 22 for tools

**Project Type**: web host app + micro-frontend app + runtime library + workspace tools

**Performance Goals**: each shared framework downloaded once per page; micro-frontend switch without
full reload; load failure shown within 10 s

**Constraints**: build output = JS + `mf-manifest.json` only, location-independent; versions immutable;
no shadow roots; plugins only for build/deploy needs (no Babel); tooling-only rule; no Nx plugins

**Scale/Scope**: 3 new projects + 1 new tool, tools-build federation mode, 2 existing e2e suites
adapted, constitution 1.6.0

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Pre-design | Post-design | Notes |
|---|---|---|---|
| I. Monorepo Discipline | PASS | PASS | New projects in workspace globs (`apps/web/ui/*/*` since Phase 4, `libs/*`, `tools/*`); no Nx plugins; host imports `federation-core` by entry point |
| II. Tooling Through Tool Projects | PASS (amended) | PASS | Federation plugin inside `tools-build`; publish/serve in `tools-deploy`; runtime contract in `libs/federation/core`; `@module-federation/runtime` is a runtime dependency of the host app (not tooling). Amendment 1.6.0 adds the build-plugin and build-output rules (R9) |
| III. Test-Backed Changes | PASS | PASS | Unit + e2e per story; existing suites kept green |
| IV. Strict, Minimal TypeScript | PASS | PASS | Typed contract; named exports; registry parsed from `unknown` with zod |
| V. Accessible UI & Bounded AI | PASS | PASS | Host views from the design system; axe 0; focus and announcements; no AI here |
| Tech & dependency constraints | PASS | PASS | All new deps listed for approval (R10) |

## Project Structure

### Documentation (this feature)

```text
specs/007-shell-registry/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── micro-frontend.md
│   ├── registry.md
│   └── deploy-cli.md
└── tasks.md             # /speckit-tasks
```

### Source Code (repository root)

```text
libs/federation/core/                 # runtime library `federation-core`
├── src/{index,contract,registry,resolve,overrides}.ts + *.unit.ts

tools/build/
├── src/web.ts                       # + federation (name, exposes ./mount, shared from peers)
├── src/plugins/output.ts            # post-build output check (JS + mf-manifest.json)
├── fixtures/{web,shell}/…           # web sample + test host load via the federation runtime
└── README.md                        # contract update

tools/deploy/                        # new tool `tools-deploy`
├── bin/{publish,release,serve-cdn}.js
└── src/{publish,release,serve,paths}.ts + *.unit.ts

apps/web/ui/host/
├── app/                             # web app `host-app`
│   ├── src/{main.tsx,router.tsx,loader.ts,slot.tsx,views/*.tsx}
│   ├── page/index.html              # page template (publish time)
│   ├── registry/local.json          # local registry (publish time)
│   └── build.config.ts (federation: off)
└── e2e/                             # e2e project `host-e2e` (host behavior)
    ├── playwright.config.ts
    ├── scripts/{cdn,deploy,build-fixtures,fixture-apps}.ts
    ├── fixtures/registry.json + fixtures/<name>/   # test micro-frontends (built by e2e-fixtures)
    └── tests/*.spec.ts

apps/web/ui/design-system-sample/app/  # first micro-frontend app `design-system-sample-app`

libs/design-system/fixtures/…        # e2e host loads via the federation runtime
.specify/memory/constitution.md      # 1.6.0
AGENTS.md, nx.json, pnpm-workspace.yaml
```

**Structure Decision**: build (tools-build) and deploy (tools-deploy) stay separate tools; contract
code is a runtime library; the host is an app that provides shared libraries but is not a remote.

## Complexity Tracking

| Item | Why Needed | Simpler Alternative Rejected Because |
|---|---|---|
| Module Federation | Shared frameworks with per-app fallback (user requirement 7) | Import maps have no fallback and need a vendor ESM pipeline (later rework) |
| New tool `tools-deploy` | Versioned publish + local CDN are deploy tooling (Constitution II) | Putting them in `tools-build` mixes build and deploy |
| Promoting the sample to an app | The host must not build another project's test fixture | Cross-project fixture reach-in |
| Post-build output check | Federation metadata is written after the bundle hook | The existing bundle-hook guard misses those files |
