# Data Model: Design system library

## Token source (`libs/design-system/tokens/`)

| File | Content |
|---|---|
| `tokens.resolver.json` | DTCG resolver 2025.10: `resolutionOrder` = set `base`, modifier `theme` |
| `base.tokens.json` | primitives: `color.*` palette, `space.*`, `radius.*`, `font.family.*`, `font.size.*`, `font.weight.*`, `shadow.*`, `duration.*`, `focus.width` |
| `light.tokens.json` / `dark.tokens.json` | semantic `theme.*` tokens (aliases into primitives): `theme.accent`, `theme.accent-text`, `theme.surface`, `theme.surface-raised`, `theme.text`, `theme.text-muted`, `theme.border`, `theme.focus`, `theme.danger`, `theme.disabled` (grows with components) |

Rules:
- Modifier MUST be named `theme` with contexts exactly `light` (default) and `dark`.
- Every token resolved for one theme MUST resolve for the other (completeness check).
- Aliases MUST resolve; circular aliases fail.
- Component code uses semantic `theme.*` tokens for color; primitives only via aliases (lint is by
  review, not enforced in 006).

## Generated module (`libs/design-system/src/generated/tokens.ts`, git-ignored)

```ts
export const tokensCss: string;                 // scoped CSS (see contracts/design-tokens-cli.md)
export const vars: { readonly 'theme.accent': 'var(--ds-theme-accent)'; /* one per token */ };
export type TokenId = keyof typeof vars;
```

## Design-system instance (runtime)

| Field | Meaning |
|---|---|
| instance id | random 8-char id per module instance (one per micro-frontend bundle) |
| scope selector | `[data-ds="<instance id>"]`; every generated `[data-ds]` is rewritten to it |
| style registry | `style id → { element, users }`; `<style data-ds-style="<instance>:<id>">` in `document.head` |

State per style id: `absent → (first user renders) inserted (users=1) → users±1 → (users=0) removed`.
Importing the library never touches the DOM.

## Root element (`DesignSystemRoot`)

```
<div data-ds="<instance>" [data-ds-theme="light|dark"]>   ← scope + theme (absent = OS preference)
  …children…
  <div data-ds-portal></div>                              ← portal target for popovers
</div>
```

## Components (props: see contracts/design-system-api.md)

Button, TextField, Checkbox, Select, RadioGroup, Switch: React Aria Components + token CSS.
No `className`/`style` props (all visuals from tokens).
