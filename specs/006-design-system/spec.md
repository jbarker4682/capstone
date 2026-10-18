# Feature Specification: Design system library

**Feature Branch**: `006-design-system`

**Created**: 2026-10-17

**Status**: Draft

**Input**: User description: "design system library in libs/design-system built on React Aria Components, with design tokens emitted as CSS variables plus typed TypeScript, styles added at runtime on render and removed on unmount, scoped to the micro-frontend container. Use Terrazzo to produce the design tokens."

**Clarifications (resolved in conversation)**:
- Foundation: React Aria Components (accessible behavior and semantics); the library adds the
  visual layer from design tokens. Location: `libs/design-system`, a runtime library consumed from
  source by apps (never compiled on its own; it emits declaration files during `typecheck` only).
- Tokens: authored as design-token JSON (W3C Design Tokens format) and generated with Terrazzo into
  CSS custom properties plus typed TypeScript. Generated files are never edited by hand.
- Styles: defined in code, added to the page at runtime when a component renders, removed when the
  last micro-frontend instance using them unmounts, and scoped to the micro-frontend's container so
  two micro-frontends on one page never affect each other (contract from spec 005,
  `tools/build/README.md`). No `.css` files.
- React (option A): the library declares `react` and `react-dom` as **peer dependencies** (the app
  provides React); React Aria Components is a regular dependency. React is bundled once into each
  app's build output, never "with" the design system. `tools-build` is extended so its
  dependency check accepts peer dependencies as declared.
- Sharing one React between micro-frontends on the same page is out of scope (shell/registry spec).
- Scope (Q1: B): forms set — Button, TextField, Checkbox, Select, RadioGroup, Switch.
- Themes (Q2: B): light and dark, selected per container, default from the user's preference.
- Storybook (Q3: A): deferred to its own spec; README and tests document the library in 006.

## User Scenarios & Testing *(mandatory)*

Users are workspace developers (human or AI agent) building micro-frontends, and the end users who
operate those UIs with a mouse, keyboard, or assistive technology. Component names, token names,
and the style lifecycle are observable behavior.

### User Story 1 - Build accessible UI from design-system components (Priority: P1)

A developer adds the design system to a web app and builds screens from its components. The
components look consistent (all visual values come from tokens), work with keyboard and screen
readers, and pass automated accessibility checks without extra work by the developer.

**Why this priority**: The design system's core value is accessible, consistent UI with no per-app
styling or accessibility effort.

**Independent Test**: Render each component in a browser test, operate it by keyboard and pointer,
and run automated accessibility checks.

**Acceptance Scenarios**:

1. **Given** an app using a design-system component, **When** the component renders, **Then** its
   colors, spacing, typography, radii, and focus indicators come only from design tokens.
2. **Given** any design-system component, **When** automated accessibility checks run on its
   documented states (default, hover, focus, disabled, invalid where applicable), **Then** they
   report zero violations.
3. **Given** a keyboard-only user, **When** they operate each interactive component, **Then** every
   action available by pointer is available by keyboard, and focus is always visible.
4. **Given** a component that accepts a label, **When** the developer omits it, **Then** the
   developer is told (type error or a failed accessibility check) rather than shipping an unlabeled
   control.

---

### User Story 2 - Change the look by changing tokens only (Priority: P2)

A designer or developer edits a token value (e.g. the primary color) in the token source, regenerates
tokens, and every component and app using that token reflects the change, with no component code
edited. Code can also read tokens as typed values (e.g. to reference a CSS variable name) and gets a
type error for a token that does not exist.

**Why this priority**: A single source of truth for visual decisions is what makes the system
maintainable and themeable.

**Independent Test**: Change one token value, regenerate, and confirm the rendered component and the
typed token reflect the new value; reference a nonexistent token and confirm the typecheck fails.

**Acceptance Scenarios**:

1. **Given** the token source, **When** tokens are generated, **Then** the output contains one CSS
   custom property per token and a typed TypeScript description of every token.
2. **Given** a changed token value, **When** tokens are regenerated and the app rebuilt, **Then**
   components render with the new value and no component file changed.
3. **Given** code referencing a token that does not exist, **When** the project is typechecked,
   **Then** the typecheck fails naming the token.
