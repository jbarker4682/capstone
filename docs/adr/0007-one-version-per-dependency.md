# 0007. One version per dependency: pnpm catalog and overrides

- Status: Accepted
- Date: 2026-10-14
- Source: [spec 003](../../specs/003-finish-tools-test-functional/spec.md) FR-009, FR-010;
  constitution Principle II exception (1.2.0)

## Context

Two copies of React break hooks; two copies of axe-core give different accessibility verdicts at
different test levels; transitive dependencies pulled in their own versions.

## Decision

- Shared versions are declared once in the `catalog:` of `pnpm-workspace.yaml`; projects reference
  them as `catalog:`.
- `overrides` force a single instance where transitive copies would split: the React family,
  axe-core, and pins that resolve security alerts or a duplicated vite.
- Only `vitest` and `@vitest/*` are hoisted (`publicHoistPattern`), because browser-mode bundles
  resolve the runner from the consumer root. Nothing else is hoisted.
- pnpm's minimum release age holds back brand-new versions; exceptions are listed explicitly.

## Consequences

- Upgrading a shared package is one catalog line.
- Every override carries a comment saying why (see the deferred workaround register, #15).

## Alternatives considered

- Not hoisting the runner: every non-hoisting variant failed in the spec 003 spike.
- Per-project versions (not recorded at the time): drift and duplicate instances.
