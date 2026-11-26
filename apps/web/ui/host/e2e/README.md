# host-e2e

End-to-end tests of the host app (`host-app`), run through a test CDN with this project's own test micro-frontends
in `fixtures/`. It owns host behavior: routing, loading, failures, shared libraries, developer overrides and
release. Each real app's own user journeys live in that app's e2e project. It also holds the host's Lighthouse CI
audit and the post-deploy smoke test. Its build, deploy and serve steps are `tools-test-e2e` bins.

## Targets

| Target | What it does |
|---|---|
| `e2e` | fills the test CDN (`e2e-deploy`, `e2e.deploy.json`: the host, the design-system sample and its extra version 0.0.2, the fixtures, `fixtures/registry.json`), then runs `tests/*.spec.ts` |
| `lhci` | Lighthouse CI on `/capstone` and `/capstone/chat` with the real apps (`lhci.deploy.json`) and the chat API on port 4371 |
| `smoke` | the smoke test in `smoke/live.spec.ts`; builds and deploys nothing, so `deploy.yml` can run it on the live site |
| `smoke-deploy` | builds `host-app`, `chat-app`, `design-system-sample-app` and `platform-chat-app`, then fills the test CDN from `lhci.deploy.json` |
| `smoke-local` | `smoke-deploy`, then the smoke test against the local test CDN |

## Smoke test

The smoke test checks that a deploy works end to end (spec 013 US3, T028). Its files:

- `smoke/live.spec.ts`, on every site:
  1. `/registry.json` answers with at least one entry, and every entry's `mf-manifest.json` answers 200.
  2. `GET /api/chat/health` answers `{"status":"ok"}` with an `x-request-id` header and a `traceparent` that carries
     the caller's trace id.
  3. `POST /api/chat/traces` with one browser span and its `x-amz-content-sha256` body hash answers 202
     `{"status":"accepted","relayed":1}`.
- `smoke/signed-out.spec.ts`, on the live site, whose `registry.json` carries `auth` (spec 014):
  1. `/capstone` and `/capstone/chat`, opened with no session, leave the host for the sign-in page.
  2. `GET /api/chat/me` with no session answers `401`.
- `smoke/workspace.spec.ts`, on the local test CDN, whose registry has no `auth`:
  1. `/capstone` renders the host's home page with no page error, no console error and no WCAG 2.2 AA violation.

  The chat-page check left the local run in spec 014 (#323): its chat API has no database, and since spec 014 the
  local sign-in option looks the acting person up in the database before every protected route, so the page's first
  call answers `503`. `chat-e2e`'s `tests/e2e/app.spec.ts` checks the same page on a real database.

`playwright.smoke.config.ts` picks the files with `testMatch`: `live.spec.ts` with `signed-out.spec.ts` on the live
site, `live.spec.ts` with `workspace.spec.ts` locally. Signing a persona in during the smoke test would need a
persona password in a GitHub secret, which ADR 0089 rules out, so the live run checks the gate from outside.

Each run makes one random trace id, sends it in both chat API calls, and prints it as a `traceId` test annotation, so
the same id can be looked up in CloudWatch Logs and Transaction Search afterwards.

`playwright.smoke.config.ts` picks the site:

- **Live:** with `CLOUDFRONT_URL` set, it tests that address and starts nothing. `deploy.yml` sets it from the stack
  outputs after each release.

  ```bash
  CLOUDFRONT_URL=https://<domain> pnpm nx run host-e2e:smoke
  ```

- **Local:** without it, it serves the test CDN on port 4350 with `/api/chat` forwarded to the chat API, started
  from its build on port 4372 (its own port, so it never meets a chat API `lhci` left running). The API's settings
  point nowhere, as `lhci` passes them: database, data service and model addresses nothing listens on. Health and
  the trace relay need none of them. Both also pass
  `AUTH_MODE=local`, the local sign-in option (`OWNER_ID` left at its default, `local.developer`), since the service
  refuses to start without an `AUTH_MODE`; health and the trace relay are public routes, so no caller is looked up.

  ```bash
  pnpm nx run host-e2e:smoke-local
  ```

  `smoke-deploy` fills the same test CDN folder `e2e` uses; `e2e` fills it again before its own run.

Reports go to `dist/reports/apps/web/ui/host/e2e/smoke/`, apart from the e2e run's. With `CI` set, as in
`deploy.yml`, JUnit and HTML reports go there too, and a failed test keeps its Playwright trace.

On the live site a failed smoke test on a normal deploy makes `deploy.yml` restore the pre-release snapshot. In T030
(2026-11-13) it ran against the live site by hand after each of two releases and after the pointer rollback, 5 of 5
each time; since spec 013's merge `deploy.yml` runs it after every deploy (first passes: runs 43466627004, attempt
3, and 43477875504). A `rollback_registry` dispatch also runs it: pointing `registry.json` back to a release from
before spec 014's sign-in would fail the signed-out tests, since that release has no gate.

