# platform-db-migrate-e2e

End-to-end tests of the migration job (`platform-db-migrate-app`): its build output alone, run as a process against a
real PostgreSQL (`with-postgres` from `tools-test-e2e` starts a throwaway container and passes its address and a
secrets folder). This is the same output the migration Lambda runs on AWS.

## What it checks

`tests/e2e/install.spec.ts`:

1. The build output holds the job and every domain's migrations, and no installed packages.
2. It installs a tenant from the output alone.
3. A second `migrate` applies nothing.

## Targets

| Target | What it does |
|---|---|
| `e2e` | type-checks, builds `platform-db-migrate-app`, then runs the Playwright tests under `with-postgres` (`ADMIN_DATABASE_URL`, `SECRETS_DIR`) |
| `typecheck-e2e`, `lint` | type check and lint of the tests |

`package.json` lists `platform-db-migrate-app` as an implicit dependency (#127, spec 013 Phase 1): the tests run its
build output and never import it, so without the link `nx affected` would skip this suite when the job changes.

Docker must be running: the database is a container.

## How to run and test

```bash
pnpm nx run platform-db-migrate-e2e:lint
pnpm nx run platform-db-migrate-e2e:typecheck-e2e
pnpm nx run platform-db-migrate-e2e:e2e
```

Reports: `dist/reports/apps/platform/db-migrate/e2e/e2e/`.

## Competencies

Rows in [docs/competencies.md](../../../../docs/competencies.md); diagrams: the job's "How it fits together" in
[apps/platform/db-migrate/app/README.md](../app/README.md) and the overview in that file (this project has no diagram
of its own).

- Implemented:
  - Migration job with run history, installed from its build output alone: Built.
  - Real PostgreSQL in tests (Testcontainers): Built.
  - Picked by `nx affected` whenever the job changes (implicit dependency, #127): Built (spec 013 Phase 1).
  - Every test kind runs in CI, as part of the required `verify` check: Built (spec 013; required since spec 013's
    merge, [ADR 0065](../../../../docs/adr/0065-github-actions-ci-and-cd.md)).
- Planned: nothing open for this project.

## Terms

- **Build output:** the job's `dist/` folder with its dependencies inlined, run with no `node_modules`.
- **Implicit dependency:** a project-graph link declared in `package.json` `nx.implicitDependencies`, for a link no
  import shows.
- **E2e (end-to-end) test:** a test that drives a built app the way a user or caller does, from outside.
- **Testcontainers:** a library that starts throwaway Docker containers for tests.
- **Migration job, tenant, affected:** see [docs/glossary.md](../../../../docs/glossary.md).
