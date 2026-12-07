# 0009. Test tools split by execution model

- Status: Accepted
- Date: 2026-10-15
- Source: specs [002](../../../../specs/002-finish-tools-test-unit/spec.md),
  [003](../../../../specs/003-finish-tools-test-functional/spec.md),
  [004](../../../../specs/004-finish-tools-test-e2e/spec.md)

## Terms

- **E2e (end-to-end) test:** see the [glossary](../../../glossary.md).
- **`tools-test-common`, Bin, CI (continuous integration), Entry point, Functional test, Hash, Playwright, Playwright
  Test, Spec (FR, SC, research R), Storybook, Vitest:** see the [ADR index](../../README.md#terms).
- **`node --test`, Execution model, Headless Chromium, jsdom:** see the
  [Testing and Quality terms](../../testing-and-quality-000.md#terms).
- **Test globals:** test functions such as `describe`, `it` and `expect` that a test file can use without importing
  them.

## Context

The workspace has three test levels: unit (pure logic), functional (a project's behavior, rendered
in a browser), and end to end (user flows against running apps). Unit and functional tests share a
runner; end-to-end tests need a running application.

## Decision

- `tools-test-isolated` (`tools/test/isolated`) runs tests that need no running application: `unit`
  (Vitest, Node by default, jsdom by opt-in, files `src/**/*.unit.ts`) and `functional` (Vitest browser
  mode in headless Chromium through Playwright, React support, files `tests/functional/**`). One
  `vitest` bin, separate config entry points and typing presets per level, test globals without imports.
- `tools-test-e2e` (`tools/test/e2e`) runs `e2e` with Playwright Test against a started app, Chromium
  by default, trace on failure, one retry on CI.
- `tools-test-common` holds what both share (accessibility matcher and formatter, browser-installed
  check, report paths) and tests itself with `node --test`, so it does not depend on the tools that
  depend on it.
- Each level's typecheck (`typecheck-unit`, `typecheck-functional`, `typecheck-e2e`) sees only its own
  globals.

## Consequences

- Changing functional-only tool code does not invalidate other projects' cached unit typechecks.
- `tools-test-unit` and `tools-test-functional` (spec 001 skeletons) were merged into
  `tools-test-isolated` with history kept.
- Stories-as-tests will be another entry point of `tools-test-isolated` (Storybook spec, #11).

## Alternatives considered

- One tool per level: two Vitest installations and duplicated accessibility code.
- Importing shared helpers from `tools-test-isolated` into the e2e tool: every app's `e2e` cache would
  hash all of the isolated tool's source.
