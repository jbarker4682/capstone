# Contract: `create-tooling-project` options

## Invocation

```bash
pnpm nx g tools-workspace-generators:create-tooling-project <name> [--description=<text>] [--skipInstall] [--dry-run]
```

`name` is also accepted as the first positional argument and prompted for when missing.

## Options

| Option | Type | Default | Meaning |
|---|---|---|---|
| `name` | string | — (required) | Path under `tools/`. `/` creates nesting (`test/unit` → `tools/test/unit`). Hyphens are kept as-is. |
| `description` | string | none | Copied to the generated manifest's `description` field |
| `skipInstall` | boolean | `false` | Skip `pnpm install` after generation |
| `--dry-run` | Nx built-in | `false` | Report files without writing |

## Validation and errors

All errors occur before any file is written; the tree is unchanged.

| Condition | Result |
|---|---|
| `name` fails the pattern (leading non-letter, `//`, `--`, `-/`, trailing `-` or `/`) | Schema validation error |
| `tools/<name>` not matched by a `pnpm-workspace.yaml` `packages:` glob | Error naming the path and listing allowed globs |
| `tools/<name>/package.json` already exists | Error: `<projectRoot> already exists` |

## Registration

`tools/workspace/generators/generators.json`:

| Key | Value |
|---|---|
| `factory` | `./src/create-tooling-project/generator.ts#createToolingProjectGenerator` (named export confirmed on Nx 23.2.1, research R1) |
| `schema` | `./src/create-tooling-project/schema.json` |
| `description` | Scaffold a tooling project under tools/* |
