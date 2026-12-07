# 0016. Design system on React Aria Components and design tokens

- Status: Accepted
- Date: 2026-10-17
- Source: [spec 006](../../../../specs/006-design-system/spec.md) and
  [plan](../../../../specs/006-design-system/plan.md)

## Terms

- **Design system, Micro-frontend, Design token, W3C Design Tokens format (DTCG), Terrazzo, Peer dependency:** see the
  [glossary](../../../glossary.md) (W3C Design Tokens format (DTCG) is under DTCG (Design Tokens Community Group)).
- **`tools-build`, `tools-design-tokens`, CLI (command-line interface), Spec (FR, SC, research R), Storybook:** see
  the [ADR index](../../README.md#terms).
- **`DesignSystemRoot`:** see the [Frontend and Federation terms](../../frontend-and-federation-000.md#terms).
- **React Aria Components:** a library of unstyled React components that supply behavior, keyboard support and ARIA
  semantics.
- **ARIA (Accessible Rich Internet Applications):** HTML attributes that tell assistive technology, such as a screen
  reader, what an element is and what state it is in.
- **Reference counting:** counting how many users of a thing remain, so that it is removed only when the last one
  goes.

## Context

Every micro-frontend needs accessible, consistent UI without per-app styling or accessibility work,
and two micro-frontends on one page (possibly with different design-system versions) must never
restyle each other.

## Decision

- `libs/design-system` builds on React Aria Components for behavior, keyboard support, and ARIA
  semantics, and adds only the visual layer.
- Every visual value comes from design tokens authored in the W3C Design Tokens format (light and dark
  themes from one source) and generated with Terrazzo by `tools-design-tokens` into typed TypeScript
  (scoped CSS text plus a typed variable map). Generated files are outputs, never edited or committed.
- Each design-system instance scopes its CSS to its own container, adds styles on render, and removes
  them with reference counting when the last user unmounts; `DesignSystemRoot` sets scope, theme
  (or the user's preference), and the portal target.
- The library declares `react` and `react-dom` as peer dependencies; the app provides React.

## Consequences

- A token change restyles every component with no component code edited.
- `tools-build`'s dependency check accepts peer dependencies.
- Storybook documentation is a later spec (#11).

## Alternatives considered

- Tokens authored in TypeScript: rejected because the owner chose Terrazzo and DTCG (spec 006 R2).
- Style Dictionary and `@terrazzo/plugin-js`: not used (spec 006 R1; the plugin is too heavy for
  client use).
- The `tz build` CLI per library: writes a `.css` file (spec 006 R3).
- Static `[data-ds]` selectors: shared across bundles, so one app could restyle another (plan,
  Complexity Tracking).
