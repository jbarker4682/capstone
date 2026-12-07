# host-e2e

End-to-end tests of the host app (`host-app`), run through a test CDN with this project's own test micro-frontends
in `fixtures/`. It owns host behavior: routing, loading, failures, shared libraries, developer overrides and
release.

- **Real apps:** Each real app's own user journeys live in that app's e2e project.
- **Also here:** It also holds the host's Lighthouse CI audit and the post-deploy smoke test.
- **Build, deploy and serve:** Its build, deploy and serve steps are `tools-test-e2e` bins.

---

## How it fits together

[View in Mermaid Chart](https://mermaid.ai/d/9b804ef0-ebe4-44b6-9fac-23da1ad3ea7e)

```mermaid
flowchart TB
  subgraph e2e["e2e target: host behavior"]
    D1["e2e-deploy, e2e.deploy.json<br/>(tools-test-e2e)"] --> CDN1["test CDN: host-app, the design-system sample<br/>and its extra version, the fixtures/ micro-frontends,<br/>fixtures/registry.json"]
    T1["tests/*.spec.ts in Chromium<br/>(playwright.config.ts)"] --> CDN1
  end
  subgraph lhci["lhci target: Lighthouse CI"]
    D2["lhci.deploy.json:<br/>the real host-app and chat-app"] --> L["Lighthouse on /capstone<br/>and /capstone/chat"]
    L --> API1["chat API :4371<br/>(platform-chat-app main.js)"]
  end
  subgraph smoke["smoke targets: after a deploy"]
    CFG["playwright.smoke.config.ts"]
    CFG -- "CLOUDFRONT_URL set (smoke)" --> LIVE["the live site, nothing started:<br/>live.spec.ts, signed-out.spec.ts"]
    SD["smoke-deploy<br/>fills the test CDN from lhci.deploy.json"] --> LOCAL
    CFG -- "not set (smoke-local)" --> LOCAL["test CDN :4350, /api/chat forwarded<br/>to the chat API :4372:<br/>live.spec.ts, workspace.spec.ts"]
  end
```

---

## Targets

| Target | What it does |
|---|---|
| `e2e` | fills the test CDN (`e2e-deploy`, `e2e.deploy.json`: the host, the design-system sample and its extra version 0.0.3, the fixtures, `fixtures/registry.json`), then runs `tests/*.spec.ts` |
| `lhci` | Lighthouse CI on `/capstone` and `/capstone/chat` with the real apps (`lhci.deploy.json`) and the chat API on port 4371 |
| `smoke` | the smoke test in `smoke/live.spec.ts`; builds and deploys nothing, so `deploy.yml` can run it on the live site |
| `smoke-deploy` | builds `host-app`, `chat-app`, `design-system-sample-app` and `platform-chat-app`, then fills the test CDN from `lhci.deploy.json` |
| `smoke-local` | `smoke-deploy`, then the smoke test against the local test CDN |

---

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
3, and 43477875504).

A `rollback_registry` dispatch also runs it: pointing `registry.json` back to a release from before spec 014's
sign-in would fail the signed-out tests, since that release has no gate.

---

## How to run and test

```bash
pnpm nx run host-e2e:lint
pnpm nx run host-e2e:typecheck-e2e
pnpm nx run host-e2e:e2e
pnpm nx run host-e2e:lhci
pnpm nx run host-e2e:smoke-local
```

---

## Competencies

What this project does for items of the [competency register](../../../../../docs/competencies.md), which alone holds
each item's status and target. Diagrams: ["How it fits together"](#how-it-fits-together) above, the host app's "How
it works" in [apps/web/ui/host/app/README.md](../app/README.md) and the architecture overview in
docs/competencies.md.

### Implemented

- **[E2e through the deployed host](../../../../../docs/competencies.md#e2e-through-the-deployed-host):** the host's
  behavior, with test micro-frontends. Diagram: "How it fits together" (the e2e target) and the host app's "How it
  works".
- **[Lighthouse CI lab gate on the host and chat pages](../../../../../docs/competencies.md#lighthouse-ci-lab-gate-on-the-host-and-chat-pages):**
  the lab gate (accessibility 1.0, layout shift) on the host and chat pages. Diagram: "How it fits together" (the
  lhci target).
- **[Post-deploy smoke test against the live environment](../../../../../docs/competencies.md#post-deploy-smoke-test-against-the-live-environment):**
  - the smoke test of the host, the chat micro-frontend, the registry and the chat API, runnable against the local
    test CDN (`smoke-local`; spec 013). Diagram: "How it fits together" (the smoke targets).
  - the same test against the live site. Diagram: "How it fits together" (the smoke targets).
- **[Deploy the CDK stacks from GitHub Actions through OIDC](../../../../../docs/competencies.md#deploy-the-cdk-stacks-from-github-actions-through-oidc):**
  the smoke test run by `deploy.yml` after every deploy, with the snapshot restored when it fails (spec 013,
  [ADR 0065](../../../../../docs/adrs/records/cloud-and-delivery/0065-github-actions-ci-and-cd.md)). Diagram: "How it
  fits together" (the smoke targets).

### Planned

Nothing open for this project.

---

## Terms

- **Test micro-frontend (fixture):** a small micro-frontend under `fixtures/` built solely to exercise one host behavior
  in `host-e2e`.

Shared repository terms are defined in the [glossary](../../../../../docs/glossary.md) and
[tools-test-e2e](../../../../../tools/test/e2e/README.md#terms).
