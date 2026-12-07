# 0017. Module Federation for shared libraries; build plugins only for build or deploy needs

- Status: Accepted
- Date: 2026-10-18
- Source: [spec 007](../../../../specs/007-shell-registry/spec.md) D2, FR-013, FR-014;
  [plan](../../../../specs/007-shell-registry/plan.md) Complexity Tracking; constitution 1.6.0

## Terms

- **Module Federation, Micro-frontend, Host, `peerDependencies`, Catalog version:** see the
  [glossary](../../../glossary.md) (Host is under Host app; `peerDependencies` is under Peer dependency; Catalog
  version is under Catalog (pnpm)).
- **`tools-build`, Babel, Constitution, ESM, Spec (FR, SC, research R), Vite:** see the
  [ADR index](../../README.md#terms).
- **Remote, TanStack Router:** see the [Frontend and Federation terms](../../frontend-and-federation-000.md#terms).
- **Singleton:** a shared library of which only one copy is loaded on a page.
- **Per-app fallback:** an app's own copy of a shared library, loaded when the version the host provides does not
  match.
- **`@module-federation/vite`, `@module-federation/runtime`:** the two Module Federation packages used: the Vite build
  plugin that builds an app as a remote, and the browser runtime the host loads remotes with.
- **`mf-manifest.json`:** the file a Module Federation build writes next to the JavaScript, describing the remote to
  the host.
- **Import map:** a browser feature that maps module names in `import` statements to URLs.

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
