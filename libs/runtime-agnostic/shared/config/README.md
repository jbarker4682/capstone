# runtime-agnostic-shared-config

The settings reader every service, adapter and secret source shares: a `Setting` names one environment variable, its
default, how to parse it and what a valid value looks like; `readSetting` returns the value or an error message, so a
process can report every bad setting at start, all at once. It is core plumbing (AGENTS.md 0.0): one implementation
by design. A utility library (`scope:shared`, `type:util`, `runtime:agnostic`) with no dependencies.

It replaces the copies in `platform-chat-app` and `platform-audit-app` (`src/config.ts`), which move to it in #272's
commits 3 and 4 ([ADR 0089](../../../../docs/adr/0089-secrets-off-the-file-system.md)).

## How it fits together

```mermaid
flowchart LR
  app["a service's settings<br/>(Setting objects)"] -->|"readSetting(env, setting)"| reader["runtime-agnostic-shared-config<br/>src/read-setting.ts"]
  adapter["a provider adapter or secret source<br/>(its own settings)"] -->|"readSetting / readOptionalSetting"| reader
  reader -->|"parse"| parsers["src/parsers.ts<br/>integer, urlWith, nonEmpty"]
  reader -->|"{ value } or { error }"| start["the process's start-up check<br/>(all errors reported at once)"]
```

## Exports

| Export | File | Purpose |
|---|---|---|
| `Env` | `src/read-setting.ts` | The environment a reader gets: names to text, read-only |
| `Setting<T>` | `src/read-setting.ts` | `name`, `default` (none means required), `parse`, `expected`, `hideValue` (the raw value never appears in a message) |
| `SettingResult<T>` | `src/read-setting.ts` | `{ value }` or `{ error }` |
| `readSetting` | `src/read-setting.ts` | The default for an unset variable, the parsed value, or an error naming the setting and what is expected |
| `readOptionalSetting` | `src/read-setting.ts` | As `readSetting`, but an unset variable gives `undefined` |
| `integer`, `urlWith`, `nonEmpty` | `src/parsers.ts` | Parsers: digits within a range; a URL with a host and an allowed protocol; text that is not only spaces |

## Settings

None of its own.

## How to run and test

```bash
pnpm nx run runtime-agnostic-shared-config:lint
pnpm nx run runtime-agnostic-shared-config:typecheck
pnpm nx run runtime-agnostic-shared-config:unit     # src/tests/*.unit.ts, on generated names and values
```

## Competencies

Rows in [docs/competencies.md](../../../../docs/competencies.md). Diagram: "How it fits together" above; decision:
[ADR 0089](../../../../docs/adr/0089-secrets-off-the-file-system.md).

- Implemented:
  - One shared settings reader for services, provider adapters and secret sources (#272 commit 2): 12-1. Diagram:
    "How it fits together" above. Row: "Secrets read through one injected secret source" in
    [8. Security](../../../../docs/competencies.md#8-security).
- Planned:
  - The chat, data-mcp, audit and migration services read their settings through it: 12-1, #272 commits 3 and 4.
    Diagram: "How it fits together" above. Row: "Secrets read through one injected secret source" in
    [8. Security](../../../../docs/competencies.md#8-security).

## Terms

- **Setting:** one environment variable a process reads at start, with its default and its check.
- **Core plumbing, injection rule:** see [docs/glossary.md](../../../../docs/glossary.md) (Workspace and workflow).
- **Utility library:** a project of plain functions with no outside services.
- **ADR (architecture decision record):** see [docs/glossary.md](../../../../docs/glossary.md).
