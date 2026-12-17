# runtime-agnostic-shared-config

The settings reader every service, adapter and secret source shares: a `Setting` names one environment variable, its
default, how to parse it and what a valid value looks like; `readSetting` returns the value or an error message, so a
process can report every bad setting at start, all at once.

- **Live settings:** It also holds the parameter source's contract: a live setting is read on each use through an
  injected `ParameterSource` with the same rules (`readLiveSetting`,
  [ADR 0094](../../../../docs/adrs/records/cloud-and-delivery/0094-live-settings-through-a-parameter-source.md)); the
  sources themselves are in `platform-shared-parameters`.
- **Design:** It is core plumbing (AGENTS.md 0.0): one implementation by design.
- **Project type:** A utility library (`scope:shared`, `type:util`, `runtime:agnostic`) with no dependencies.

It replaced the copies in `platform-chat-app` and `platform-audit-app` (`src/config.ts`), which moved to it in #272's
commits 3 and 4 ([ADR 0089](../../../../docs/adrs/records/security-and-auth/0089-secrets-off-the-file-system.md)).

---

## How it fits together

[View in Mermaid Chart](https://mermaid.ai/d/805b06a9-5b6c-47bb-93ad-120d5e4fb201)

```mermaid
flowchart LR
  app["a service's settings<br/>(Setting objects)"] -->|"readSetting(env, setting)"| reader["runtime-agnostic-shared-config<br/>src/functions/read-setting.ts"]
  adapter["a provider adapter or secret source<br/>(its own settings)"] -->|"readSetting / readOptionalSetting"| reader
  reader -->|"parse"| parsers["src/functions/<br/>integer, urlWith, nonEmpty"]
  reader -->|"{ value } or { error }"| start["the process's start-up check<br/>(all errors reported at once)"]
  live["a service's live setting<br/>(read on each use)"] -->|"readLiveSetting(source, setting)"| liveReader["src/functions/read-live-setting.ts"]
  liveReader -->|"source.get(name)"| source["a ParameterSource<br/>(platform-shared-parameters)"]
  liveReader -->|"the raw text"| reader
```

---

## Exports

| Export | File | Purpose |
|---|---|---|
| `Env` | `src/types.ts` | The environment a reader gets: names to text, read-only |
| `Setting<T>` | `src/types.ts` | `expected`, `name`, `parse`, `default` (none means required), `hideValue` (the raw value never appears in a message), all read-only |
| `SettingResult<T>` | `src/types.ts` | `{ value }` or `{ error }` |
| `readSetting` | `src/functions/read-setting.ts` | The default for an unset variable, the parsed value, or an error naming the setting and what is expected |
| `readOptionalSetting` | `src/functions/read-optional-setting.ts` | As `readSetting`, but an unset variable gives `undefined` |
| `ParameterSource` | `src/types.ts` | `get(name)`: a live setting's raw text, `undefined` when unset; rejects with `ParameterError` when it cannot be read |
| `ParameterSourceAdapter` | `src/types.ts` | One option of a parameter-source registry: `create(env)` gives the source or every settings error |
| `ParameterError` | `src/errors/parameter-error.ts` | A parameter that could not be read; names the parameter (`parameterName`), never a value |
| `readLiveSetting` | `src/functions/read-live-setting.ts` | The setting as the source holds it now, with `readSetting`'s default and error rules |
| `integer`, `urlWith`, `nonEmpty` | `src/functions/integer.ts`, `url-with.ts`, `non-empty.ts` | Parsers: digits within a range (`DIGITS_ONLY` in `src/constants.ts`); a URL with a host and an allowed protocol; text that is not only spaces |

---

## Settings

None of its own.

---

## How to run and test

```bash
pnpm nx run runtime-agnostic-shared-config:lint
pnpm nx run runtime-agnostic-shared-config:typecheck
pnpm nx run runtime-agnostic-shared-config:unit     # src/{errors,functions}/tests/*.unit.ts, on generated names and values
```

---

## Competencies

What this project does for items of the [competency register](../../../../docs/competencies.md), which alone holds each
item's status and target. Diagram: "How it fits together" above.

- **Decisions:** [ADR 0089](../../../../docs/adrs/records/security-and-auth/0089-secrets-off-the-file-system.md) ·
  [ADR 0094](../../../../docs/adrs/records/cloud-and-delivery/0094-live-settings-through-a-parameter-source.md)

### Implemented

- **[Secrets read through one injected secret source](../../../../docs/competencies.md#secrets-read-through-one-injected-secret-source):**
  - one shared settings reader for services, provider adapters and secret sources (#272). Diagram: "How it fits
    together" above.
  - the chat, data-mcp, audit and migration services read their settings through it (#272). Diagram: "How it fits
    together" above.
- **[Live settings through a parameter source (Parameter Store on AWS)](../../../../docs/competencies.md#live-settings-through-a-parameter-source-parameter-store-on-aws):**
  the parameter source's contract and `readLiveSetting`, for settings read on each use (#164). Diagram: "How it fits
  together" above.

### Planned

Nothing open for this project.

---

## Terms

Shared repository terms are defined in the [glossary](../../../../docs/glossary.md).
