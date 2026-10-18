# Quickstart: validate the design system

## Prerequisites

`pnpm install` done; Chromium installed (`pnpm nx run tools-test-common:install-browsers`).

## 0. Fresh results

```bash
pnpm nx reset          # AGENTS.md §5: before verifying new or modified behavior
```

## 1. Tokens (US2, FR-002, FR-003)

```bash
pnpm nx run design-system:design-tokens          # writes libs/design-system/src/generated/tokens.ts
pnpm nx run design-system:design-tokens          # second run: cache hit (SC-006)
pnpm nx run tools-design-tokens:unit             # valid, missing-theme, broken-alias cases
```

## 2. Library checks (US1, US4)

```bash
pnpm nx run-many -t lint typecheck typecheck-unit unit typecheck-functional functional -p design-system tools-design-tokens tools-build
```

Expected: functional tests render every component, operate it by keyboard, and report 0 axe
violations in light and dark; the type-test file proves missing labels are type errors.

## 3. Micro-frontend end to end (US3, SC-003, SC-005)

```bash
pnpm nx run design-system:e2e
```

Expected: sample built with `build web` (React once, peer accepted); two instances with different
themes; OS preference default; live theme switch; Select popover inside its container; unmount
leaves 0 `style[data-ds-style]` of that instance; remount restores; form-only components are not in
`main.js` (`"sideEffects": false`) and no chunk is requested before the form is shown.

## 4. Source rules (SC-004)

```bash
find libs/design-system -name '*.css' -not -path '*/node_modules/*'      # empty
git check-ignore libs/design-system/src/generated/tokens.ts               # ignored
```

## 5. Token change (SC-002)

Change `theme.accent` in `tokens/light.tokens.json`, rerun §1 and §3: rendered accent changes,
no component file changed. Revert.
