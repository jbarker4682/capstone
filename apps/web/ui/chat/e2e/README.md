# chat-e2e

End-to-end tests of the chat app's own user journeys (`chat-app`), run through the deployed host (`host-app`) on a
test CDN, as a user would reach them. Host behavior itself (routing, loading, failures, release) is tested in
`host-e2e`. Its build, deploy and serve steps are `tools-test-e2e` bins.

## What it checks

`tests/e2e/app.spec.ts`: the chat micro-frontend opens from the host's home page, has no WCAG 2.2 AA violation
(`checkA11y`), and unmounts when the user leaves it.

## Targets

| Target | What it does |
|---|---|
| `e2e-deploy` | builds `chat-app` and `host-app`, then fills the test CDN (`tools-test-e2e`'s `e2e-deploy`) |
| `e2e` | type-checks, fills the test CDN, then runs the Playwright tests (`playwright.config.ts`) |
| `typecheck-e2e`, `lint` | type check and lint of the tests |

`package.json` lists `chat-app`, `host-app` and `platform-chat-app` as implicit dependencies (#127, spec 013
Phase 1): the tests reach those apps only through the browser, so no import shows the link, and without it
`nx affected` would skip this suite when one of them changes.

## How to run and test

```bash
pnpm nx run chat-e2e:lint
pnpm nx run chat-e2e:typecheck-e2e
pnpm nx run chat-e2e:e2e
```

Reports: `dist/reports/apps/web/ui/chat/e2e/e2e/`.

## Competencies

Rows in [docs/competencies.md](../../../../../docs/competencies.md); diagrams: the host app's "How it works" in
[apps/web/ui/host/app/README.md](../../host/app/README.md) and the overview in that file (this project has no
diagram of its own).

- Implemented:
  - E2e through the deployed host: Built.
  - Accessibility, WCAG 2.2 AA checked in tests (axe): Built.
  - Picked by `nx affected` whenever an app it drives changes (implicit dependencies, #127): Built (spec 013
    Phase 1).
- Planned:
  - Every test kind runs in CI, as part of the required `verify` check: 12-1, spec 013 (the ruleset is set right
    before spec 013's merge, [ADR 0065](../../../../../docs/adr/0065-github-actions-ci-and-cd.md)).
  - The chat journeys (send a message, streamed answer, tool results): 12-1, spec 012.

## Terms

- **Test CDN:** the folder `e2e-deploy` fills with published apps and a registry, served locally as the real CDN
  would serve them.
- **Implicit dependency:** a project-graph link declared in `package.json` `nx.implicitDependencies`, for a link no
  import shows.
- **Unmount:** the micro-frontend removing itself from the page when the user navigates away (ADR 0015).
- **WCAG 2.2 AA:** the web accessibility standard level the tests check with axe.
- **E2e (end-to-end) test:** a test that drives a built app the way a user or caller does, from outside.
- **Micro-frontend, host app, affected:** see [docs/glossary.md](../../../../../docs/glossary.md).
