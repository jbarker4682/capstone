# tools-design-tokens

Generates a library's design tokens with [Terrazzo](https://terrazzo.app) (JS API, in memory): one scoped CSS
module per design-system option plus one shared typed variable map, written as TypeScript. No `.css` file is ever
written. Each option is checked for WCAG 2.2 AA contrast in light and dark before anything is written.

## Usage

```jsonc
// <library>/package.json
{
  "scripts": { "design-tokens": "design-tokens" },
  "devDependencies": { "tools-design-tokens": "workspace:*" },
  "nx": { "targets": { "typecheck": { "dependsOn": ["^typecheck", "design-tokens"] } } }
}
```

`pnpm nx run <library>:design-tokens` (cached; outputs `{projectRoot}/src/generated`).

## Conventions

| Item | Value |
|---|---|
| options | every folder `tokens/<option>/` holding a `tokens.resolver.json` (DTCG resolver 2025.10); the folder name is the option's key, the resolver's `name` its label |
| themes | each resolver: modifier `theme` with contexts exactly `light` (default) and `dark` |
| contrast pairs | `tokens/contrast.json`: a list of Terrazzo `a11y/min-contrast` pairs, `{ foreground, background, largeText? }`; other fields (a `usedBy` note) are ignored |
| output | `src/generated/tokens.ts`: `vars`, `TokenId` (the IDs every option defines); `src/generated/systems/<option>.ts`: `option = { key, label, tokensCss }` (folder replaced after every option succeeds) |
| variable name | `--ds-<token id, dots → dashes>` |
| scope (per option) | `[data-ds][data-ds-system="<option>"]` (light), the same `:not([data-ds-theme])` under `prefers-color-scheme: dark`, and the same with `[data-ds-theme="dark"]` |

A token that only some options define (an option's own primitives, such as `color.grey.50`) stays in that option's
CSS, where its semantic tokens alias it, and is left out of `TokenId`. A component that uses it is a type error.

### Contrast

Terrazzo's `a11y/min-contrast` rule reads only the default theme's values, so the tool runs it once per option and
theme, on `resolver.apply({ theme })`, through Terrazzo's `lintRunner`, one pair at a time. The minimum is 4.5:1 for
text (WCAG 1.4.3). `largeText: true` gives Terrazzo's 3:1, which is also the WCAG 1.4.11 minimum for component
boundaries, focus rings and meaningful graphics; use it for those pairs. Disabled controls are exempt from both, so
pairs that only disabled states use are left out.

## Checks before building

Terrazzo lets a token missing from one theme fall back silently, and its build error for a broken alias does not name the alias, so the tool first applies each theme:

| Situation | Message (exit 1, previous output kept) |
|---|---|
| no option folder | `design-tokens: no tokens/<option>/tokens.resolver.json found` |
| wrong modifier | `design-tokens: the resolver needs a 'theme' modifier with contexts 'light' and 'dark'` |
| token missing from a theme | `design-tokens: missing from a theme: <id> (<theme>), …` |
| broken alias / invalid value | Terrazzo's message, e.g. `Could not resolve alias {color.blue.999}` with a code frame |
| no contrast pairs | `design-tokens: tokens/contrast.json not found` |
| malformed pairs | `design-tokens: tokens/contrast.json must be a list of { foreground, background, largeText? }` |
| a pair below its minimum | `design-tokens: contrast below the WCAG AA minimum: <option> <theme>: <fg> on <bg> (Pair 1 failed; expected 4.5, got 3.44 (AA)); …` |
| a pair naming a missing or non-color token | Terrazzo's message, e.g. `Token theme.x does not exist` |

Success prints `design-tokens: <n> tokens, options <a>, <b>, themes light, dark` (`<n>`: the shared tokens).

## Terms

- **Design token, DTCG, Terrazzo, alias, resolver, modifier:** see [docs/glossary.md](../../docs/glossary.md).
- **Design-system option, contrast pair:** see [docs/glossary.md](../../docs/glossary.md).
- **Primitive token:** a raw value (`color.grey.50`); a **semantic token** (`theme.surface`) names a role and aliases
  a primitive.
- **WCAG 1.4.3, 1.4.11:** the text contrast (4.5:1) and non-text contrast (3:1) success criteria of WCAG 2.2.
