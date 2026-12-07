# platform-shared-parameters

The parameter sources and their composition module
([ADR 0094](../../../../docs/adrs/records/cloud-and-delivery/0094-live-settings-through-a-parameter-source.md)): `readParameterSource(env)` picks
one by `PARAMETER_SOURCE` from the `parameterSources` registry and returns it, or every settings error at once.

- **Live settings:** A parameter source holds a service's live settings: ones read on each use, so a new value takes
  effect without a restart or a deploy (the chat service's `MODEL_CALLS_PER_DAY`, #164).
- **Consumers:** Consumers depend only on the `ParameterSource` interface in `runtime-agnostic-shared-config` and read
  through `readLiveSetting`; the process that starts them hands in the source.
- **Layer:** An adapters library (`scope:shared`, `type:adapters`, `runtime:node`).

---

## How it fits together

[View in Mermaid Chart](https://mermaid.ai/d/0336802a-68bd-40cd-aab9-2f9d0cd6ce9e)

```mermaid
flowchart LR
  start["a service's start-up"] -->|"readParameterSource(env)"| registry["src/index.ts<br/>parameterSources, PARAMETER_SOURCE"]
  registry -->|"env (default)"| env["src/env<br/>the process environment"]
  registry -->|"aws-ssm-parameter-store"| ssm["src/aws-ssm-parameter-store<br/>GetParameter of PARAMETER_PREFIX + name,<br/>cached 1 minute, missing = unset"]
  ssm -->|"@aws-sdk/client-ssm<br/>dual-stack endpoint"| store[("AWS Systems Manager<br/>Parameter Store")]
  use["a live setting<br/>readLiveSetting(source, setting)"] -->|"get(name)"| registry
```

---

## Exports

| Export | File | Purpose |
|---|---|---|
| `parameterSources` | `src/index.ts` | The registry: `env`, `aws-ssm-parameter-store` |
| `ParameterSourceKey` | `src/index.ts` | The registry's keys (`keyof`), the allowed values of `PARAMETER_SOURCE` |
| `PARAMETER_SOURCE` | `src/index.ts` | The selection setting, default `env` |
| `readParameterSource` | `src/index.ts` | The chosen source, or every settings error |

---

## Settings

| Setting | Default | Meaning |
|---|---|---|
| `PARAMETER_SOURCE` | `env` | Which source live settings come from: `env` (local runs and tests) or `aws-ssm-parameter-store` (on AWS) |
| `AWS_REGION` | none (Lambda sets it) | The Region of Parameter Store; required by `aws-ssm-parameter-store` |
| `PARAMETER_PREFIX` | none | Put before each setting's name, starting and ending with `/` (the chat service's is `/capstone/demo/chat/`); required by `aws-ssm-parameter-store` |

With `env`, a live setting is the environment variable of its own name.

With `aws-ssm-parameter-store`, it is the parameter `PARAMETER_PREFIX` + name, read with `GetParameter` and kept a
minute per process; a missing parameter (`ParameterNotFound`) or an empty value is unset, so the setting's default
applies; any other failure rejects with `ParameterError`, which names the parameter and the SDK error, never a value,
and is not kept, so the next read tries again.

The stack grants each service `ssm:GetParameter` only under its own prefix and writes no values, so no deploy changes
one.

---

## How to run and test

```bash
pnpm nx run platform-shared-parameters:lint
pnpm nx run platform-shared-parameters:typecheck
pnpm nx run platform-shared-parameters:unit     # generated names and values; Parameter Store is an injected stand-in
```

No test reaches AWS. On the demo, the chat function reads Parameter Store from the IPv6-only subnets (#164).

---

## Competencies

What this project does for items of the [competency register](../../../../docs/competencies.md), which alone holds
each item's status and target. Diagram: "How it fits together" above.

- **Decisions:** [ADR 0094](../../../../docs/adrs/records/cloud-and-delivery/0094-live-settings-through-a-parameter-source.md)

### Implemented

- **[Live settings through a parameter source (Parameter Store on AWS)](../../../../docs/competencies.md#live-settings-through-a-parameter-source-parameter-store-on-aws):**
  - the parameter-source registry with the environment and Parameter Store options (#164). Diagram: "How it fits
    together" above.
  - the live read from the deployed chat function (#164). Diagram: "How it fits together" above.

### Planned

Nothing open for this project.

---

## Terms

Shared repository terms are defined in the [glossary](../../../../docs/glossary.md).
