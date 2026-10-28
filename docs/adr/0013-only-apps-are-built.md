# 0013. Only apps are built, with a transform-only Vite build

- Status: Accepted; partly superseded by [0027](0027-package-standards-and-license.md) (packages are built)
- Date: 2026-10-17
- Source: [spec 005](../../specs/005-finish-tools-build/spec.md) and
  [plan](../../specs/005-finish-tools-build/plan.md)

## Context

The workspace needs deployable output for two kinds of app: web micro-frontends and Node processes
(servers and workers). Libraries have no consumer outside the repo.

## Decision

- `tools-build` builds applications only, through one bin: `build web` or `build node`, with optional
  per-project settings in `build.config.ts`.
- Libraries are never built; apps bundle workspace library code from source.
- The build drives Vite 8 through its JS API (Rolldown bundler, Oxc strip-only transform). It strips
  types and never typechecks; `build` depends on `typecheck`, which reports type errors.
- `node` builds emit a runnable entry plus a manifest listing only production third-party
  dependencies (workspace libraries bundled, Node built-ins excluded).
- Each build starts from an empty output folder and fails without partial output, naming the file or
  package (unresolved imports, undeclared packages, CSS imports, oversized assets).

## Consequences

- No React Compiler, no Babel, no code generation in the build ([0017](0017-module-federation.md)
  allows plugins only for build or deploy needs).
- Publishable package builds are a separate concern (spec 009).

## Alternatives considered

From spec 005 research (R2, R6):

- Rspack with SWC: a second toolchain; its strength, Module Federation, was out of scope then.
- esbuild: oriented to CSS files for web, and a third engine.
- Vite for web plus tsdown for Node: two tools, while Vite's SSR build covered every Node check.
- A fully self-contained Node bundle: bundles CJS servers (such as `express` inside the MCP SDK),
  larger output, breaks native modules; kept as a possible later option.

Vite was chosen because it shares one bundler and transform engine with Vitest.