4. **Given** generated token files edited by hand, **When** tokens are regenerated, **Then** the
   hand edits are replaced (generated files are outputs, not sources).
5. **Given** an invalid token source (broken reference, wrong value type), **When** tokens are
   generated, **Then** generation fails naming the token and the problem.
6. **Given** two containers, one set to dark and one to light, **When** both render the same
   component, **Then** each shows its own theme's token values; **Given** no theme is set,
   **Then** the container follows the user's color-scheme preference.
7. **Given** a mounted container, **When** its theme is switched, **Then** components update without
   remounting and no style of the previous theme remains in effect.

---

### User Story 3 - Styles that live and die with the micro-frontend (Priority: P3)

A shell page mounts one or more micro-frontends that use the design system. Each one's styles appear
when it renders, stay scoped to its container, and are fully removed when it unmounts, so the shell
page and other micro-frontends are never affected.

**Why this priority**: This is the micro-frontend style contract from spec 005; the design system is
its first real implementation.

**Independent Test**: In a browser test, mount two instances, unmount one, and check styles and
token values on both containers and on the page.

**Acceptance Scenarios**:

1. **Given** a mounted micro-frontend using design-system components, **When** inspected, **Then**
   token variables and component styles apply inside its container and nowhere else on the page.
2. **Given** a component that was never rendered, **When** the page is inspected, **Then** its styles
   are not on the page.
3. **Given** two mounted instances, **When** one unmounts, **Then** the other keeps all of its
   styles, and the unmounted one leaves zero style elements behind.
4. **Given** an unmounted micro-frontend, **When** it is mounted again, **Then** its styles are
   restored.
5. **Given** a component inside a lazily loaded chunk, **When** the chunk loads and renders, **Then**
   its styles are added then, and removed on unmount like the rest.

---

### User Story 4 - Library and build fit the workspace (Priority: P4)

The design system is a normal workspace library: lint, typecheck, and tests run through the tool
projects, token generation runs through a tool and is cached, and an app that uses it builds with
`tools-build` with React declared once by the app.

**Why this priority**: Keeps the monorepo rules (tools through tool projects, libraries from
source) intact as the first runtime library arrives.

**Independent Test**: Run the library's targets through Nx; build a web app that uses the library;
check the dependency declarations and the build output.

**Acceptance Scenarios**:

1. **Given** the library, **When** its lint, typecheck, and test targets run through Nx, **Then**
   they pass, and typecheck uses the generated tokens (generation runs first, cached).
2. **Given** an app that uses the library and declares React itself, **When** it is built as a
   web micro-frontend, **Then** the build succeeds with React included once.
3. **Given** a library that declares a package only as a peer dependency, **When** an app using it
   is built, **Then** the dependency check accepts the import.
4. **Given** the design system's source, **When** inspected, **Then** it contains no `.css` files and
   no hand-written color, spacing, or typography values outside the token source.

### Edge Cases

- A token references another token (alias): the generated CSS variable and the typed value resolve
  consistently; a circular or missing alias fails generation.
- The same component renders in two containers of one micro-frontend: one style element is shared and
  removed only when the last container unmounts.
- Two different micro-frontends each bundle the design system: each manages its own styles; neither
  removes the other's.
- A component renders inside a portal (e.g. a popover or dialog rendered outside the container): it
  still receives the container's tokens and styles and is cleaned up on unmount.
- Server-side or non-browser use (e.g. tests in a non-DOM environment): importing the library does
  not touch the page.
- High-contrast / forced-colors mode and reduced-motion preferences are respected.
- Both themes meet contrast requirements: automated accessibility checks pass in light and dark.
- A token defined for one theme but missing in the other fails generation (themes stay complete).

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The workspace MUST have a runtime library `libs/design-system` built on React Aria
  Components, consumed from source by apps, emitting only declaration files during `typecheck`.
- **FR-002**: Design tokens MUST be authored in one token source in the W3C Design Tokens format and
  generated (with Terrazzo) into CSS custom properties and typed TypeScript; generated files MUST NOT
  be edited by hand.
- **FR-003**: Token generation MUST run through a workspace tool project (Constitution II), as a
  cached Nx target that `typecheck` depends on; generation failures MUST name the token and the
  problem.
