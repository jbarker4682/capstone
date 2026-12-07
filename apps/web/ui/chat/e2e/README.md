# chat-e2e

End-to-end tests of the chat app's own user journeys (`chat-app`), run through the deployed host (`host-app`) on a
test CDN, as a user would reach them, against the real chat service, data service and database.

- **Host behavior:** Host behavior itself (routing, loading, failures, release) is tested in `host-e2e`.
- **Build, deploy and serve:** Its build, deploy and serve steps are `tools-test-e2e` bins.

---

## How the stack is built

[View in Mermaid Chart](https://mermaid.ai/d/f860cdf0-46d0-4333-a86e-8f3c21e90ed3)

```mermaid
flowchart LR
  NX["Nx chat-e2e:e2e<br/>(apps/web/ui/chat/e2e)"] --> WP["with-postgres<br/>(tools-test-e2e)"]
  WP --> PG[("PostgreSQL container")]
  WP --> SEC["generated secrets as environment variables:<br/>admin password, login passwords, signing key<br/>(tools-test-e2e)"]
  WP --> JOB["install, seed<br/>(platform-db-migrate-app main.js)"]
  JOB --> PG
  WP --> PW["playwright test<br/>(tools-test-e2e createE2EConfig)"]
  PW --> CDN["serve-cdn :4350, /api/chat route<br/>(tools-deploy)"]
  PW --> MCP["data service :4361<br/>(platform-data-mcp-app main.js)"]
  PW --> FAKE["fake-ollama :4362<br/>(tools-test-e2e)"]
  PW --> CHAT["chat service :4360<br/>(platform-chat-app main.js)"]
  B["Chromium"] --> CDN
  CDN --> CHAT
  CHAT -- signed MCP --> MCP
  CHAT --> FAKE
  CHAT --> PG
  MCP -- fin reader login --> PG
```

`platform-chat-e2e` builds the same stack without the CDN and the browser (the chat service is its first server);
`platform-data-mcp-e2e` starts only the data service.

Each run builds its own world from nothing:

1. `e2e-deploy` publishes `chat-app` and `host-app` into the test CDN.
2. The `e2e` script runs `playwright test` inside `with-postgres` (see `tools/test/e2e/README.md`). It starts a
   throwaway PostgreSQL container and hands the run its secrets as environment variables, never files
   ([ADR 0089](../../../../../docs/adrs/records/security-and-auth/0089-secrets-off-the-file-system.md)): the admin password in
   `POSTGRES_ADMIN_PASSWORD` (`--admin-password-env`), and a new random value for each login's password
   (`LOCAL_DB_MIGRATOR_PASSWORD` to `LOCAL_CHAT_FIN_ORCHESTRATOR_PASSWORD`) and for the signing key
   (`INTERNAL_CONTEXT_SECRET_CURRENT`), one `--secret-env` each, with `SECRET_SOURCE=env`.
3. Two `--setup` steps run the migration job's build output (`dist/apps/platform/db-migrate/app/main.js`) in
   order: `install` (with `TENANT=e2e`, set through `env` since the steps run without a shell) bootstraps the tenant
   database with those passwords and runs every domain's migrations; `seed` writes the local user's sample expenses.
4. Playwright starts the servers (`playwright.config.ts`, settings in `tests/e2e/service-settings.ts`), each from its
   build output with the settings production passes:

| Port | Server | Ready when |
|---|---|---|
| 4350 | `serve-cdn` on the test CDN, the tests' `baseURL`; it forwards `/api/chat` to the chat service | `/registry.json` answers |
| 4361 | the data service (`platform-data-mcp-app`), on the tenant's fin reader login | `/health` answers |
| 4362 | `fake-ollama --replies fixtures/model-replies.json` | `/` answers |
| 4360 | the chat service (`platform-chat-app`), `AI_PROVIDER=ollama`, `AI_MODEL=fake-model`, `OLLAMA_HOST` the fake model (`FAKE_AI`), `AUTH_MODE=local` | `/health` answers |

The services start in that order, after the CDN. Both services get `DATABASE_URL` as the admin URL with no password
and the database `/e2e` (each service sets its own login), and no secret setting: each reads its login passwords
(the chat service: `chat_wrtr_lgn`, `fin_rdr_lgn`, `chat_fin_orc_lgn`; the data service: `fin_rdr_lgn`) and the one
signing key both share from those variables, under its default secret names.

The chat service calls the data service at `http://127.0.0.1:4361/mcp`: the client signs the URL's path, and the
data service answers only `/mcp`. Its `TIME_ZONE` is set to `America/New_York`, not left to the default, so a test
computes "today" in the same zone the service checks an expense's date in.

The chat service runs with `AUTH_MODE=local`, the local sign-in option, and no `OWNER_ID`, so every request acts as
the default login `local.developer` (`e2e-real` too). `workers: 1`: every test works on that one person's data, so a
count read before a change must not see another test's change.

`service-settings.ts` is a second copy of `platform-chat-e2e`'s settings, since one e2e project cannot import
another's files. Run outside the target, it throws `<NAME> is not set; run the e2e target, which starts
with-postgres`.

The fake model's replies (`fixtures/model-replies.json`): each prompt has three replies in order, the tool phase's
calls (`query_dataset` for expenses, up to 200 rows, the row cap, so the pager and the card count the same rows; and
an `aggregate_dataset` count), an empty reply that ends the tool phase, and the presentation plan: a `DataTable` of
`<result:0>` and a `Card` of `<result:1>`, which `fake-ollama` replaces with the turn's real result ids.

The Form prompts add a `Form` for the published `addExpense` action. "Show my expenses" waits 1.5 s before its first
reply, so the progress can be seen.

`fake-ollama` counts attempts per prompt for as long as it runs, so each turn in the suite has its own prompt. The
tests read titles, action names and component ids from this file (`tests/e2e/scripted-plan.ts`) rather than restating
them; a component's id is its place in the plan, `c1` first.

A run needs Docker and leaves nothing behind: the container is removed however it ends, no secret is written to a
file, and the next run starts from a new database with new secrets. Only the test CDN and the reports stay, under `dist/reports/`.

---

## What it checks

Every journey reaches the chat service only through the registry's `config.apiUrl`: `fixtures/registry.json` gives
the chat entry `config: { "apiUrl": "/api/chat" }`, which the host passes to `chat-app`'s `mount` (spec 012
contracts/federation-config.md); `release` copies the file as it is, so no deploy setting adds it. Expected text is
the page's `en-US` wording, and numbers are read off the page before a change.

The shared steps are in `tests/e2e/chat-page.ts`: a table's total is read off its pager's count ("1-20 of 61
records"), and the pager's Previous page and Next page buttons are looked for only when the table has more than one
page, since a table of one page shows its count alone (the chat layout rules, #325).

- `tests/e2e/app.spec.ts`: the chat micro-frontend opens from the host's home page, has no WCAG 2.2 AA violation
  (`checkA11y`), and unmounts when the user leaves it.
- `tests/e2e/answer.spec.ts`: a question shows its progress ("Thinking", Ask disabled), then a table and a card; the
  table's total, read off its pager, is above 0 and the card shows the same count; the prompt box is cleared; no
  accessibility violations.
- `tests/e2e/form.spec.ts`:
  - submit: filling the Form and pressing Submit shows "Submitted." with the values sent, and the table's total and
    the card's count are one higher in the same turn;
  - cancel: Cancel on an untouched Form shows "Cancelled." and the total is unchanged;
  - completed elsewhere: the test first cancels the same Form through the API, as another tab would
    (`POST /api/chat/actions`, with the turn id from `GET /api/chat/conversations/:id`); Submit then shows "This form
    was already completed.", and Submit and Cancel are disabled;
  - an accessibility check on the filled Form and on each end state.
- `tests/e2e/history.spec.ts`:
  - reopen: the submitted and the cancelled conversations, opened from the Conversations list, show the Form
    view-only ("Submitted." with its values; "Cancelled."), with no fields or buttons;
  - Refresh: a table turn, then a submitted Form turn in the same conversation; reopened, the first turn says "This
    data may have changed" and shows the old total; after Refresh the notice is gone and the table counts the new row;
  - row history: selecting the added row shows its edit history, starting with a "Created" entry; an accessibility
    check with the panel open.

The Refresh test is the only one with two answers in one conversation. Its accessibility check found that the
design system's Card, table pager and row details panel were landmarks named after their titles, repeated once per
answer (axe's `landmark-unique`); they are now an `article` and named groups (`libs/design-system/README.md`).

Each new expense is dated today and has a random description, so no test or run matches another's row.

`real/answers.spec.ts`, run only by `e2e-real`: a real model answers "Show my expenses as a table" with a table and no
error or "can't be shown" text; the stored answer's `totalRows` (`GET /api/chat/conversations/:id`) is above 0;
"How many expenses do I have?" shows that same figure; no accessibility violations.

The figures come from the database by design: the model reads only each result's shape, and the rows go straight to
the page (spec 012 FR-039, contracts/answer-plan.md). It passed live on 2026-11-19 against `qwen3.6:27b` on a local
GPU (16 s).

---

## Targets

| Target | What it does |
|---|---|
| `e2e-deploy` | builds `chat-app` and `host-app`, then fills the test CDN (`tools-test-e2e`'s `e2e-deploy`) |
| `e2e` | type-checks, fills the test CDN, builds `platform-chat-app`, `platform-data-mcp-app` and `platform-db-migrate-app`, then runs the Playwright tests inside `with-postgres` (`playwright.config.ts`) |
| `e2e-real` | the same stack with a real Ollama in place of `fake-ollama` (`playwright.real.config.ts`, tests in `real/`); never cached, run by hand only, not part of `affected` or CI |
| `typecheck-e2e`, `lint` | type check and lint of the tests and both configs |

`package.json` lists `chat-app`, `host-app`, `platform-chat-app`, `platform-data-mcp-app` and
`platform-db-migrate-app` as implicit dependencies (#127, spec 013 Phase 1; the last two spec 012 Phase 8): the tests
reach those apps only through the browser or as processes, so no import shows the link, and without it `nx affected`
would skip this suite when one of them changes.

E2e targets run one at a time (`nx.json`, `parallelism: false`), so the three suites share ports 4360 to 4362.

---

## How to run and test

Docker must be running: `with-postgres` stops with `Docker is not running or not reachable: start Docker Desktop and
run the tests again.` otherwise.

```bash
pnpm nx run chat-e2e:lint
pnpm nx run chat-e2e:typecheck-e2e
pnpm nx run chat-e2e:e2e
```

The real-model check, by hand: with a local Ollama up (`pnpm ollama:hydrate` loads and keeps the model warm), or on
the Claude API under `bws run`, which puts the key in the run's environment (ADR 0089):

```bash
AI_PROVIDER=ollama AI_MODEL=qwen3.6:27b OLLAMA_HOST=http://127.0.0.1:11434 pnpm nx run chat-e2e:e2e-real
bws run -- env AI_PROVIDER=claude-api AI_MODEL=claude-haiku-5-5 pnpm nx run chat-e2e:e2e-real
```

| Variable | Effect on `e2e-real` |
|---|---|
| `AI_PROVIDER` | required: the provider the chat service calls (`ollama`, `bedrock`, `claude-api`) |
| `AI_MODEL` | required: a model that provider lists |
| the provider's own settings | passed through from the run's environment, e.g. `OLLAMA_HOST` for `ollama`; a key reaches the service the same way, and the service reads it with `SECRET_SOURCE=env` |

A real model takes minutes for a few turns, so `e2e-real` allows 300 s per answer and 600 s per test.

Reports: `dist/reports/apps/web/ui/chat/e2e/e2e/`.

---

## Competencies

What this project does for items of the [competency register](../../../../../docs/competencies.md), which alone holds
each item's status and target. Diagrams: "How the stack is built" above, the host app's "How it works" in
[apps/web/ui/host/app/README.md](../../host/app/README.md) and the architecture overview in docs/competencies.md.

### Implemented

- **[E2e through the deployed host](../../../../../docs/competencies.md#e2e-through-the-deployed-host):** the chat
  app's journeys, run through the deployed host.
- **[Accessibility, WCAG 2.2 AA checked in tests (axe)](../../../../../docs/competencies.md#accessibility-wcag-22-aa-checked-in-tests-axe):**
  on the real stack, every journey step is checked, which found the repeated landmark names in a conversation of two
  answers (spec 012, #246).
- **[A2UI messages rendered in chat, streamed over SSE](../../../../../docs/competencies.md#a2ui-messages-rendered-in-chat-streamed-over-sse),**
  **[Generic metadata-driven Form](../../../../../docs/competencies.md#generic-metadata-driven-form)** and
  **[Conversation history: reopen, refresh stale data, delete, row history](../../../../../docs/competencies.md#conversation-history-reopen-refresh-stale-data-delete-row-history):**
  the chat journeys on the real stack, through the host, the registry's `config.apiUrl`, the chat service, the data
  service and the database: ask and see a table and a card, add an expense through a Form, cancel one, meet a Form
  completed elsewhere, reopen conversations, Refresh stale data, read a row's edit history (spec 012, #246). Diagram:
  "How the stack is built" above.
- **[Small AI eval set and prompt-injection red-team suite](../../../../../docs/competencies.md#small-ai-eval-set-and-prompt-injection-red-team-suite):**
  the opt-in real-model check, `e2e-real`: the same stack with a local Ollama, run by hand, never in CI (spec 012,
  #246). Diagram: "How the stack is built" above (`fake-ollama` replaced).
- **[Secrets never committed and never in a file](../../../../../docs/competencies.md#secrets-never-committed-and-never-in-a-file)**
  and
  **[Secrets read through one injected secret source](../../../../../docs/competencies.md#secrets-read-through-one-injected-secret-source):**
  the services run with no password in any setting (spec 012, #246), on passwords and a signing key that
  `with-postgres` generates into environment variables (#272), read through the `env` secret source, nothing written
  to a file. Diagram: "How the stack is built" above (the generated secrets).
- **[Every test kind runs in CI](../../../../../docs/competencies.md#every-test-kind-runs-in-ci):** as part of the
  required `verify` check (spec 013,
  [ADR 0065](../../../../../docs/adrs/records/cloud-and-delivery/0065-github-actions-ci-and-cd.md)).
- **Implicit dependencies:** picked by `nx affected` whenever an app it drives changes (implicit dependencies, #127;
  spec 013).

### Planned

Nothing open for this project.

---

## Terms

- **Test CDN (`serve-cdn`):** the local published-app folder built by `e2e-deploy` and served by `tools-deploy` with
  `--route` proxying `/api/chat` on the same origin.

Shared repository terms are defined in the [glossary](../../../../../docs/glossary.md),
[agent chat architecture](../../../../../docs/architecture/agent-chat.md#terms), and
[tools-test-e2e](../../../../../tools/test/e2e/README.md#terms).
