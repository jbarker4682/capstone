# platform-data-mcp-e2e

End-to-end tests of the MCP data service (`platform-data-mcp-app`): its build output started as a real process on
port 4360, on a fresh tenant database, and called over HTTP the way the chat service calls it.

## How the stack is built

The stack is the data service alone (diagram: "How the stack is built" in
[apps/web/ui/chat/e2e/README.md](../../../web/ui/chat/e2e/README.md#how-the-stack-is-built), whose data service
this is):

1. The `e2e` script runs `playwright test` inside `with-postgres` (`tools-test-e2e`). It starts a throwaway
   PostgreSQL container and hands the run its secrets as environment variables, never files
   ([ADR 0089](../../../../docs/adr/0089-secrets-off-the-file-system.md)): the admin password in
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
a nonce, the method, the path and the body's SHA-256, and the signature is its hex HMAC-SHA256 under the signing key's bytes (`contextSecret()`, from
`INTERNAL_CONTEXT_SECRET_CURRENT`). An e2e project
cannot import `platform-shared-iam-data`, which holds the chat service's signer, and signing from the contract shows
the contract is enough to call the service. The user is the local user the seed writes for (`LOCAL_USER_ID`), and
its role `member` (`LOCAL_USER_ROLE`, spec 014 contracts/auth-and-api.md section 4), a role with access in `fin`, so
the service does not refuse it as `unknown_role`; both are typed out for the same reason.

## Targets

| Target | What it does |
|---|---|
| `e2e` | type-checks, builds `platform-data-mcp-app` and `platform-db-migrate-app`, then runs the Playwright tests inside `with-postgres` (`playwright.config.ts`) |
| `typecheck-e2e`, `lint` | type check and lint of the tests |

`package.json` lists `platform-data-mcp-app` and `platform-db-migrate-app` as implicit dependencies: the tests run
their build output as processes and never import them, so without the link `nx affected` would skip this suite when
one of them changes. E2e targets run one at a time (`nx.json`, `parallelism: false`), so this suite,
`platform-chat-e2e` and `chat-e2e` can share port 4360.

## How to run and test

Docker must be running: `with-postgres` stops with `Docker is not running or not reachable: start Docker Desktop and
run the tests again.` otherwise.

```bash
pnpm nx run platform-data-mcp-e2e:lint
pnpm nx run platform-data-mcp-e2e:typecheck-e2e
pnpm nx run platform-data-mcp-e2e:e2e
```

Reports: `dist/reports/apps/platform/data-mcp/e2e/e2e/`.

## Competencies

Rows in [docs/competencies.md](../../../../docs/competencies.md); diagrams: "How the stack is built" in
[apps/web/ui/chat/e2e/README.md](../../../web/ui/chat/e2e/README.md#how-the-stack-is-built) (this suite starts only
its data service), the data service's "How it fits together" in [apps/platform/data-mcp/app/README.md](../app/README.md)
and the overview in that file.

- Implemented:
  - The signed internal context checked from outside: unsigned, forged and replayed calls refused, and a call signed
    from the contract alone answered: 12-1, spec 012 T034, Phase 8 (#246), on the spec branch. Diagram: chat-e2e's
    "How the stack is built" (signed MCP). Row: "Signed internal context; prompt-injection threat model" in
    [8. Security](../../../../docs/competencies.md#8-security).
  - The MCP tool side from outside: stateless Streamable HTTP, exactly the three read tools, a query and a count that
    agree on the seeded rows, and SQL in a filter read as a value that changes nothing: 12-1, spec 012 T034, Phase 8
    (#246), on the spec branch. Diagram: chat-e2e's "How the stack is built" (data service). Row: "Agent host with MCP
    tools over deterministic operations" in
    [1. System design and architecture](../../../../docs/competencies.md#1-system-design-and-architecture).
  - The service runs with no password in any setting: Built, spec 012 Phase 8 (#246); since #272 commit 4 on the
    password and signing key `with-postgres` generates into environment variables, read through the `env` secret
    source, nothing written to a file. Diagram: chat-e2e's "How the stack is built" (the generated secrets). Rows:
    "Secrets never committed and never in a file" (Built) and "Secrets read through one injected secret source"
    (12-1) in [8. Security](../../../../docs/competencies.md#8-security).
- Planned: nothing open for this project. Its two 12-1 rows wait on the deploy to AWS after spec 012 merges (the
  owner's steps in tools-infra's [Chat in the VPC](../../../../tools/infra/README.md#chat-in-the-vpc)), not on this
  suite.

## Terms

- **E2e (end-to-end) test:** a test that drives a built app the way a caller does, from outside.
- **Implicit dependency:** a project-graph link declared in `package.json` `nx.implicitDependencies`, for a link no
  import shows.
- **`x-request-id`:** the response header carrying the id the service gave this request, for finding its log lines.
- **Docker:** the program that runs containers; `with-postgres` starts the PostgreSQL container through it.
- **`with-postgres`:** the `tools-test-e2e` bin that runs a command against a throwaway database; see
  `tools/test/e2e/README.md`.
- **Base64url:** a way to write bytes as text with only letters, digits, `-` and `_`, safe in a header.
- **SHA-256:** a fingerprint of data: any change to the body gives a different value.
- **HMAC-SHA256:** a signature made from data and a secret key; only a holder of the key can make or check it.
- **Nonce:** a value used once, so the service can tell a request sent again from a new one.
- **Replayed request:** the same signed request sent a second time; the service accepts each signed context once.
- **`mcp-session-id`:** the header a stateful MCP server sets to open a session; a stateless one never sets it.
- **SQL injection:** text sent as a value that tries to run as a database command.
- **MCP, Streamable HTTP (and stateless use), JSON-RPC, signed internal context, `traceparent`, secret source,
  secret-name setting, migration job, tenant, tenant login, affected, role key, role access:** see
  [docs/glossary.md](../../../../docs/glossary.md).
