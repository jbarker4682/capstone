# 0010. One accessibility engine at every test level

- Status: Accepted
- Date: 2026-10-14
- Source: specs [002](../../../../specs/002-finish-tools-test-unit/spec.md) US3,
  [003](../../../../specs/003-finish-tools-test-functional/spec.md) FR-007,
  [004](../../../../specs/004-finish-tools-test-e2e/spec.md) FR-005, FR-006; constitution Principle V

## Terms

- **Catalog (pnpm), Override (pnpm), E2e (end-to-end) test:** see the [glossary](../../../glossary.md).
- **`tools-test-common`, axe-core (axe), Constitution, Functional test, Playwright, Playwright Test, Spec (FR, SC,
  research R), Test level (unit, functional, e2e):** see the [ADR index](../../README.md#terms).
- **jsdom:** see the [Testing and Quality terms](../../testing-and-quality-000.md#terms).
- **`toHaveNoViolations` matcher:** the test assertion that fails when an accessibility check reports any violation.
- **`color-contrast`:** the axe-core rule that checks text has enough contrast against its background.
- **`@axe-core/playwright`:** the package that runs axe-core on a page opened by Playwright, the browser automation
  library.
- **`jsx-a11y`:** an ESLint plugin whose lint rules check JSX markup for accessibility mistakes.
- **vi-axe:** an accessibility-check library for one test level that cannot load in a browser; no longer used here.

## Context

Accessibility is a core competency of the project. Checks at different levels using different
engines or versions would disagree about the same markup.

## Decision

axe-core, at one catalog version forced by a workspace override, is the only rule engine. One
`toHaveNoViolations` matcher and one violation formatter (in `tools-test-common`) serve unit,
functional, and e2e tests, with the same message format at every level. Unit checks in jsdom turn off
`color-contrast`, because jsdom has no layout engine; functional and e2e checks in a real browser cover
that rule, so a unit pass is not full coverage. E2E
pages are checked through `@axe-core/playwright` with an adapter to the shared matcher. `jsx-a11y`
lint rules run on all UI.

## Consequences

- vi-axe was dropped (it cannot load in a browser) in favor of a small layer on axe-core.

## Alternatives considered

- Per-level libraries (vi-axe, `@axe-core/playwright` defaults): different versions and messages.
