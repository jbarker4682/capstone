# Secrets

Decisions: [ADR 0043](../adr/0043-secrets-injected-as-files.md), [ADR 0057](../adr/0057-migration-job-history-and-secrets-layout.md).
Requirement: spec 011 FR-059. No password is ever committed, written into an image, or put in a URL setting. Files
live under `SECRETS_DIR`: `<SECRETS_DIR>/admin` and `<SECRETS_DIR>/<tenant>/<login>`.

## Who owns what

| Party | Owns or does |
|---|---|
| Secrets store (later: Vault, OpenBao, or a cloud secret manager) | The values, encrypted at rest; access policies; rotation; the access log |
| Platform or security team | The store and its policies |
| Installer (automation identity) | Creates a tenant's secrets, then bootstraps the tenant with the same values |
| Each service | Reads only its own secrets, as files named by `*_PASSWORD_FILE` settings; never knows which store exists |
| Developers | Never see production values; locally, values are generated on their machine |
| Auditors | Read the store's access log, not the values |

## Local development now: a generated mock store

[Mermaid Chart copy](https://mermaid.ai/app/projects/a3740adb-cd94-4d9a-953e-2d5bd2273f89/diagrams/de0fc525-78fd-43d7-b2b5-3dca0599ecce/version/v0.1/edit)

```mermaid
flowchart LR
  subgraph store["mock secrets store: .local/secrets/ (gitignored, 0600)"]
    A["admin"]
    M["local/migrator"]
    W["local/fin_writer"]
    R["local/fin_reader"]
    U["local/audit_reader"]
  end
  INIT["secrets-init (random values, only if missing)"] --> store
  C["Compose postgres (POSTGRES_PASSWORD_FILE)"] -- reads --> A
  I["db-install: bootstrap + migrate"] -- reads --> store
  I -- "CREATE ROLE ... PASSWORD (value from file)" --> PG[("PostgreSQL")]
  S["services (*_PASSWORD_FILE)"] -- "reads only its own file" --> W
  S -- connect --> PG
```

- `secrets-init` (a `platform-db-migrate-app` command, run by `db-up`) writes random values only for missing files,
  with mode `0600`, and never prints one; the folder is gitignored and survives restarts.
- The layout (`<dir>/admin`, `<dir>/<tenant>/<login>`) is the one a real store would mount.
- Tests generate random passwords per run: the shared test container keeps its admin password in memory, and
  `createTestTenant` writes each tenant login's password to a mode `0600` file in a temporary folder (removed by
  `drop()`) so tests exercise `passwordFile` too (ADR 0057).

## Production later: same readers, a real store

[Mermaid Chart copy](https://mermaid.ai/app/projects/a3740adb-cd94-4d9a-953e-2d5bd2273f89/diagrams/22273516-270a-46ae-8329-d5c8696551c4/version/v0.1/edit)

```mermaid
flowchart LR
  INST["installer (automation identity)"] -- "generate, put" --> VS[("secrets store: Vault or cloud, encrypted, access logged")]
  INST -- "bootstrap with the same values" --> PG[("tenant database")]
  VS -- "platform injects as files (/run/secrets/...)" --> S["each service (*_PASSWORD_FILE)"]
  S -- connect --> PG
  VS -. "later: dynamic, short-lived logins" .-> PG
```

- Injection by files is the common pattern (Kubernetes External Secrets or the Secrets Store CSI driver, Vault Agent,
  Docker `secrets:`), so moving to a real store changes only the writer.
- End state: the store creates short-lived logins per service lease as members of our group roles (`fin_writer`,
  `fin_reader`, …), so no long-lived password exists. The deployment spec chooses the product.
- Keeping secrets out of code also needs secret scanning before commit and in CI (backlog with #18).
