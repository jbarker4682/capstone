# Quickstart: validate the PostgreSQL data platform

## Prerequisites

- Docker Desktop running (WSL integration enabled); `docker version` shows a server version.
- `pnpm install` done on the spec branch.

## Run

```bash
pnpm nx run platform-shared-postgres:functional --skip-nx-cache
```

Expected: one PostgreSQL container starts, every functional test passes, the container is gone afterwards
(`docker ps` shows no `postgres` container from the run). In CI, JUnit reports are written to
`dist/reports/libs/platform/shared/postgres/functional/`; local runs print results to the terminal.

## Scenarios

| What | How | Expected |
|---|---|---|
| Read and write (User Story 1) | functional tests in `libs/platform/shared/postgres/tests/functional/` | all pass ([contracts/postgres-library.md](./contracts/postgres-library.md)) |
| Migrations (User Story 2) | the same run; fixture folder `tests/functional/fixtures/migrations/` | all pass ([data-model.md](./data-model.md)) |
| Repeatable (SC-002) | run the command above 10 times in a row | 10 passes, no cleanup |
| Docker missing (FR-020) | stop Docker Desktop, run the command | fails at once with the Docker message ([contracts/test-database.md](./contracts/test-database.md)) |
| Existing browser functional tests unchanged | `pnpm nx run design-system:functional --skip-nx-cache` | passes as before |
| Definition of done (SC-007) | `pnpm nx affected -t lint typecheck typecheck-unit unit typecheck-functional functional --skip-nx-cache` | passes |
