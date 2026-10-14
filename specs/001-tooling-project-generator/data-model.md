# Data Model: Tooling Project Generator

## GeneratorOptions

Input to `create-tooling-project`. Contract: [contracts/generator-options.md](./contracts/generator-options.md).

| Field | Type | Required | Validation |
|---|---|---|---|
| `name` | string | yes | Starts with a letter; only letters, digits, `-`, `/`; no consecutive separators; no trailing separator (FR-011) |
| `description` | string | no | Written to the manifest only when provided |
| `skipInstall` | boolean | no (default `false`) | — |

## TemplateValues (derived)

Computed by the generator from `GeneratorOptions`; passed to every template.

| Field | Derivation | Example (`name: test/unit`) |
|---|---|---|
| `projectRoot` | `tools/<name>` | `tools/test/unit` |
| `packageName` | `tools-` + `name` with `/` → `-` | `tools-test-unit` |
| `offset` | `offsetFromRoot(projectRoot)` | `../../../` |
| `devDependencies` | `[tools-lint, tools-test-unit]` minus `packageName` | `[tools-lint]` |
| `description` | from options, may be absent | — |

Validation on derived values:
- `projectRoot` MUST match a `pnpm-workspace.yaml` `packages:` glob (FR-012).
- `projectRoot/package.json` MUST NOT already exist (FR-010).

## GeneratedToolProject

Output. Full contract: [contracts/generated-project.md](./contracts/generated-project.md).

- Manifest: name, version, private, type module, typed export, four scripts, `type:tool` tag,
  dev dependencies.
- Configs: `tsconfig.json`, `tsconfig.unit.json`, `eslint.config.ts`, `vitest.config.ts`.
- Source: `src/index.ts` with a named export.

## GeneratorsManifest

`tools/workspace/generators/generators.json` entry per generator: `factory`, `schema`, `description`
(FR-015).

## State transitions

```text
options received → validated (FR-011) → paths derived → glob check (FR-012)
  → existence check (FR-010) → files written to tree → [install unless skipInstall]
Any failed check → error, tree unchanged.
```
