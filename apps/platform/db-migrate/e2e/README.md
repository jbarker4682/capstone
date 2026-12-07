# platform-db-migrate-e2e

End-to-end tests of the migration job (`platform-db-migrate-app`): its build output alone, run as a process against a
real PostgreSQL. This is the same output the migration Lambda runs on AWS.

- **Database:** `with-postgres` from `tools-test-e2e` starts a throwaway container and passes its address, its admin
  password and a new random password per tenant login as environment variables, never files.
- **Secrets:** the job reads those passwords through the `env` secret source under its default secret names, so the
  tests set no secret setting
  ([ADR 0089](../../../../docs/adrs/records/security-and-auth/0089-secrets-off-the-file-system.md)).

---

## How the run is built

[View in Mermaid Chart](https://mermaid.ai/d/4bbce2eb-cab6-4b47-8a89-5be429fc465d)

```mermaid
flowchart LR
  NX["Nx platform-db-migrate-e2e:e2e<br/>(apps/platform/db-migrate/e2e)"] --> B["build<br/>(platform-db-migrate-app)"]
  B --> OUT["build output dist/apps/platform/db-migrate/app/<br/>main.js and every domain's migrations"]
  NX --> WP["with-postgres<br/>(tools-test-e2e)"]
  WP --> PG[("PostgreSQL container")]
  WP --> ENV["environment variables:<br/>ADMIN_DATABASE_URL, POSTGRES_ADMIN_PASSWORD,<br/>one LOCAL_..._PASSWORD per tenant login"]
  WP --> PW["playwright test<br/>tests/e2e/install.spec.ts"]
  PW -- "1. reads the folder: the job, the migrations,<br/>no installed packages" --> OUT
  PW -- "2. runs it as a process: installs a tenant<br/>3. runs migrate again: nothing applied" --> OUT
  ENV -- "read through the env secret source" --> OUT
  OUT --> PG
```

---

## What it checks

`tests/e2e/install.spec.ts`:

1. The build output holds the job and every domain's migrations, and no installed packages.
2. It installs a tenant from the output alone.
3. A second `migrate` applies nothing.

---

## Targets

| Target | What it does |
|---|---|
| `e2e` | type-checks, builds `platform-db-migrate-app`, then runs the Playwright tests under `with-postgres` (`ADMIN_DATABASE_URL`, `--admin-password-env POSTGRES_ADMIN_PASSWORD`, one `--secret-env` per `LOCAL_*_PASSWORD`) |
| `typecheck-e2e`, `lint` | type check and lint of the tests |

`package.json` lists `platform-db-migrate-app` as an implicit dependency (#127, spec 013 Phase 1): the tests run its
build output and never import it, so without the link `nx affected` would skip this suite when the job changes.

Docker must be running: the database is a container.

---

## How to run and test

```bash
pnpm nx run platform-db-migrate-e2e:lint
pnpm nx run platform-db-migrate-e2e:typecheck-e2e
pnpm nx run platform-db-migrate-e2e:e2e
```

Reports: `dist/reports/apps/platform/db-migrate/e2e/e2e/`.

---

## Competencies

What this project does for items of the [competency register](../../../../docs/competencies.md), which alone holds
each item's status and target. Diagrams: ["How the run is built"](#how-the-run-is-built) above, the job's "How it
fits together" in [apps/platform/db-migrate/app/README.md](../app/README.md) and the
[architecture overview](../../../../docs/competencies.md#architecture-overview-c4-container-level).

### Implemented

- **[Migration job with run history](../../../../docs/competencies.md#migration-job-with-run-history):** the job
  installed from its build output alone, every domain's migrations included (the expectation reads each domain folder
  the output ships, so it follows `chat` and any new domain). Diagram: the job's "How it fits together"
  (`REGISTERED_DOMAINS`, the build config).
- **[Real PostgreSQL in tests (Testcontainers)](../../../../docs/competencies.md#real-postgresql-in-tests-testcontainers):**
  the run's throwaway PostgreSQL container, started by `with-postgres`.
- **[Secrets never committed and never in a file](../../../../docs/competencies.md#secrets-never-committed-and-never-in-a-file)**
  and **[Secrets read through one injected secret source](../../../../docs/competencies.md#secrets-read-through-one-injected-secret-source):**
  the job installs from passwords `with-postgres` generates into environment variables, nothing written to a file
  (#272). Diagram: the job's "How it fits together" (`jobSecrets`).
- **[Every test kind runs in CI](../../../../docs/competencies.md#every-test-kind-runs-in-ci):** this suite, as part
  of the required `verify` check (spec 013,
  [ADR 0065](../../../../docs/adrs/records/cloud-and-delivery/0065-github-actions-ci-and-cd.md)).
- **Picked by `nx affected` whenever the job changes:** the implicit dependency (#127, spec 013). No item of its own;
  the nearest is
  [PR gate: affected checks, started by hand, a required `verify` status](../../../../docs/competencies.md#pr-gate-affected-checks-started-by-hand-a-required-verify-status).

### Planned

Nothing open for this project.

---

## Terms

Shared repository terms are defined in the [glossary](../../../../docs/glossary.md) and
[secrets architecture](../../../../docs/architecture/secrets.md#terms).
