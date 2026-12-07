# 0018. Static registry, immutable versioned publish, release by registry change

- Status: Accepted
- Date: 2026-10-18
- Source: [spec 007](../../../../specs/007-shell-registry/spec.md) D1, FR-002, FR-003, FR-015, FR-016;
  [plan](../../../../specs/007-shell-registry/plan.md)

## Terms

- **Registry, Micro-frontend, Host, Rollback:** see the [glossary](../../../glossary.md) (Host is under Host app;
  Rollback is under Pointer rollback).
- **`publish`, `tools-build`, `tools-deploy`, CDN (content delivery network), Spec (FR, SC, research R):** see the
  [ADR index](../../README.md#terms).
- **Immutable versioned publish:** storing each build under a folder named for its version and never changing that
  folder afterwards.
- **`release`:** the `tools-deploy` command that validates a registry document and makes it live.
- **Loading interface:** the one interface the host fetches the registry through, so that a registry service can later
  replace the static document.
- **Developer override:** a setting that points one app at another location than the registry names, marked visibly on
  the page.

## Context

Independent release and rollback is the reason for micro-frontends: releasing one app must not
rebuild the host or any other app.

## Decision

- The registry is a static JSON document deployed separately from the host and fetched when the host
  starts, through one loading interface that a registry service can replace later. It lists each
  app's id, name, owned path below `/capstone`, versioned location, and shared-library needs. It is
  validated, and errors name the entry.
- `publish` copies a build to `<cdn>/<app-id>/<version>/` (version from the app's package version) and
  never overwrites an existing version.
- `release` validates a registry document and makes it live. Making a version live, or rolling back,
  is a registry change only.
- A developer override points one app at another location, visibly marked on the page.
- Build and deploy are separate tools: `tools-build` and `tools-deploy` (`publish`, `release`,
  `serve-cdn`); tests use a local CDN.

## Consequences

- Release or rollback is one registry change and zero rebuilds.
- Registry files are still written by hand; discovery from app manifests is backlog #9.

## Alternatives considered

- Publishing inside `tools-build`: mixes build and deploy (plan, Complexity Tracking).
- Not recorded at the time: versions baked into the host build (every release rebuilds the host) and
  mutable "latest" folders (no rollback, stale caches).
