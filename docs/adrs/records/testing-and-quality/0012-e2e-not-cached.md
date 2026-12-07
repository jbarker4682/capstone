# 0012. End-to-end results are not cached

- Status: Accepted
- Date: 2026-10-15
- Source: [spec 004 plan](../../../../specs/004-finish-tools-test-e2e/plan.md), Complexity Tracking

## Terms

- **E2e (end-to-end) test, Nx:** see the [glossary](../../../glossary.md).
- **`nx.json`, `targetDefaults`, `publish`, CDN (content delivery network), Functional test, Nx inputs, Spec (FR, SC,
  research R), Target (Nx):** see the [ADR index](../../README.md#terms).
- **`cache: false`:** the Nx target setting that makes the target run every time instead of reusing a stored result.
- **Stale pass:** a stored passing result reported after the thing it tested has changed.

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
