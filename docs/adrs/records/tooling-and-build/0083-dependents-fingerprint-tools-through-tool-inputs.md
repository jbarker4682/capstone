# 0083. Dependents fingerprint tools through tool inputs, not tool source

- Status: Accepted
- Date: 2026-11-22
- Source: issue #289 (the Nx cache audit); report docs/issues/284-sonar-required-check/nx-cache-audit.md

## Terms

- **Named input, `^` prefix, task plan, tool inputs, `forDependents`, cache hit / miss:** see the
  [glossary](../../../glossary.md).

## Context

`build` used `^production`, which fingerprints the source of every dependency, developer tools included, so a
test-tool change (#283) re-ran every app build. Tools never reach an app's output (AGENTS.md section 1), and the
tool a build runs is already fingerprinted by `tool-build`. Generated design tokens are gitignored, so no input
saw them. The Nx inputs reference offers no way to apply `^production` to only some dependencies.

## Decision

1. A named input `forDependents` is what a project's dependents' builds fingerprint of it: `production` by
   default; a tool with a tool input sets it to `packageJson` in its own `package.json`. `build` uses
   `^forDependents`.
2. Tests keep `^production`: they may import tool helpers that no tool input lists.
3. `build` also fingerprints dependent tasks' generated output (`**/src/generated/**`).
4. Tool inputs exclude the tool's own `*.unit.ts` files.

## Consequences

- A change to tools-build, tools-deploy, tools-lint, tools-test-common, tools-test-e2e or tools-test-isolated
  re-runs builds only through `tool-build`.
- A new tool that apps run in `build` needs its files in that target's inputs and its own `forDependents`.
- tools-design-tokens, tools-observability and tools-schema keep `production`; narrowing them needs a tool
  input first.
- A token-only change rebuilds the apps that use it.
