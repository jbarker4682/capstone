# 0017. Module Federation for shared libraries; build plugins only for build or deploy needs

- Status: Accepted
- Date: 2026-10-18
- Source: [spec 007](../../specs/007-shell-registry/spec.md) D2, FR-013, FR-014;
  [plan](../../specs/007-shell-registry/plan.md) Complexity Tracking; constitution 1.6.0

## Context

Without sharing, every micro-frontend downloads its own React and router. Sharing needs version
negotiation and a fallback when versions do not match.

## Decision

- Web apps are built as Module Federation remotes with `@module-federation/vite` inside `tools-build`.
  An app's `peerDependencies` are shared as singletons the host provides; the host loads remotes with
  `@module-federation/runtime`.
- All apps use the catalog version of shared libraries, so the per-app fallback is not exercised.
- Build-tool plugins are allowed when they serve a build or deploy requirement (such as Module
  Federation). Legacy transform plugins (such as Babel) are not.

## Consequences

- React, React DOM, and TanStack Router are downloaded once per page.
- A post-build check confirms the output is JavaScript plus `mf-manifest.json` only.

## Alternatives considered

- Import maps: no fallback for incompatible versions and a separate vendor ESM pipeline.
- No sharing: simplest, but each app re-downloads its frameworks.