## How to run and test

```bash
pnpm nx run host-e2e:lint
pnpm nx run host-e2e:typecheck-e2e
pnpm nx run host-e2e:e2e
pnpm nx run host-e2e:lhci
pnpm nx run host-e2e:smoke-local
```

## Competencies

Rows in [docs/competencies.md](../../../../../docs/competencies.md); diagrams: the host app's "How it works" in
[apps/web/ui/host/app/README.md](../app/README.md) and the overview in that file (this project has no diagram of
its own yet, #14).

- Implemented:
  - E2e through the deployed host, with test micro-frontends: Built. Diagram: the host app's "How it works". Row:
    "E2e through the deployed host" in [10. Testing](../../../../../docs/competencies.md#10-testing).
  - Lighthouse CI lab gate (accessibility 1.0, layout shift) on the host and chat pages: Built. Diagram: the
    overview. Row: the same name in [9. Performance and cost](../../../../../docs/competencies.md#9-performance-and-cost).
  - Smoke test of the host, the chat micro-frontend, the registry and the chat API, runnable against the local test
    CDN (`smoke-local`): Built (spec 013 Phase 5). Diagram: the overview. Row: "Post-deploy smoke test against the
    live environment" in [6. Reliability (SRE)](../../../../../docs/competencies.md#6-reliability-sre).
  - Post-deploy smoke test against the live environment: Built; 5 of 5 on the live site in T030 (2026-11-13).
    Diagram: the overview. Row: the same name in
    [6. Reliability (SRE)](../../../../../docs/competencies.md#6-reliability-sre).
  - The smoke test run by `deploy.yml` after every deploy, with the snapshot restored when it fails: Built (spec 013);
    first passes in deploy runs 43466627004 (attempt 3) and 43477875504; the restore has not had to run yet
    ([ADR 0065](../../../../../docs/adr/0065-github-actions-ci-and-cd.md)). Diagram: the overview. Row: "Deploy the
    CDK stacks from GitHub Actions through OIDC" in [5. Cloud, CI and CD](../../../../../docs/competencies.md#5-cloud-ci-and-cd).
- Planned: nothing open for this project.

## Terms

- **Test CDN:** the folder `e2e-deploy` fills with published apps and a registry, served locally by `serve-cdn` as
  the real CDN would serve them.
- **Test micro-frontend (fixture):** a small app in `fixtures/` built only to drive one host behavior in a test.
- **Annotation (Playwright):** a label and text a test adds to its report.
- **`x-request-id`:** the response header carrying the id the chat API gave this request, for finding its log lines.
- **`x-amz-content-sha256`:** the SHA-256 hash of a request body; CloudFront's origin access control needs it to
  sign a POST to the chat Lambda's URL.
- **WCAG 2.2 AA:** the web accessibility standard level the tests check with axe.
- **`AUTH_MODE`, the `local` option:** the chat API's setting that picks how it learns who is calling; `local` has no
  sign-in and acts as the login `OWNER_ID` names (see the chat service's
  [Sign-in and session](../../../../platform/chat/app/README.md#sign-in-and-session)).
- **Public route:** a chat API route that needs no signed-in caller (`GET /health`, `POST /traces` and the session
  routes); see "Deny by default, public allow-list" in the glossary.
- **Smoke test, pre-release snapshot, stack outputs, deploy workflow, micro-frontend, registry, host app, Lighthouse
  CI (LHCI), trace ID, `traceparent`, Transaction Search, CloudFront, OAC, CDK, OIDC:** see
  [docs/glossary.md](../../../../../docs/glossary.md).
