# 0020. App layout: apps/web/ui/<name>/{app,e2e}

- Status: Accepted; extended by [0025](0025-project-layout.md) (pages, platform apps)
- Date: 2026-10-20
- Source: [spec 007](../../../../specs/007-shell-registry/spec.md) phase 4 (2da5d3e); `AGENTS.md` §1

## Terms

- **E2e (end-to-end) test, Micro-frontend, Host:** see the [glossary](../../../glossary.md) (Host is under Host app).
- **`AGENTS.md`, `host-e2e`, CDN (content delivery network), Nx project, Platform app, Playwright, Playwright Test,
  Spec (FR, SC, research R):** see the [ADR index](../../README.md#terms).
- **`type:e2e` tag, Workspace glob:** see the
  [Workspace and Boundaries terms](../../workspace-and-boundaries-000.md#terms).
- **Test micro-frontend:** a small micro-frontend that exists only for tests, kept in an e2e project's `fixtures/`
  folder.

## Context

Apps need end-to-end tests and test micro-frontends that are not part of the app's own source, and
the host's behavior must be tested separately from each real app's journeys.

## Decision

- A web app lives in `apps/web/ui/<name>/app` (Nx project `<name>-app`); its end-to-end tests, when it
  has them, in `apps/web/ui/<name>/e2e` (project `<name>-e2e`, tag `type:e2e`).
- Test micro-frontends live in the e2e project's `fixtures/`, never inside an app.
- `host-e2e` owns host behavior (routing, loading, failures, sharing, release) with its own test
  micro-frontends; each real app's `<name>-e2e` owns that app's journeys, run through the deployed host.
- E2E follows build, deploy, test: Nx builds, a deploy step publishes to a test CDN, Playwright tests.

## Consequences

- The workspace glob is `apps/web/ui/*/*`.
- The build, deploy, test steps move into a test tool once a second e2e project needs them.

## Alternatives considered

Not recorded at the time; the usual options and why they do not fit:

- E2E tests inside the app project: test fixtures and app source mix, and the app's cache hashes test
  files.
