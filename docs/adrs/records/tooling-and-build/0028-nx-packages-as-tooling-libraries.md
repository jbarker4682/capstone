# 0028. Nx packages as libraries inside tool projects

- Status: Accepted
- Date: 2026-10-26
- Source: constitution 2.1.0 Principle I; spec 009 Phase 3 ([#58](https://github.com/jbarker4682/capstone/issues/58)),
  research R6, R7

## Terms

- **Nx, `pnpm ls`:** see the [glossary](../../../glossary.md) (`pnpm ls` is under pnpm).
- **`@nx/devkit`, `@nx/enforce-module-boundaries`, `tools-deploy`, `tools-lint`, `tools-test-common`, CLI
  (command-line interface), Constitution, Generator (Nx), Nx packages (`@nx/*`), Nx plugin, Nx project, Project graph,
  Spec (FR, SC, research R), Target (Nx), Workspace root:** see the [ADR index](../../README.md#terms).
- **Executor:** code that Nx runs to carry out a target, in place of a `package.json` script.
- **`e2e-deploy`:** the `tools-test-e2e` bin that deploys built apps for an end-to-end test run.

## Context

Constitution 2.0.0 allowed three named Nx packages as libraries: `@nx/devkit` for generators,
`@nx/eslint-plugin` through `tools-lint`, and `@nx/js` through `tools-deploy`. Tools that needed
what Nx already provides (the workspace root, a project's folder by name) had to hand-write it:
`findWorkspaceRoot` exists in `tools-test-common` and `tools-deploy`, and spec 009's `e2e-deploy`
would have parsed `pnpm ls` output to find projects.

## Decision

Any `@nx/*` package MAY be used as a library inside `tools/*`, for example `@nx/devkit`'s
`workspaceRoot` and `createProjectGraphAsync()`. Nx packages MUST NOT be used as plugins or executors
that stand between Nx and a tool's own CLI, and are not used in apps, libraries, or packages.
[0003](../workspace-and-boundaries/0003-no-nx-plugins.md) stands: targets still come from `package.json` scripts.

## Consequences

- `tools-test-e2e`'s `e2e-deploy` finds projects through the Nx project graph.
- Hand-written helpers that duplicate Nx can be replaced ([#60](https://github.com/jbarker4682/capstone/issues/60)).
- Each new Nx package is still a dependency change that needs approval.

## Alternatives considered

- Keep the named list and add packages one by one: every native helper would need its own amendment.
- Hand-written helpers: duplicate what Nx already ships and drift from it.
