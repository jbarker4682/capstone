# Contract: `design-system` public API

Import: `import { … } from 'design-system';` (named exports only, entry point only).

## Root and tokens

```ts
export type Theme = 'light' | 'dark';
export function DesignSystemRoot(props: { theme?: Theme | undefined; children: ReactNode }): JSX.Element;
export const vars: Readonly<Record<TokenId, `var(--ds-${string})`>>;
export type TokenId; // union of token ids, e.g. 'theme.accent'
```

- Every design-system component MUST render inside a `DesignSystemRoot` (one per micro-frontend
  mount, as the outermost element in the container).
- `theme` absent → follows the user's `prefers-color-scheme`; changing `theme` updates in place.
- Popovers render into the root's portal target (inside the container).

## Components

| Component | Required props | Main optional props |
|---|---|---|
| `Button` | `children` | `variant?: 'primary' \| 'secondary'`, `onPress`, `isDisabled`, `type` |
| `TextField` | `label: string` | `value`/`defaultValue`, `onChange`, `description`, `errorMessage`, `isRequired`, `isInvalid`, `isDisabled`, `type` |
| `Checkbox` | `children` (label) | `isSelected`/`defaultSelected`, `onChange`, `isIndeterminate`, `isDisabled` |
| `Select` | `label: string`, `items: { id: string; label: string }[]` | `selectedKey`/`defaultSelectedKey`, `onSelectionChange`, `placeholder`, `description`, `errorMessage`, `isRequired`, `isDisabled` |
| `RadioGroup` | `label: string`, `options: { value: string; label: string }[]` | `value`/`defaultValue`, `onChange`, `orientation`, `description`, `errorMessage`, `isDisabled` |
| `Switch` | `children` (label) | `isSelected`/`defaultSelected`, `onChange`, `isDisabled` |

Each props type is exported (`ButtonProps`, …). No `className` or `style` props.

## Style lifecycle (for apps)

Nothing to call: styles are added when components render and removed by React cleanup.
An app's `unmount(container)` only needs `root.unmount()`. Two micro-frontends (or two bundles of
the design system) never share style elements or selectors.

## Dependencies for consumers

The app declares `react`, `react-dom`, and `design-system: workspace:*`. The design system declares
React as a peer; React Aria Components as its own dependency. React ends up once in the app bundle.
