# 0092. Design-system options chosen at run time

- Status: Accepted
- Date: 2026-11-25
- Source: issue "Web UI layout pass and Figma token mapping" (#309), its
  plan (`specs/014-demo-login/issues/309-web-ui-layout-pass/reviews/layout-plan/01-claude.md`, private `capstone-governance-logs` archive) and amendment
  (shared token IDs); extends [ADR 0016](0016-design-system.md), follows [ADR 0081](../agent-chat-and-ai/0081-pluggable-by-injection.md)

## Context

The demo should show more than one look on the same components: our tokens and the tokens of a Figma Community
design-system template. A visitor picks one after sign-in, and every micro-frontend on the page has to follow,
including ones built with an older copy of the design system. Every option has to pass WCAG 2.2 AA contrast in light
and dark before it is offered. The host's screens before sign-in stay on our own design system.

## Decision

- **One folder per option.** Each design-system option is `libs/design-system/tokens/<key>/`: a DTCG resolver (its
  `name` is the label) and its base, light and dark token files. The folder owns all of the option's values.
- **The token tool builds every option.** `tools-design-tokens` builds each folder into
  `src/generated/systems/<key>.ts` (`option = { key, label, tokensCss }`), with CSS scoped to
  `[data-ds][data-ds-system="<key>"]`. The shared `src/generated/tokens.ts` holds `vars` and `TokenId` for the IDs
  every option defines. A token only some options define (an option's own primitives) is not in `TokenId`, so a
  component that uses it is a type error.
- **Contrast is checked at build time.** For each option and theme, the tool runs Terrazzo's `a11y/min-contrast` rule
  on the pairs in `tokens/contrast.json`; a failure stops the build and names the option, theme and pair. Terrazzo's
  rule alone reads only the default theme, which is why the tool runs it per theme.
- **One option registry.** `libs/design-system/src/systems.ts` is the composition module: one import line per option,
  `designSystems`, `DesignSystemKey`, `defaultDesignSystem`. No other code names an option.
- **A page attribute carries the choice.** The host sets `data-ds-system` on `<html>`. Each `DesignSystemRoot` follows
  it live, or uses the default when it is absent or names no registered option; the `system` prop pins an option.
  The host keeps the choice in `localStorage` (per browser, not per person) and applies it before the first render;
  the sign-in failure screens pin the default.

## Consequences

- Adding an option is a token folder and one registry line; components and the host don't change.
- A micro-frontend on an older design-system version that lacks an option shows its default, never broken styles.
- Only the chosen option's CSS is on the page per design-system copy; switching swaps one style element.
- `tools-design-tokens`' interface changed: input folders, `contrast.json`, two output files, new failure messages
  (its README).

## Alternatives considered

- A second resolver modifier (`system`) beside `theme` in one file: rejected because each option's light and dark files
  differ, so the two modifiers are not independent, and the option would not own its folder.
- A new `MountProps` field for the choice: rejected because it changes the federation contract (ADR 0015), needs a
  remount on every change, and older micro-frontends would need a new build to read it.
- Requiring every option to define the same token IDs: rejected because each option's primitives have their own names
  (`color.grey.50`, `color.blue.700`); matching them would mean false names.
- Terrazzo's contrast rule as configured lint: rejected because it checks only the default theme, where the template
  passes and its dark mode fails.

## Terms

- **Design-system option, page design-system attribute, contrast pair, design token, DTCG, Terrazzo, resolver,
  modifier:** see [docs/glossary.md](../../../glossary.md).
- **Composition module, option registry:** the one module that names the options, and its table of them (ADR 0081).
- **Primitive token:** a raw value (`color.grey.50`); a **semantic token** (`theme.surface`) names a role and aliases one.
- **WCAG 2.2 AA:** the accessibility standard level the components meet: 4.5:1 contrast for text, 3:1 for boundaries,
  focus rings and meaningful graphics.
