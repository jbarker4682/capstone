# 0012. End-to-end results are not cached

- Status: Accepted
- Date: 2026-10-15
- Source: [spec 004 plan](../../specs/004-finish-tools-test-e2e/plan.md), Complexity Tracking

## Context

E2E results depend on a running server, a browser, and deployed files, which Nx inputs do not fully
describe.

## Decision

The `e2e` target has `cache: false` in `nx.json`. (`publish` is also uncached, because it has side
effects; lint, typecheck, unit, functional, and build results are cached.)

## Consequences

- E2E always runs when asked; it is slower but never reports a stale pass.

## Alternatives considered

- Caching e2e on source inputs: a cached pass against a server or CDN that changed outside Nx inputs
  is misleading.
