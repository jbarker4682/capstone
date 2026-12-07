# platform-shared-secrets

The secret sources and their composition module ([ADR 0089](../../../../docs/adrs/records/security-and-auth/0089-secrets-off-the-file-system.md)):
`readSecretSource(env)` picks one by `SECRET_SOURCE` from the `secretSources` registry and returns it, or every
settings error at once. Consumers depend only on `runtime-agnostic-shared-secret-contracts`; the process that starts
them hands in the source.

- **Layer:** An adapters library (`scope:shared`, `type:adapters`, `runtime:node`).

---

## How it fits together

[View in Mermaid Chart](https://mermaid.ai/d/ae0b8dc1-22a7-42a3-acc5-0ecf219b8da6)

```mermaid
flowchart LR
  start["a service's start-up"] -->|"readSecretSource(env)"| registry["src/index.ts<br/>secretSources, SECRET_SOURCE"]
  registry -->|"env (default)"| env["src/env<br/>the process environment"]
  registry -->|"aws-secrets-manager"| asm["src/aws-secrets-manager<br/>GetSecretValue, cached 5 minutes"]
  bws["bws run (local)<br/>or the test that starts the service"] -->|"sets variables"| env
  asm -->|"@aws-sdk/client-secrets-manager<br/>dual-stack endpoint"| sm[("AWS Secrets Manager")]
  tests["tests"] -->|"createMemorySecretSource"| memory["src/memory<br/>generated values"]
```

---

## Exports

| Export | File | Purpose |
|---|---|---|
| `secretSources` | `src/index.ts` | The registry: `env`, `aws-secrets-manager` |
| `SecretSourceKey` | `src/index.ts` | The registry's keys (`keyof`), the allowed values of `SECRET_SOURCE` |
| `SECRET_SOURCE` | `src/index.ts` | The selection setting, default `env` |
| `readSecretSource` | `src/index.ts` | The chosen source, or every settings error |
| `createMemorySecretSource` | `src/memory/memory-secret-source.ts` | A source over values a test generates; never a registry option |

---

## Settings

| Setting | Default | Meaning |
|---|---|---|
| `SECRET_SOURCE` | `env` | Which source to read secrets from: `env` (locally under `bws run`, and in tests) or `aws-secrets-manager` (on AWS) |
| `AWS_REGION` | none (Lambda sets it) | The Region of Secrets Manager; required by `aws-secrets-manager` |

Each consumer names its own secrets with `*_SECRET` settings (secret-name settings), never this library.

---

## How to run and test

```bash
pnpm nx run platform-shared-secrets:lint
pnpm nx run platform-shared-secrets:typecheck
pnpm nx run platform-shared-secrets:unit     # generated names and values; Secrets Manager is an injected stand-in
```

No test reaches AWS.

---

## Competencies

What this project does for items of the [competency register](../../../../docs/competencies.md), which alone holds
each item's status and target. Diagram: "How it fits together" above.

- **Decisions:** [ADR 0089](../../../../docs/adrs/records/security-and-auth/0089-secrets-off-the-file-system.md)

### Implemented

- **[Secrets read through one injected secret source](../../../../docs/competencies.md#secrets-read-through-one-injected-secret-source):**
  - the secret-source registry with the environment and AWS Secrets Manager options, and an in-memory source for
    tests (#272). Diagram: "How it fits together" above.
  - every service and provider adapter reads its secrets through it, and on the demo from AWS Secrets Manager (#272);
    tools read their keys from Bitwarden themselves, through `tools-secrets`. Diagram: "How it fits together" above.

### Planned

Nothing open for this project.

---

## Terms

Shared repository terms are defined in the [glossary](../../../../docs/glossary.md) and
[secrets architecture](../../../../docs/architecture/secrets.md#terms).
