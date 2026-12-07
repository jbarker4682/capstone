# 0002. Nx monorepo on pnpm workspaces

- Status: Accepted
- Date: 2026-10-14
- Source: initial setup (9eb7841); constitution Principle I

## Terms

- **Nx, pnpm, `nx affected`:** see the [glossary](../../../glossary.md) (`nx affected` is under Affected).
- **Constitution, Entry point, Hoisting, Package, pnpm workspaces, Project graph:** see the
  [ADR index](../../README.md#terms).
- **Workspace glob:** see the [Workspace and Boundaries terms](../../workspace-and-boundaries-000.md#terms).
- **Monorepo:** one repository that holds many projects, each built and tested on its own.
- **Polyrepo:** one repository per project, the opposite of a monorepo.

## Context

The capstone holds many independently built and tested projects (apps, libraries, tools) that must
share versions and conventions, and verification should only run what a change affects.

## Decision

The repository is an Nx monorepo on pnpm workspaces. npm and yarn are not used. Projects are found
through the `packages:` globs in `pnpm-workspace.yaml`; code lives in `apps/*` (deployables),
`libs/*` (shared code), `packages/*` (publishable units), and `tools/*` (tooling). Every project is
independently buildable and testable and is consumed only through its entry point, never by deep
imports into its `src/`.

## Consequences

- `nx affected` computes the projects a change touches from the project graph; it is the default
  verification command.
- pnpm's isolated `node_modules` means a project can import only what it declares, which keeps the
  graph honest.
- A new project kind needs a matching workspace glob, which is an approval-gated change.

## Alternatives considered

Not recorded at the time; the usual options and why they do not fit:

- Polyrepo: no shared versions or atomic cross-project changes.
- npm or yarn workspaces: weaker isolation (hoisting lets undeclared imports work by accident).
