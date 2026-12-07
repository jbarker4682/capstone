# runtime-agnostic-shared-secret-contracts

The one interface every secret is read through: `SecretSource.get(name)` returns a secret's value by its name, and
refuses with `SecretError`, which names the secret and never its value. Consumers (provider adapters, services, domains)
depend only on this library and never know which store holds a secret
([ADR 0089](../../../../docs/adrs/records/security-and-auth/0089-secrets-off-the-file-system.md)).

- **Registry option:** `SecretSourceAdapter` is one option of a secret-source registry.
- **Project type:** A contracts library (`scope:shared`, `type:contracts`, `runtime:agnostic`).

---

## How it fits together

[View in Mermaid Chart](https://mermaid.ai/d/ca209ea9-aca5-4626-b5f8-d28c7ab6e8c4)

```mermaid
flowchart LR
  consumer["a consumer<br/>(provider adapter, service)"] -->|"secrets.get(name)"| contract["runtime-agnostic-shared-secret-contracts<br/>SecretSource"]
  sources["platform-shared-secrets<br/>env, aws-secrets-manager, memory"] -->|"implements"| contract
  contract -->|"refuses with"| error["SecretError<br/>(the name, never the value)"]
```

---

## Exports

| Export | File | Purpose |
|---|---|---|
| `SecretSource` | `src/secret-source.ts` | `get(name)`: the secret's value, or a `SecretError` |
| `SecretSourceAdapter` | `src/secret-source.ts` | `create(env)`: one registry option checks its own settings and makes its source, or returns every error |
| `SecretError` | `src/secret-error.ts` | A missing or unreadable secret; `secretName` names it, the message never holds a value |

---

## Settings

None.

---

## How to run and test

```bash
pnpm nx run runtime-agnostic-shared-secret-contracts:lint
pnpm nx run runtime-agnostic-shared-secret-contracts:typecheck
pnpm nx run runtime-agnostic-shared-secret-contracts:unit     # src/tests/secret-error.unit.ts
```

---

## Competencies

What this project does for items of the [competency register](../../../../docs/competencies.md), which alone holds each
item's status and target. Diagram: "How it fits together" above.

- **Decisions:** [ADR 0089](../../../../docs/adrs/records/security-and-auth/0089-secrets-off-the-file-system.md)

### Implemented

- **[Secrets read through one injected secret source](../../../../docs/competencies.md#secrets-read-through-one-injected-secret-source):**
  - the secret-source interface (#272). Diagram: "How it fits together" above.
  - every service and provider adapter reads its secrets through it (#272); tools read their keys from Bitwarden
    themselves, through `tools-secrets`. Diagram: "How it fits together" above.

### Planned

Nothing open for this project.

---

## Terms

Shared repository terms are defined in the [glossary](../../../../docs/glossary.md) and
[secrets architecture](../../../../docs/architecture/secrets.md#terms).
