# Contract: `tools-build` bin and config

## Consumer setup

```jsonc
// <project>/package.json
{
  "scripts": { "build": "build web" },          // or "build node"
  "devDependencies": { "tools-build": "workspace:*" }
}
```

```ts
// <project>/build.config.ts (optional)
import { defineBuildConfig } from 'tools-build';

export const config = defineBuildConfig({
  chunks: { catalog: ['src/catalog'] },
});
```

Run through Nx: `pnpm nx run <project>:build` (cached; depends on `typecheck`).

## Exports

| Export | Kind | Purpose |
|---|---|---|
| bin `build` | CLI | `build <web\|node>`; cwd = project root (Nx default) |
| `tools-build` → `defineBuildConfig(config)` | identity function + `BuildConfig` type | typed config; build-time only |

## Behavior

| Situation | Result |
|---|---|
| success | output in `dist/{projectRoot}/` (see data-model), exit 0 |
| usage or config error | exit 1, one message; existing output left untouched |
| any other failure | exit 1, one message naming file/package/limit, no output folder |
| type error in source | not detected by `build` (strip-only); `typecheck` dependency fails first under Nx |

## Error messages (stable prefixes)

| Case | Message |
|---|---|
| usage | `usage: build <web\|node>` |
| CSS import | `<file>: CSS files are not supported. Define styles in code from design tokens.` |
| large asset | `<file> is <n> bytes, over the <limit>-byte inline limit. Host it externally (shell or CDN) and reference it by URL.` |
| undeclared package | `'<pkg>' is imported by <file> but not declared in dependencies of <package.json>` |
| built-in in web | `Node built-in '<id>' imported by <file> in a web build` |
| version conflict (node) | `'<pkg>' resolves to <v1> for <owner1> and <v2> for <owner2>; align the versions` |
| unresolved import | bundler message, includes the specifier and importing file |
