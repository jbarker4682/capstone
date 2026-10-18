# tools-design-tokens

Generates a library's design tokens with [Terrazzo](https://terrazzo.app) (JS API, in memory): scoped CSS
custom properties plus a typed map, written as one TypeScript module. No `.css` file is ever written.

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
| input | `tokens/tokens.resolver.json` (DTCG resolver 2025.10) |
| themes | modifier `theme` with contexts exactly `light` (default) and `dark` |
| output | `src/generated/tokens.ts`: `tokensCss`, `vars`, `TokenId` (folder replaced after a successful run) |
| variable name | `--ds-<token id, dots → dashes>` |
| scope | `[data-ds]` (light), `[data-ds]:not([data-ds-theme])` under `prefers-color-scheme: dark`, `[data-ds][data-ds-theme="dark"]` |

## Checks before building

Terrazzo lets a token missing from one theme fall back silently, and its build error for a broken alias does
not name the alias, so the tool first applies each theme:

| Situation | Message (exit 1, previous output kept) |
|---|---|
| no resolver file | `design-tokens: tokens/tokens.resolver.json not found` |
| wrong modifier | `design-tokens: the resolver needs a 'theme' modifier with contexts 'light' and 'dark'` |
| token missing from a theme | `design-tokens: missing from a theme: <id> (<theme>), …` |
| broken alias / invalid value | Terrazzo's message, e.g. `Could not resolve alias {color.blue.999}` with a code frame |

Success prints `design-tokens: <n> tokens, themes light, dark`.
