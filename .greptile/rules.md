# Capstone Code Review Standards

Apply the repository operating contract in `AGENTS.md` (loaded via `.greptile/files.json`, especially section 0 pluggable-by-injection / ADR 0081, ADR 0089 secret sources, and section 1 tooling boundaries) plus the standing conventions below.

## Testing scope

- **Test our own behavior only:** assert the behavior our wrappers and application logic own. Do not ask for tests exercising third-party library internals or prop forwarding when a wrapper spreads typed props directly onto a vendor component (such as React Aria `*Field` or `*Button` components checked against published `.d.ts` prop types).
- **Derive expected values from source of truth:** tests should compute expected outputs from the source of truth rather than duplicating literal lists from configuration.
- **Agnostic layers use generated data:** agnostic (generic) layers that name no concrete option are tested with generated data; concrete data belongs in composition-module tests.

## Styling and design system (`libs/design-system`)

- **Typed style sheets:** component CSS uses `styleSheet(...)` from `design-system` instead of raw CSS template literals.
- **Design tokens only (enforced in `libs/design-system`):** in `libs/design-system`, exported `_CSS` style sheets must contain no hardcoded color literals (`#...`, `rgb(...)`, `hsl(...)`) or hardcoded `px` lengths; visual values come from design tokens (`vars[...]`) and `rem` lengths (checked by `libs/design-system/src/tests/source-rules.unit.ts`).
- **WCAG 2.2 AA component styles (enforced in `libs/design-system`):** interactive component style sheets in `libs/design-system` require visible keyboard focus (`data-focus-visible` using `--ds-theme-focus`), `(prefers-reduced-motion: reduce)`, and `(forced-colors: active)` rules (checked by `libs/design-system/src/tests/a11y-css.unit.ts`).

## Folder layout, file roles, and TypeScript readability

- **Role-based file layout:** separate `constants.ts`, `types.ts`, `styles.ts`, `hooks/<hook>.ts`, `functions/<func-per-file>.ts`, `container(s)/`, and per-component folders (`components/<Name>/`, with sub-components under `components/<Sub>/`). File names match their primary export (hyphenated, e.g., `valueSchema` -> `value-schema.ts`), and unit tests live at sibling `tests/<FileName>.unit.ts{x}`. Icons live one file per icon named `<Name>Icon.tsx`.
- **Mock data placement:** mock data lives in a `mocks/` folder scoped to the feature it applies to — `tests/mocks/*` for test-only mocks, or `mocks/*` for mock data also used outside tests (such as showcase/sample data).
- **`UPPER_CASE` read-only constants:** all read-only constants use `UPPER_CASE`, including local CSS selector strings (`ALERT`, `BUTTON`), exported static CSS sheets (`ALERT_CSS`, `BUTTON_CSS`), and module-level maps/registries (`STYLE_SHEETS_MAP`, `ROOTS_MAP`, `RELAYS_MAP`, `DESIGN_SYSTEMS`).
- **TypeScript strictness (`erasableSyntaxOnly`):** no TypeScript `enum`, parameter properties, or value namespaces; no `any`; no `eslint-disable` or `@ts-ignore`; always brace `if`/`for`/`while` blocks; prefer `switch` for 3+ branches and `async`/`await`; prefer declared API types over `as const` or casts.
- **JSDoc on type properties:** interface and type properties carry multi-line JSDoc comments with `@example` tags on every property except self-evident literals and zero-arg void callbacks.
- **Member order:** order type and interface members as required simple props (alphabetical), then required methods, then optional simple props, then optional methods — or group related members under a single-line comment, simple props before methods, alphabetical within each group.
- **Line breaking:** break across lines any call with more than 3 arguments, any object literal with more than 2-3 properties, chained calls (one per line), and ternaries (2-space indent). Mock data objects with no nested objects may stay single-line only if each row fits within a single screen width; otherwise expand.
