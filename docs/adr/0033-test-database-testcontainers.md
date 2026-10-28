# 0033. Functional-test database through Testcontainers in tools-test-isolated

- Status: Accepted
- Date: 2026-10-28
- Source: spec 010 research R3, R4; FR-018 to FR-021; Phase 5 (#79)

## Context

The data library's functional tests must run against a real PostgreSQL started automatically by the functional
target, with no test seeing another's data, repeatably, and with a clear message when Docker isn't running. Test
tooling lives in tool projects (ADR 0004), grouped by execution model (ADR 0009); functional tests were browser-only
until this spec.

## Decision

- `createFunctionalTestConfig` gains `environment: 'browser' | 'node'` (default `browser`, so existing callers are
  unchanged) and `database: 'postgres'`.
- `database: 'postgres'` adds a Vitest global setup that starts one `postgres:17.11-alpine` container per run
  through `@testcontainers/postgresql` and provides its admin URL to the tests.
- `createTestDatabase()` (export `tools-test-isolated/postgres`) creates a uniquely named empty database for one test
  file; `drop()` removes it.
- When Testcontainers can't find a container runtime, the run fails at once with: `Docker is not running or not
  reachable: start Docker Desktop and run the tests again.`

## Consequences

- Library tests never import Testcontainers or Vitest; the container is removed at the end of a run, and
  Testcontainers' cleanup container removes it if the run is killed.
- Developers need Docker Desktop running for functional tests that use the database.
- The Docker-missing message depends on Testcontainers' error text. The hands-on Docker-stopped check could not run on
  the owner's WSL machine (stopping Docker Desktop breaks the WSL session), so it moves to CI, along with detecting
  the failure by step instead of by text (#80).

## Alternatives considered

- A Compose file run from global setup: no library, but a fixed port can clash, containers are left behind when a run
  is killed, and the readiness wait and teardown are ours to write.
- Our own `docker run`: re-implements port mapping, readiness, cleanup on kill, and error mapping.
- A database the developer starts by hand: fails the requirement that the test target provides it.
- A separate `createNodeFunctionalTestConfig`: a second factory to keep in step with the first.
- A new `tools/test/database` project: a tool for one global setup; this is the isolated execution model.
