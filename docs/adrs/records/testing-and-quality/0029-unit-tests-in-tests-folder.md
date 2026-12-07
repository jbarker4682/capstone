# 0029. Unit tests in a tests folder next to the file they test

- Status: Accepted
- Date: 2026-10-26
- Source: owner decision during spec 009 Phase 3 ([#58](https://github.com/jbarker4682/capstone/issues/58));
  redesign tracked in [#12](https://github.com/jbarker4682/capstone/issues/12)

## Terms

- **Nx `production` input, E2e (end-to-end) test:** see the [glossary](../../../glossary.md) (Nx `production` input is
  under Nx named input).
- **`*.unit.ts`, `nx.json`, `targetDefaults`, Functional test, Spec (FR, SC, research R), Storybook, Unit test:** see
  the [ADR index](../../README.md#terms).
- **Glob:** a file-path pattern with wildcards, such as `src/**/*.unit.ts`.
- **Co-located test:** a test file kept in the same folder as the source file it tests.
- **Generated project:** a project created by one of the workspace's generators.
- **Include pattern:** the glob that tells a test tool which files are its tests.

## Context

Unit tests sit beside their source (`src/foo/bar.unit.ts`), which crowds source folders. The full test
layout redesign (#12) is shelved until the Storybook spec, but every new file written before then in the
old layout is one more file to move later.

## Decision

New unit tests go in a `tests/` folder next to the file they test: `src/foo/bar.ts` →
`src/foo/tests/bar.unit.ts`. Helper files in that folder are also named `*.unit.ts`, so the existing
`src/**/*.unit.ts(x)` globs keep them out of typecheck output, the Nx `production` input, and package
builds. Generated projects follow the same rule. Existing co-located tests stay until #12 moves them.

Functional and e2e tests keep their places until #12: functional in `<projectRoot>/tests/functional/`,
e2e in a separate `<name>-e2e` project ([0020](../workspace-and-boundaries/0020-app-layout.md)). The owner's direction for
functional tests is the lowest folder of the feature (`src/<feature>/tests/functional/`), which needs the
functional tool's include pattern widened.

## Consequences

- No config change: every tool and `nx.json` already matches `src/**/*.unit.ts(x)`.
- A helper in `tests/` named otherwise would count as production source; widening the globs to
  `src/**/tests/**` is part of #12.
- Until #12, a project can hold both layouts.

## Alternatives considered

- Test file beside the source (`src/foo/bar.unit.ts`): today's layout; crowds source folders.
- One project-root tree (`tests/unit/foo/bar.unit.ts`): separates a test from what it tests.
- Wait for #12: every file written meanwhile moves later.
