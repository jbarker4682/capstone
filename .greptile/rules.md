# Capstone Code Review Standards

Follow these repository conventions when reviewing pull requests.

## Testing scope

- **Test our own behavior only:** assert the behavior our wrappers and application logic own. Do not ask for tests exercising third-party library internals or prop forwarding when a wrapper spreads typed props directly onto a vendor component (such as React Aria `*Field` or `*Button` components checked against published `.d.ts` prop types).
- **Derive expected values from source of truth:** tests should compute expected outputs from the source of truth rather than duplicating literal lists from configuration.
- **Agnostic layers use generated data:** runtime-agnostic and shared libraries are tested with generated data, not real-world domain fixtures.

## Architecture and pluggability (ADR 0081)

- **Pluggable by injection:** generic code depends only on interfaces, never concrete option names. Flag any `if`/`else`, `switch`, ternary, or closed union branching on option kind/name outside a layer's composition module (option registry).
- **Secrets off the filesystem (ADR 0089):** secrets are read at run time through the injected secret source (`*_SECRET` settings). Flag any `*_FILE` secret pattern, committed credential, or hardcoded password.
- **Tooling boundaries:** runtime apps and libraries consume `tools/*` through their bins and public exports, never by importing underlying libraries (`eslint`, `vitest`, `playwright`, `@nx/*`) directly. No Nx plugins or executors.

## Styling and design system

- **Typed style sheets:** component CSS uses `styleSheet(...)` from `design-system` instead of raw CSS template literals.
- **Design tokens only:** flag hardcoded color literals (`#...`, `rgb(...)`, `hsl(...)`) and hardcoded `px` lengths in component styles; visual values come from design tokens (`vars[...]`) and `rem` lengths.
- **WCAG 2.2 AA accessibility:** interactive controls require visible keyboard focus (`data-focus-visible`), `prefers-reduced-motion`, and `forced-colors` rules.

## Folder layout, file roles, and TypeScript readability

- **Role-based file layout:** separate `constants.ts`, `types.ts`, `styles.ts`, `hooks/<hook>.ts`, `functions/<func-per-file>.ts`, `container(s)/`, and per-component folders (`components/<Name>/`, with sub-components under `components/<Sub>/`). Icons live one file per icon named `<Name>Icon.tsx`.
- **Mock data placement:** mock data lives in a `mocks/` folder scoped to the feature it applies to — `tests/mocks/*` for test-only mocks, or `mocks/*` for mock data also used outside tests (such as showcase/sample data).
- **`UPPER_CASE` read-only constants:** all read-only constants use `UPPER_CASE`, including local CSS selector strings (`ALERT`, `BUTTON`), exported static CSS sheets (`ALERT_CSS`, `BUTTON_CSS`), and module-level maps/registries (`STYLE_SHEETS_MAP`, `ROOTS_MAP`, `RELAYS_MAP`, `DESIGN_SYSTEMS`).
- **TypeScript strictness (`erasableSyntaxOnly`):** no TypeScript `enum`, parameter properties, or value namespaces; no `any`; no `eslint-disable` or `@ts-ignore`; always brace `if`/`for`/`while` blocks; prefer `switch` for 3+ branches and `async`/`await`.
- **JSDoc on type properties:** interface and type properties carry multi-line JSDoc comments with `@example` tags where helpful.
