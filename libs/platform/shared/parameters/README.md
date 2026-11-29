# platform-shared-parameters

The parameter sources and their composition module
([ADR 0094](../../../../docs/adr/0094-live-settings-through-a-parameter-source.md)): `readParameterSource(env)` picks
one by `PARAMETER_SOURCE` from the `parameterSources` registry and returns it, or every settings error at once. A
parameter source holds a service's live settings: ones read on each use, so a new value takes effect without a
restart or a deploy (the chat service's `MODEL_CALLS_PER_DAY`, #164). Consumers depend only on the `ParameterSource`
interface in `runtime-agnostic-shared-config` and read through `readLiveSetting`; the process that starts them hands
in the source. An adapters library (`scope:shared`, `type:adapters`, `runtime:node`).

## How it fits together

[Edit in Mermaid Chart](https://mermaid.ai/app/projects/e2e18107-db9e-4528-aeab-20b68ea8975f/diagrams/0336802a-68bd-40cd-aab9-2f9d0cd6ce9e/version/v0.1/edit)

```mermaid
flowchart LR
  start["a service's start-up"] -->|"readParameterSource(env)"| registry["src/index.ts<br/>parameterSources, PARAMETER_SOURCE"]
  registry -->|"env (default)"| env["src/env<br/>the process environment"]
  registry -->|"aws-ssm-parameter-store"| ssm["src/aws-ssm-parameter-store<br/>GetParameter of PARAMETER_PREFIX + name,<br/>cached 1 minute, missing = unset"]
  ssm -->|"@aws-sdk/client-ssm<br/>dual-stack endpoint"| store[("AWS Systems Manager<br/>Parameter Store")]
  use["a live setting<br/>readLiveSetting(source, setting)"] -->|"get(name)"| registry
```

## Exports

| Export | File | Purpose |
|---|---|---|
| `parameterSources` | `src/index.ts` | The registry: `env`, `aws-ssm-parameter-store` |
| `ParameterSourceKey` | `src/index.ts` | The registry's keys (`keyof`), the allowed values of `PARAMETER_SOURCE` |
| `PARAMETER_SOURCE` | `src/index.ts` | The selection setting, default `env` |
| `readParameterSource` | `src/index.ts` | The chosen source, or every settings error |

## Settings

| Setting | Default | Meaning |
|---|---|---|
| `PARAMETER_SOURCE` | `env` | Which source live settings come from: `env` (local runs and tests) or `aws-ssm-parameter-store` (on AWS) |
| `AWS_REGION` | none (Lambda sets it) | The Region of Parameter Store; required by `aws-ssm-parameter-store` |
| `PARAMETER_PREFIX` | none | Put before each setting's name, starting and ending with `/` (the chat service's is `/capstone/demo/chat/`); required by `aws-ssm-parameter-store` |

With `env`, a live setting is the environment variable of its own name. With `aws-ssm-parameter-store`, it is the
parameter `PARAMETER_PREFIX` + name, read with `GetParameter` and kept a minute per process; a missing parameter
(`ParameterNotFound`) or an empty value is unset, so the setting's default applies; any other failure rejects with
`ParameterError`, which names the parameter and the SDK error, never a value, and is not kept, so the next read tries
again. The stack grants each service `ssm:GetParameter` only under its own prefix and writes no values, so no deploy
changes one.

## How to run and test

```bash
pnpm nx run platform-shared-parameters:lint
pnpm nx run platform-shared-parameters:typecheck
pnpm nx run platform-shared-parameters:unit     # generated names and values; Parameter Store is an injected stand-in
```

No test reaches AWS. The live read from the demo's IPv6-only subnets is checked after the deploy that adds it (#164).

## Competencies

Rows in [docs/competencies.md](../../../../docs/competencies.md). Diagram: "How it fits together" above; decision:
[ADR 0094](../../../../docs/adr/0094-live-settings-through-a-parameter-source.md).

- Implemented:
  - The parameter-source registry with the environment and Parameter Store options (#164): 12-1. Diagram: "How it
    fits together" above. Row: "Live settings through a parameter source (Parameter Store on AWS)" in
    [3. Backend and API](../../../../docs/competencies.md#3-backend-and-api).
- Planned:
  - The live read from the deployed chat function, after the deploy that adds it: 12-1, #164. Diagram: "How it fits
    together" above. Row: the same.

## Terms

- **Parameter source, live setting, composition module, option registry, selection key:** see
  [docs/glossary.md](../../../../docs/glossary.md) (Workspace and workflow).
- **Parameter Store, Lambda:** see [docs/glossary.md](../../../../docs/glossary.md) (AWS).
- **Dual-stack endpoint:** an address that answers over IPv4 and IPv6; SSM's in us-east-1 is `ssm.us-east-1.api.aws`.
- **Adapters library:** a project that talks to an outside service behind a shared interface.
- **ADR (architecture decision record):** see [docs/glossary.md](../../../../docs/glossary.md).
