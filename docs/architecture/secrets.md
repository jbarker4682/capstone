# Secrets

Decisions: [ADR 0043](../adr/0043-secrets-injected-as-files.md), [ADR 0057](../adr/0057-migration-job-history-and-secrets-layout.md).
Requirement: spec 011 FR-059. No password is ever committed, written into an image, or put in a URL setting. Files
live under `SECRETS_DIR`: `<SECRETS_DIR>/admin` and `<SECRETS_DIR>/<tenant>/<base>_lgn`, each tenant login's file
named by the login without its tenant (`fin_wrtr_lgn` for `local_fin_wrtr_lgn`;
[ADR 0070](../adr/0070-unit-of-work-orchestrator.md)).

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
    M["local/db_mgrtr_lgn"]
    W["local/fin_wrtr_lgn"]
    R["local/fin_rdr_lgn"]
    U["local/audit_rdr_lgn"]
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
- The layout (`<dir>/admin`, `<dir>/<tenant>/<base>_lgn`) is the one a real store would mount.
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
- End state: the store creates short-lived logins per service lease as members of our group roles (`fin_wrtr_grp`,
  `fin_rdr_grp`, …), so no long-lived password exists. The deployment spec chooses the product.
- Keeping secrets out of code also needs secret scanning before commit and in CI (backlog with #18).

## Terms

- **Tenant, tenant login, group role, login, role base, migration job, ADR, gitleaks:** see
  [docs/glossary.md](../glossary.md).
- **`SECRETS_DIR`:** the setting naming the folder that holds every password file.
- **Password file (`*_PASSWORD_FILE`):** a file holding one login's password; a service's setting names the file,
  never the value.
- **Secrets store:** a service that keeps secret values encrypted and controls and logs who reads them (Vault,
  OpenBao, or a cloud secret manager); the local folder stands in for one (the mock store).
- **Automation identity:** the account a program, not a person, acts as.
- **Bootstrap:** creating a tenant's database and logins (`bootstrapTenant`).
- **Compose:** Docker Compose, which starts the local PostgreSQL container from `compose.yaml`.
- **Mode `0600`:** file permissions that let only the file's owner read or write it.
- **Gitignored:** listed in `.gitignore`, so git never tracks or commits it.
- **Rotation:** replacing a secret's value with a new one.
- **Kubernetes External Secrets, Secrets Store CSI driver, Vault Agent, Docker `secrets:`:** common tools that copy
  values from a secrets store into files a running program reads.
- **Dynamic, short-lived login (lease):** a login the store creates for one service for a limited time and then
  removes.
- **Secret scanning:** a check that looks for passwords and keys in files before they are committed or merged.
- **CI:** continuous integration, the checks that run on every pull request.
- **FR:** a numbered functional requirement in a spec (`FR-059`).
