# 0003. No Nx plugins; targets come from package.json scripts

- Status: Accepted; refined by [0028](../tooling-and-build/0028-nx-packages-as-tooling-libraries.md) (Nx packages as libraries inside tool projects)
- Date: 2026-10-14
- Source: constitution Principle I; `AGENTS.md` §1

## Terms

- **Nx, Tool project:** see the [glossary](../../../glossary.md) (Tool project is under Tools project).
- **`@nx/devkit`, `AGENTS.md`, `nx.json`, `targetDefaults`, `tools-workspace-generators`, Constitution, Generator
  (Nx), Nx packages (`@nx/*`), Nx plugin, Playwright, Playwright Test, Target (Nx), Vite:** see the
  [ADR index](../../README.md#terms).
- **Manifest (`package.json`):** see the
  [Workspace and Boundaries terms](../../workspace-and-boundaries-000.md#terms).
- **Tool bin:** a command-line program that one of the workspace's tool projects provides and a project's
  `package.json` script calls.
- **`dependsOn`:** an Nx target setting that names the targets that must run first.

## Context

Nx plugins infer targets and generate configuration from conventions they own. That hides how a
project builds and tests, and ties upgrades to plugin releases.

## Decision

No Nx plugins are added. Each project's targets are inferred from the scripts in its own
`package.json`, which call workspace tool bins (see [0004](../tooling-and-build/0004-tooling-through-tool-projects.md)).
Shared target settings (inputs, outputs, `dependsOn`, caching) live in `nx.json` `targetDefaults`.

## Consequences

- A project's behavior is visible in its own manifest.
- Capabilities a plugin would give (build, test, lint, deploy) are built as tool projects instead.
- `@nx/devkit` is used by `tools-workspace-generators`; it is a library, not a plugin.

## Alternatives considered

Not recorded at the time; the usual options and why they do not fit:

- `@nx/vite`, `@nx/js`, `@nx/playwright` and similar plugins: faster to start, but configuration is
  inferred out of sight and every project depends on plugin conventions.
