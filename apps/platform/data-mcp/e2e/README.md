# platform-data-mcp-e2e

End-to-end tests of the MCP data service (`platform-data-mcp-app`): its build output started as a real process on
port 4360, on a fresh tenant database, and called over HTTP the way the chat service calls it.

---

## How the stack is built

[View in Mermaid Chart](https://mermaid.ai/d/ddfe3444-2f03-4f4a-be7e-c675a26310a3)

```mermaid
flowchart LR
  NX["Nx platform-data-mcp-e2e:e2e<br/>(apps/platform/data-mcp/e2e)"] --> WP["with-postgres<br/>(tools-test-e2e)"]
  WP --> PG[("PostgreSQL container<br/>database e2e")]
  WP --> SEC["generated secrets as environment variables:<br/>admin password, login passwords, signing key<br/>(tools-test-e2e)"]
  WP --> JOB["install, seed<br/>(platform-db-migrate-app main.js)"]
  JOB --> PG
  WP --> PW["playwright test<br/>(tools-test-e2e createE2EConfig)"]
  PW --> MCP["data service :4360<br/>(platform-data-mcp-app main.js)"]
  T["tests/e2e/service.spec.ts, mcp.spec.ts"] -- "GET /health" --> MCP
  T --> SIGN["tests/e2e/signed-request.ts<br/>signs each call from the contract alone,<br/>node:crypto and the signing key"]
  SIGN -- "POST /mcp with the signed context" --> MCP
  MCP -- fin reader login --> PG
```

The stack is the data service alone (the whole stack it belongs to: "How the stack is built" in
[apps/web/ui/chat/e2e/README.md](../../../web/ui/chat/e2e/README.md#how-the-stack-is-built), whose data service
this is):

1. The `e2e` script runs `playwright test` inside `with-postgres` (`tools-test-e2e`). It starts a throwaway
   PostgreSQL container and hands the run its secrets as environment variables, never files
   ([ADR 0089](../../../../docs/adrs/records/security-and-auth/0089-secrets-off-the-file-system.md)): the admin password in
   `POSTGRES_ADMIN_PASSWORD` (`--admin-password-env`), and a new random value for each login's password
   (`LOCAL_DB_MIGRATOR_PASSWORD` to `LOCAL_CHAT_FIN_ORCHESTRATOR_PASSWORD`) and for the signing key
   (`INTERNAL_CONTEXT_SECRET_CURRENT`), one `--secret-env` each, with `SECRET_SOURCE=env`.
2. Two `--setup` steps run the migration job's build output (`dist/apps/platform/db-migrate/app/main.js`) in
   order: `install` (with `TENANT=e2e`, set through `env` since the steps run without a shell) bootstraps the tenant
   database with those passwords and runs every domain's migrations; `seed` writes the local user's sample expenses.
3. Playwright starts the data service on port 4360 (`playwright.config.ts`), ready when `/health` answers, with the
   settings production passes (`tests/e2e/service-settings.ts`): `DATABASE_URL` is the admin URL with no password and
   the database `/e2e` (the service sets its own login), and no secret setting: the service reads the `fin_rdr_lgn`
   password and the signing key from those variables under its default secret names. Run outside the target, the
   settings throw `<NAME> is not set; run the e2e target, which starts with-postgres`.

A run needs Docker and leaves nothing behind: the container is removed however it ends, no secret is written to a
file, and the next run starts from a new database with new secrets.

---

## What it checks

`tests/e2e/service.spec.ts`:

1. `GET /health` answers and echoes `x-request-id`.
2. The service refuses to start with an invalid `PORT` and names the setting.

`tests/e2e/mcp.spec.ts` (spec 012 T034): every call is a `POST /mcp` that accepts a JSON reply or an event stream.

3. A call with no signed context gets `401 { error: 'missing_header' }`, and one signed with another key gets
   `401 { error: 'bad_signature' }`, before any MCP handler runs.
4. The same signed request sent twice: the second gets `403 { error: 'replayed' }`.
5. Stateless: `initialize` and then `tools/list`, as two signed requests with no session header, are both answered,
   and neither reply sets `mcp-session-id`.
6. `tools/list` names exactly the three read tools spec 012's contracts/mcp-server.md lists: `aggregate_dataset`,
   `describe_datasets`, `query_dataset`.
7. A `query_dataset` of the signed user's expenses counts more than 0 rows, and an `aggregate_dataset` count agrees.
8. A filter whose value is SQL text (`'; DELETE FROM fin.expenses; --`) is matched as a value: no error, no rows,
   and the count afterwards is unchanged.

`tests/e2e/signed-request.ts` signs each call from spec 012's contracts/mcp-server.md "Transport & Security" alone,
with `node:crypto`: the context is base64url JSON of the user id, the user's role key, a new `traceparent`, the time,
a nonce, the method, the path and the body's SHA-256, and the signature is its hex HMAC-SHA256 under the signing key's
bytes (`contextSecret()`, from `INTERNAL_CONTEXT_SECRET_CURRENT`).

An e2e project cannot import `platform-shared-iam-data`, which holds the chat service's signer, and signing from the
contract shows the contract is enough to call the service. The user is the local user the seed writes for
(`LOCAL_USER_ID`), and its role `member` (`LOCAL_USER_ROLE`, spec 014 contracts/auth-and-api.md section 4), a role with
access in `fin`, so the service does not refuse it as `unknown_role`; both are typed out for the same reason.

---

## Targets

| Target | What it does |
|---|---|
| `e2e` | type-checks, builds `platform-data-mcp-app` and `platform-db-migrate-app`, then runs the Playwright tests inside `with-postgres` (`playwright.config.ts`) |
| `typecheck-e2e`, `lint` | type check and lint of the tests |

`package.json` lists `platform-data-mcp-app` and `platform-db-migrate-app` as implicit dependencies: the tests run
their build output as processes and never import them, so without the link `nx affected` would skip this suite when
one of them changes. E2e targets run one at a time (`nx.json`, `parallelism: false`), so this suite,
`platform-chat-e2e` and `chat-e2e` can share port 4360.

---

## How to run and test

Docker must be running: `with-postgres` stops with `Docker is not running or not reachable: start Docker Desktop and
run the tests again.` otherwise.

```bash
pnpm nx run platform-data-mcp-e2e:lint
pnpm nx run platform-data-mcp-e2e:typecheck-e2e
pnpm nx run platform-data-mcp-e2e:e2e
```

Reports: `dist/reports/apps/platform/data-mcp/e2e/e2e/`.

---

## Competencies

What this project does for items of the [competency register](../../../../docs/competencies.md), which alone holds
each item's status and target. Diagrams: ["How the stack is built"](#how-the-stack-is-built) above, the data
service's "How it fits together" in [apps/platform/data-mcp/app/README.md](../app/README.md) and the
[architecture overview](../../../../docs/competencies.md#architecture-overview-c4-container-level).

### Implemented

- **[Signed internal context; prompt-injection threat model](../../../../docs/competencies.md#signed-internal-context-prompt-injection-threat-model):**
  the signed internal context checked from outside: unsigned, forged and replayed calls refused, and a call signed
  from the contract alone answered (spec 012, #246). Diagram: "How the stack is built" (the signed call).
- **[Agent host with MCP tools over deterministic operations](../../../../docs/competencies.md#agent-host-with-mcp-tools-over-deterministic-operations):**
  the MCP tool side from outside: stateless Streamable HTTP, exactly the three read tools, a query and a count that
  agree on the seeded rows, and SQL in a filter read as a value that changes nothing (spec 012, #246). Diagram: "How
  the stack is built" (the data service).
- **[Secrets never committed and never in a file](../../../../docs/competencies.md#secrets-never-committed-and-never-in-a-file)**
  and **[Secrets read through one injected secret source](../../../../docs/competencies.md#secrets-read-through-one-injected-secret-source):**
  the service runs with no password in any setting (spec 012, #246), on the password and signing key `with-postgres`
  generates into environment variables, read through the `env` secret source, nothing written to a file (#272).
  Diagram: "How the stack is built" (the generated secrets).

### Planned

Nothing open for this project.

---

## Terms

Shared repository terms are defined in the [glossary](../../../../docs/glossary.md) and
[tools-test-e2e](../../../../tools/test/e2e/README.md#terms).
