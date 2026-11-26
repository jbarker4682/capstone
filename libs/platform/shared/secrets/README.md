# platform-shared-secrets

The secret sources and their composition module ([ADR 0089](../../../../docs/adr/0089-secrets-off-the-file-system.md)):
`readSecretSource(env)` picks one by `SECRET_SOURCE` from the `secretSources` registry and returns it, or every
settings error at once. Consumers depend only on `runtime-agnostic-shared-secret-contracts`; the process that starts
them hands in the source. An adapters library (`scope:shared`, `type:adapters`, `runtime:node`).

## How it fits together

```mermaid
flowchart LR
  start["a service's start-up"] -->|"readSecretSource(env)"| registry["src/index.ts<br/>secretSources, SECRET_SOURCE"]
  registry -->|"env (default)"| env["src/env<br/>the process environment"]
  registry -->|"aws-secrets-manager"| asm["src/aws-secrets-manager<br/>GetSecretValue, cached 5 minutes"]
  bws["bws run (local)<br/>or the test that starts the service"] -->|"sets variables"| env
  asm -->|"@aws-sdk/client-secrets-manager<br/>dual-stack endpoint"| sm[("AWS Secrets Manager")]
  tests["tests"] -->|"createMemorySecretSource"| memory["src/memory<br/>generated values"]
```

## Exports

| Export | File | Purpose |
|---|---|---|
| `secretSources` | `src/index.ts` | The registry: `env`, `aws-secrets-manager` |
| `SecretSourceKey` | `src/index.ts` | The registry's keys (`keyof`), the allowed values of `SECRET_SOURCE` |
| `SECRET_SOURCE` | `src/index.ts` | The selection setting, default `env` |
| `readSecretSource` | `src/index.ts` | The chosen source, or every settings error |
| `createMemorySecretSource` | `src/memory/memory-secret-source.ts` | A source over values a test generates; never a registry option |

## Settings

| Setting | Default | Meaning |
|---|---|---|
| `SECRET_SOURCE` | `env` | Which source to read secrets from: `env` (locally under `bws run`, and in tests) or `aws-secrets-manager` (on AWS) |
| `AWS_REGION` | none (Lambda sets it) | The Region of Secrets Manager; required by `aws-secrets-manager` |

Each consumer names its own secrets with `*_SECRET` settings (secret-name settings), never this library.

## How to run and test

```bash
pnpm nx run platform-shared-secrets:lint
pnpm nx run platform-shared-secrets:typecheck
pnpm nx run platform-shared-secrets:unit     # generated names and values; Secrets Manager is an injected stand-in
```

No test reaches AWS. The live check of Secrets Manager from the demo's IPv6-only subnets comes before the first
deploy (#272 commit 6).

## Competencies

Rows in [docs/competencies.md](../../../../docs/competencies.md). Diagram: "How it fits together" above; decision:
[ADR 0089](../../../../docs/adr/0089-secrets-off-the-file-system.md).

- Implemented:
  - The secret-source registry with the environment and AWS Secrets Manager options, and an in-memory source for
    tests (#272 commit 2): 12-1. Diagram: "How it fits together" above. Row: "Secrets read through one injected secret
    source" in [8. Security](../../../../docs/competencies.md#8-security).
- Planned:
  - The services and tools read every secret through it; the demo stack's secrets in AWS Secrets Manager: 12-1, #272
    commits 3 to 6. Diagram: "How it fits together" above. Row: "Secrets read through one injected secret source" in
    [8. Security](../../../../docs/competencies.md#8-security).

## Terms

- **Secret source, secret-name setting, composition module, option registry, selection key:** see
  [docs/glossary.md](../../../../docs/glossary.md) (Workspace and workflow).
- **AWS Secrets Manager, Lambda:** see [docs/glossary.md](../../../../docs/glossary.md) (AWS).
- **Bitwarden / `bws`:** see [docs/glossary.md](../../../../docs/glossary.md) (Local tools).
- **Dual-stack endpoint:** an address that answers over IPv4 and IPv6; Secrets Manager's own endpoint is one.
- **Adapters library:** a project that talks to an outside service behind a shared interface.
- **ADR (architecture decision record):** see [docs/glossary.md](../../../../docs/glossary.md).
