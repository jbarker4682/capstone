# 0004. Tooling only through tool projects

- Status: Accepted
- Date: 2026-10-14
- Source: constitution Principle II; specs [001](../../../../specs/001-tooling-project-generator/spec.md) to
  [008](../../../../specs/008-ai-review-agents/spec.md)

## Terms

- **Tool project, ESLint, Design tokens:** see the [glossary](../../../glossary.md) (Tool project is under Tools
  project; ESLint is under ESLint, lint; Design tokens is under Design token).
- **`create-tooling-project`, `tools-build`, `tools-deploy`, `tools-design-tokens`, `tools-lint`, `tools-review`,
  `tools-workspace-generators`, Bin, Constitution, Generator (Nx), Hoisting, Nx plugin, Playwright, Playwright Test,
  Spec (FR, SC, research R), Vite, Vitest:** see the [ADR index](../../README.md#terms).

## Context

If every project depends on eslint, vitest, vite, or playwright directly, versions drift, configuration
is copied, and upgrades touch every project.

## Decision

Lint, build, test, design tokens, deploy, and review capabilities are first-class projects under
`tools/*` (`tools-lint`, `tools-build`, `tools-test-{common,isolated,e2e}`, `tools-design-tokens`,
`tools-deploy`, `tools-review`, `tools-workspace-generators`). Consumers call a tool's bin or exported
interface and never declare the underlying library. A tool also re-exports the types its consumers
need (for example `tools-test-e2e` re-exports Playwright's `Page`). A missing capability is added to
the tool, not to the consumer. The root `package.json` holds only `nx` and `typescript`.

The one exception: `vitest` and `@vitest/*` are hoisted, because browser-mode bundles resolve the
runner from the consumer's root ([0007](../workspace-and-boundaries/0007-one-version-per-dependency.md)).

## Consequences

- One place to upgrade, configure, and audit each tool.
- Each tool is tested like any other project.
- Tool projects are scaffolded with `create-tooling-project` ([0008](../workspace-and-boundaries/0008-workspace-generators.md)).

## Alternatives considered

Not recorded at the time; the usual options and why they do not fit:

- Root dev dependencies with shared configs: every project can still import the libraries directly,
  and the root becomes a dumping ground.
- Nx plugins: rejected by [0003](../workspace-and-boundaries/0003-no-nx-plugins.md).
