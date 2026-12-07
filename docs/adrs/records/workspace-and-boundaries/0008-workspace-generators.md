# 0008. Workspace generators, and libraries consumed from source

- Status: Accepted
- Date: 2026-10-14
- Source: [spec 001](../../../../specs/001-tooling-project-generator/spec.md) and
  [plan](../../../../specs/001-tooling-project-generator/plan.md)

## Terms

- **`{projectRoot}`, `create-tooling-project`, `tools-workspace-generators`, Feature folder, Generator (Nx), Spec (FR,
  SC, research R), Target (Nx), Type declarations, `.out-tsc`:** see the [ADR index](../../README.md#terms).
- **`type:tool` tag, Tag, Workspace glob:** see the
  [Workspace and Boundaries terms](../../workspace-and-boundaries-000.md#terms).
- **`schema.json`, `schema.d.ts`:** the two files that declare a generator's options: `schema.json` for Nx to validate
  them, `schema.d.ts` as the matching TypeScript type.
- **`generators.json`:** the file that lists a package's generators so Nx can find them by name.
- **Named export:** a value a module exports under its own name, as opposed to its one default export.
- **Consumed from source:** a consumer imports the library's TypeScript source and bundles it itself; the library has
  no build step of its own.

## Context

Every project must match workspace conventions (targets, tsconfig files, tags, dependencies) from its
first commit. Hand-made projects drift.

## Decision

- New projects are created by local Nx generators in `tools-workspace-generators`: one feature folder
  per generator under `src/<generator>/` with its own `schema.json`, `schema.d.ts`, and template
  files, registered in `generators.json`; shared logic lives in `src/shared/`.
- `create-tooling-project` creates `tools/<name>` (package `tools-<name with / as ->`), with exactly
  the targets `lint`, `typecheck`, `typecheck-unit`, `unit`, the `type:tool` tag, and starter source
  with named exports. It validates the name, refuses existing paths and paths outside the workspace
  globs, and leaves the workspace unchanged on error.
- Libraries and tools are never compiled to JavaScript. `typecheck` emits declarations to
  `{projectRoot}/.out-tsc`; a project's `package.json` exports resolve types from `.out-tsc` and
  runtime code from source.

## Consequences

- App, lib, and package generators follow the same layout (spec 009).
- Consumers bundle library source directly ([0013](../tooling-and-build/0013-only-apps-are-built.md)).

## Alternatives considered

Not recorded at the time; the usual options and why they do not fit:

- Nx's own library generators: they come with plugins ([0003](0003-no-nx-plugins.md)).
- Compiling libraries to `dist/`: a build step per library with no consumer outside the repo.
