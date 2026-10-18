# Contract: `tools-design-tokens` bin

## Consumer setup

```jsonc
// <library>/package.json
{
  "scripts": { "design-tokens": "design-tokens" },
  "devDependencies": { "tools-design-tokens": "workspace:*" },
  "nx": { "targets": { "typecheck": { "dependsOn": ["^typecheck", "design-tokens"] } } }
}
```

Run through Nx: `pnpm nx run <library>:design-tokens` (cached; outputs `{projectRoot}/src/generated`).

## Conventions (no flags)

| Item | Value |
|---|---|
| input | `<cwd>/tokens/tokens.resolver.json` (DTCG resolver 2025.10) |
| modifier | `theme`, contexts `light` (default), `dark` |
| output | `<cwd>/src/generated/tokens.ts` (folder replaced each run) |
| variable name | `--ds-<token id, dots → dashes>` |
| scope placeholder | `[data-ds]` (rewritten at runtime per instance) |

## Generated CSS shape

```css
[data-ds], [data-ds][data-ds-theme="light"] { color-scheme: light; --ds-…: …; }
@media (prefers-color-scheme: dark) { [data-ds]:not([data-ds-theme]) { color-scheme: dark; --ds-…: …; } }
[data-ds][data-ds-theme="dark"] { color-scheme: dark; --ds-…: …; }
```

## Behavior

| Situation | Result |
|---|---|
| success | writes `src/generated/tokens.ts`, prints `design-tokens: <n> tokens, themes light, dark`, exit 0 |
| no resolver file | `design-tokens: <path> not found`, exit 1 |
| broken / circular alias, invalid value | Terrazzo's message (names the alias/token, with code frame), exit 1 |
| token missing from a theme | `design-tokens: missing from a theme: <id> (dark), …`, exit 1 |
| modifier not `theme` with `light` + `dark` | `design-tokens: the resolver needs a 'theme' modifier with contexts 'light' and 'dark'`, exit 1 |

On failure the previous `src/generated/` is left as is (typecheck still sees the last good tokens;
the failed target blocks downstream tasks under Nx).
