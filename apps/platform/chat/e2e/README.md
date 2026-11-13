# platform-chat-e2e

End-to-end tests of the chat API service (`platform-chat-app`): its build output started as a real process and
called over HTTP, the way CloudFront and the browser call it. The same calls against the live site are part of
`host-e2e`'s smoke test.

## What it checks

`tests/e2e/service.spec.ts` (settings in `service-settings.ts`):

1. `GET /health` answers and echoes `x-request-id`.
2. The service refuses to start with an invalid `PORT` and names the setting.
3. A request's `traceparent` is continued and echoed with the service's own span id (spec 013 FR-017).
4. `POST /traces` relays browser spans: 202 with the count, 400 for an invalid payload, 413 over 64 KiB (spec 013
   contracts/aws-infra-and-cli.md 4.3).

## Targets

| Target | What it does |
|---|---|
| `e2e` | type-checks, builds `platform-chat-app`, then runs the Playwright tests (`playwright.config.ts`) |
| `typecheck-e2e`, `lint` | type check and lint of the tests |

`package.json` lists `platform-chat-app` as an implicit dependency (#127, spec 013 Phase 1): the tests run its build
output as a process and never import it, so without the link `nx affected` would skip this suite when the service
changes.

## How to run and test

```bash
pnpm nx run platform-chat-e2e:lint
pnpm nx run platform-chat-e2e:typecheck-e2e
pnpm nx run platform-chat-e2e:e2e
```

Reports: `dist/reports/apps/platform/chat/e2e/e2e/`.

## Competencies

Rows in [docs/competencies.md](../../../../docs/competencies.md); diagrams: the chat service's "How it fits
together" in [apps/platform/chat/app/README.md](../app/README.md) and the overview in that file (this project has no
diagram of its own).

- Implemented:
  - Health endpoint: Built.
  - A server span per request, continued from and echoed as `traceparent`: Built (spec 013;
    [ADR 0063](../../../../docs/adr/0063-tracing-manual-spans-and-browser-relay.md)).
  - Browser spans relayed through the same-origin chat service, with payload limits: Built (spec 013).
  - Picked by `nx affected` whenever the service changes (implicit dependency, #127): Built (spec 013 Phase 1).
  - Every test kind runs in CI, as part of the required `verify` check: Built (spec 013; required since spec 013's
    merge, [ADR 0065](../../../../docs/adr/0065-github-actions-ci-and-cd.md)).
- Planned:
  - Chat API with SSE streaming: 12-1, spec 012.

## Terms

- **`x-request-id`:** the response header carrying the id the service gave this request, for finding its log lines.
- **Implicit dependency:** a project-graph link declared in `package.json` `nx.implicitDependencies`, for a link no
  import shows.
- **E2e (end-to-end) test:** a test that drives a built app the way a user or caller does, from outside.
- **Span, `traceparent`, affected, PR gate:** see [docs/glossary.md](../../../../docs/glossary.md).