- **FR-004**: Every visual value in components (color, spacing, typography, radius, shadow, focus
  ring, motion) MUST come from tokens.
- **FR-005**: Component styles MUST be defined in code (no `.css` files) and added to the page only
  when a component renders, never at module load.
- **FR-006**: Styles and token variables MUST be scoped to the micro-frontend's container (including
  content the components render into portals) and MUST NOT affect the rest of the page.
- **FR-007**: The library MUST provide the micro-frontend style lifecycle: styles shared by several
  containers are kept until the last one unmounts; unmounting a container removes every style that
  container added; remounting restores them.
- **FR-008**: Every interactive component MUST be operable by keyboard, expose an accessible name and
  role, show a visible focus indicator, and pass automated accessibility checks with zero violations
  in each documented state.
- **FR-009**: Components MUST respect reduced-motion and forced-colors preferences.
- **FR-010**: The library MUST declare `react` and `react-dom` as peer dependencies and its other
  runtime packages as dependencies; `tools-build`'s dependency check MUST accept peer dependencies as
  declared (with a regression test).
- **FR-011**: The library's public API MUST be exported from its entry point only, as named exports:
  components, their prop types, the typed tokens, and the style-lifecycle hooks an app's `mount` /
  `unmount` needs.
- **FR-012**: The initial component set MUST be the forms set: Button, TextField, Checkbox, Select,
  RadioGroup, and Switch (Select's popover proves styling of content rendered outside the container).
- **FR-013**: Theming MUST provide a light and a dark theme from the same token source, selectable
  per container (one micro-frontend can be dark while another is light), defaulting to the user's
  color-scheme preference; switching theme MUST NOT remount components or leave stale styles.
- **FR-014**: Component documentation in 006 MUST be the library README (components, props, tokens,
  themes, style lifecycle) plus the tests; Storybook stories are deferred to a later spec that adds a
  Storybook tool project (Constitution V "SHOULD").
- **FR-015**: The library MUST be tested through the workspace test tools: unit tests for pure logic
  (style registry, token helpers) and browser functional tests (rendering, keyboard, accessibility,
  style lifecycle) per component.

### Key Entities

- **Token source**: the design-token JSON; tokens with name, type (color, dimension, font, shadow,
  duration, ...), value or alias, and optional description.
- **Generated tokens**: CSS custom properties (one per token) plus typed TypeScript (token names,
  CSS variable names, resolved values); outputs of generation.
- **Component**: an accessible UI primitive from React Aria Components plus token-based styles,
  exposed with typed props.
- **Style registry**: per micro-frontend instance, which styles each container uses; adds on render,
  removes on last unmount.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 100% of components pass automated accessibility checks with zero violations in every
  documented state in both themes, and 100% of interactive components are fully operable by keyboard.
- **SC-002**: Changing one token value and regenerating changes the rendered result of every
  component using it, with 0 component files edited.
- **SC-003**: After unmounting every instance, 0 design-system style elements or token variables
  remain on the page; with two instances, unmounting one leaves the other 100% styled.
- **SC-004**: 0 `.css` files and 0 hand-written visual values exist in the library source outside
  the token source.
- **SC-005**: An app using the design system declares React once and builds as a micro-frontend
  with React included exactly once.
- **SC-006**: The library's lint, typecheck, and tests pass through Nx, and an unchanged token source
  is not regenerated (cache hit).

## Assumptions

- React Aria Components and Terrazzo are user-mandated choices; exact versions and the token
  generation tool project's shape are decided in the plan (new dependencies need approval).
- The token naming scheme starts small (color, spacing, typography, radius, shadow, focus, motion)
  and grows with components.
- Generated token files are build outputs (not committed); the plan confirms where they live.
- A real app consuming the design system arrives in spec 007; this spec proves integration with a
  sample inside the library's tests and the `tools-build` web sample contract.
- Fonts are referenced by family name only (system or shell-provided); hosting font files is out of
  scope (assets over the inline limit must be hosted externally).
- Shared React across micro-frontends, the shell, and the registry are out of scope.
- Storybook is out of scope (own spec); overlays beyond Select's popover (Dialog, Tooltip, Menu)
  come in a later spec.
- Internationalization beyond what React Aria provides (e.g. translated strings) is out of scope.
