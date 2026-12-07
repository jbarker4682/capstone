# Implementation Plan: PostgreSQL data platform

**Branch**: `010-data-platform` | **Date**: 2026-10-28 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/010-data-platform/spec.md`

## Summary

A new Node library, `platform-shared-postgres` (`libs/platform/shared/postgres`), gives platform apps PostgreSQL
access: a bounded pool, a `sql` tagged template that only builds parameterized statements, typed rows through a
caller-supplied parser, transactions, JSONB values, and a forward-only migration runner that applies a consumer's
folder of `.sql` files and checks recorded history against it. It is built on `pg` (node-postgres) with our own
small interface on top ([research.md](./research.md) R1, R2). `tools-test-isolated` gains a Node mode for functional
tests and a PostgreSQL option that starts a throwaway container through Testcontainers, plus `createTestDatabase()`
for one empty database per test file (R3, R4). The library's functional tests, with a sample-table migration as a
fixture, prove every acceptance scenario. Three ADRs record the database choice, the data access approach, and the
test database. No platform app, no e2e test, no cloud.

## Technical Context

**Language/Version**: TypeScript 7 (strict), ESM, Node >= 22.23.4

**Primary Dependencies**: new: `pg` 8.23.1 and `@types/pg` 8.23.1 (library and tool), `@testcontainers/postgresql`
12.2.1 (tool only), each added to the pnpm catalog (ADR 0007). Existing: Vitest 5.0.4 through `tools-test-isolated`.

**Storage**: PostgreSQL 17 (Docker image pinned to an exact minor tag, R8)

**Testing**: Vitest through `tools-test-isolated`: unit tests (Node) for pure logic (statement building, URL checks,
redaction, migration file parsing); functional tests (Node mode, new) against a real database

**Target Platform**: Node on Linux (WSL 2) with Docker Desktop; standard PostgreSQL so RDS, Aurora PostgreSQL, and
Snowflake Postgres can be used later by changing the URL

**Project Type**: library (Node adapter) plus a test-tool extension

**Performance Goals**: none beyond local use; pool size and timeouts are settings (R7)

**Constraints**: no `any`, no logging in the library, no password in any error or report, no `pg` types in the
public interface, tool code never in runtime output

**Scale/Scope**: one new library (about 300 lines of source), one tool extension, one fixture migration, three ADRs

## Constitution Check

*GATE: checked before research and again after design.*

| Principle | Check | Result |
|---|---|---|
| I. Monorepo discipline | Library at `libs/platform/shared/postgres` via `create-library`; tags `scope:shared type:adapters runtime:node`; no Nx plugins; entry-point imports only | Pass |
| II. Tooling through tool projects | Test database lives in `tools-test-isolated`; the library's tests call its interface and never import Testcontainers or Vitest directly; nothing from tools reaches runtime output; reports in `dist/reports/...` | Pass |
| III. Test-backed changes | Every acceptance scenario has a functional test (SC-003); unit tests for pure helpers; tool changes have their own tests; nothing skipped | Pass |
| IV. Strict, minimal TypeScript | Typed rows via a parser (R6), no `any` or casts; minimal API from `src/index.ts` ([contracts/postgres-library.md](./contracts/postgres-library.md)) | Pass |
| V. Bounded AI integration | Not touched | N/A |
| Technology & dependency constraints | Three new dependencies with synopses (R1, R3); `tools-test-isolated` interface change ([contracts/test-database.md](./contracts/test-database.md)) and `pnpm-workspace.yaml` catalog entries are ask-first items, approved with this plan | Pass, approval required |
| Workflow & quality gates | §5 verification with `--skip-nx-cache`; failures stop work | Pass |

Post-design re-check: the design adds no project beyond the library, no Nx plugin, and no root dependency. No
amendment is needed (R9). No violations, so Complexity Tracking is empty.

## Project Structure

### Documentation (this feature)

```text
specs/010-data-platform/
├── handoff.md
├── spec.md
├── plan.md               # this file
├── research.md           # R1–R9
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── postgres-library.md
│   └── test-database.md
├── checklists/requirements.md
└── tasks.md              # /speckit-tasks
```

### Source Code (repository root)

```text
libs/platform/shared/postgres/            # new: platform-shared-postgres
├── package.json                          # deps: pg; devDeps: @types/pg, tools-lint, tools-test-isolated
├── README.md                             # FR-023
├── vitest.config.ts                      # unit (generated)
├── vitest.functional.config.ts           # createFunctionalTestConfig({ environment: 'node', database: 'postgres' })
├── tsconfig.json, tsconfig.unit.json, tsconfig.functional.json
├── src/
│   ├── index.ts                          # public interface only
│   ├── config.ts                         # URL and option checks, redaction (R7)
│   ├── sql.ts                            # sql tag, json marker
│   ├── database.ts                       # pool, query, execute, transaction, close, error mapping
│   ├── errors.ts
│   ├── migrate.ts                        # runner (R2)
│   └── tests/*.unit.ts                   # pure logic (ADR 0029)
└── tests/functional/
    ├── fixtures/migrations/0001_create_sample_records.sql
    ├── queries.test.ts                   # User Story 1
    ├── transactions.test.ts
    ├── json.test.ts
    ├── connection.test.ts                # pool, close, unreachable, config errors
    └── migrations.test.ts                # User Story 2 (copies fixtures to temp folders for failure cases)

tools/test/isolated/                      # changed: tools-test-isolated
├── package.json                          # deps: @testcontainers/postgresql, pg; exports ./postgres, new preset
├── presets/tsconfig.functional.node.json # new
├── types/functional-node.d.ts            # new
└── src/
    ├── functional/config.ts              # environment and database options (R4)
    ├── functional/tests/config.unit.ts   # new options
    └── postgres/                         # new
        ├── global-setup.ts               # start container, provide admin URL, Docker-missing message
        ├── test-database.ts              # createTestDatabase
        └── tests/*.unit.ts

docs/adrs/records/data-platform-and-schema/0031-postgresql.md, 0032-data-access-and-migrations.md, docs/adrs/records/testing-and-quality/0033-test-database-testcontainers.md
docs/adrs/README.md                        # index rows
pnpm-workspace.yaml                       # catalog: pg, @types/pg, @testcontainers/postgresql
pnpm-lock.yaml                            # via pnpm install only
```

**Structure Decision**: one library and one tool extension, as above. The library is generated, then gains its
functional-test files by hand (the generator gives platform libraries unit tests only; teaching the generator a
Node functional option is left for when a second Node library needs it).

## Phases (for /speckit-tasks)

1. **Spike and setup**: T001 spike (R3: Testcontainers from Vitest global setup on WSL, Docker-missing message;
   R8: confirm PostgreSQL 17 on each managed service); add catalog entries and install; generate the library.
2. **Test tooling** (blocks the stories): Node mode and the PostgreSQL option in `tools-test-isolated`, with tests.
3. **User Story 1**: config, `sql`/`json`, database, errors; unit and functional tests.
4. **User Story 2**: migration runner and fixture migration; functional tests.
5. **User Story 3**: repeatability (SC-002) and the Docker-missing check.
6. **Polish**: READMEs, ADRs 0031–0033, §5 verification.

## Complexity Tracking

No violations.
