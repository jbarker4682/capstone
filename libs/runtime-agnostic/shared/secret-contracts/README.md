# runtime-agnostic-shared-secret-contracts

The one interface every secret is read through: `SecretSource.get(name)` returns a secret's value by its name, and
refuses with `SecretError`, which names the secret and never its value. `SecretSourceAdapter` is one option of a
secret-source registry. Consumers (provider adapters, services, domains) depend only on this library and never know
which store holds a secret ([ADR 0089](../../../../docs/adr/0089-secrets-off-the-file-system.md)). A contracts
library (`scope:shared`, `type:contracts`, `runtime:agnostic`).

## How it fits together

```mermaid
flowchart LR
  consumer["a consumer<br/>(provider adapter, service)"] -->|"secrets.get(name)"| contract["runtime-agnostic-shared-secret-contracts<br/>SecretSource"]
  sources["platform-shared-secrets<br/>env, aws-secrets-manager, memory"] -->|"implements"| contract
  contract -->|"refuses with"| error["SecretError<br/>(the name, never the value)"]
```

## Exports

| Export | File | Purpose |
|---|---|---|
| `SecretSource` | `src/secret-source.ts` | `get(name)`: the secret's value, or a `SecretError` |
| `SecretSourceAdapter` | `src/secret-source.ts` | `create(env)`: one registry option checks its own settings and makes its source, or returns every error |
| `SecretError` | `src/secret-error.ts` | A missing or unreadable secret; `secretName` names it, the message never holds a value |

## Settings

None.

## How to run and test

```bash
pnpm nx run runtime-agnostic-shared-secret-contracts:lint
pnpm nx run runtime-agnostic-shared-secret-contracts:typecheck
pnpm nx run runtime-agnostic-shared-secret-contracts:unit     # src/tests/secret-error.unit.ts
```

## Competencies

Rows in [docs/competencies.md](../../../../docs/competencies.md). Diagram: "How it fits together" above; decision:
[ADR 0089](../../../../docs/adr/0089-secrets-off-the-file-system.md).

- Implemented:
  - The secret-source interface (#272 commit 2): 12-1. Diagram: "How it fits together" above. Row: "Secrets read
    through one injected secret source" in [8. Security](../../../../docs/competencies.md#8-security).
- Planned:
  - Every service, provider adapter and tool reads its secrets through it: 12-1, #272 commits 3 to 6. Diagram: "How it
    fits together" above. Row: "Secrets read through one injected secret source" in
    [8. Security](../../../../docs/competencies.md#8-security).

## Terms

- **Secret source, secret-name setting, option registry:** see [docs/glossary.md](../../../../docs/glossary.md)
  (Workspace and workflow).
- **Contracts library:** a project that holds only shared types and plain error classes.
- **ADR (architecture decision record):** see [docs/glossary.md](../../../../docs/glossary.md).
