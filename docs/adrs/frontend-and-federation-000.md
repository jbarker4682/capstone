# Frontend and Federation Decisions

Decisions about the web front end: the contract between the host and its micro-frontends, how apps share libraries and
are published and released, and how the host routes to and isolates them. It also holds the design system, its
run-time options and its presentational table.

---

## Current Decisions

| Thread | Current Effective Rule | Original | Amendments / Supersessions |
|---|---|---|---|
| Micro-frontend contract | A micro-frontend exposes `mount(container, props)` and `unmount(container)`; the mount props are the base path, the current path, `navigate(to)` and `onError(error)`, and `unmount` leaves no elements or styles behind. The contract types live once in the runtime library `federation-core` and are used by the host and every app. | [0015](records/frontend-and-federation/0015-micro-frontend-contract.md) | None |
| Design system foundation | `libs/design-system` builds on React Aria Components for behavior and adds only the visual layer; every visual value comes from design tokens in the W3C Design Tokens format, generated with Terrazzo by `tools-design-tokens`, and generated files are never edited or committed. Each design-system instance scopes its CSS to its own container, and the library declares `react` and `react-dom` as peer dependencies. | [0016](records/frontend-and-federation/0016-design-system.md) | None |
| Module Federation sharing | Web apps are built as Module Federation remotes with `@module-federation/vite` inside `tools-build`; an app's `peerDependencies` are shared as singletons the host provides, and all apps use the catalog version of shared libraries. Build-tool plugins are allowed only when they serve a build or deploy requirement; legacy transform plugins such as Babel are not. | [0017](records/frontend-and-federation/0017-module-federation.md) | None |
| Registry and releases | The registry is a static JSON document deployed separately from the host and fetched when the host starts; `publish` copies a build to `<cdn>/<app-id>/<version>/` and never overwrites an existing version. Making a version live, or rolling back, is a registry change only, made by `release`, and build and deploy are separate tools (`tools-build`, `tools-deploy`). | [0018](records/frontend-and-federation/0018-registry-and-immutable-releases.md) | None |
| Host routing and isolation | The host (`host-app`) uses React and TanStack Router with one catch-all route per entry and renders one micro-frontend at a time in a dedicated container; isolation is the container plus each app scoping its own styles, with no shadow roots. Load failures, contract violations, errors thrown by `mount` or `unmount`, `onError` reports and loads over 10 seconds show an accessible error view with "Try again", and the host is not a remote itself. | [0019](records/frontend-and-federation/0019-host-react-tanstack-router.md) | None |
| Generic results and table | `query_dataset` and `aggregate_dataset` return one result envelope; each catalog entry declares the result kinds it accepts or, for a `Form`, a published action, and the model's presentation plan is validated against those rules. The `design-system` `DataTable` is presentational: it shows what it is given and reports sort, filter and page changes, and a data container owns the state. | [0042](records/frontend-and-federation/0042-generic-results-and-presentational-table.md) | Amended by [0108](records/agent-chat-and-ai/0108-a2ui-layer-naming-symmetry-and-datatable.md) (`Table` becomes `DataTable`) |
| Design-system options | Each design-system option is a folder `libs/design-system/tokens/<key>/` that `tools-design-tokens` builds and contrast-checks for each theme; `libs/design-system/src/systems.ts` registers it with one import line, and no other code names an option. The host sets `data-ds-system` on `<html>`, and each `DesignSystemRoot` follows it or uses the default when it is absent or names no registered option. | [0092](records/frontend-and-federation/0092-design-system-options-chosen-at-run-time.md) | None |

---

## Records in This Topic

| ADR | Decision | Status | Date |
|---|---|---|---|
| [0015](records/frontend-and-federation/0015-micro-frontend-contract.md) | Micro-frontend contract: mount and unmount | Accepted | 2026-10-18 |
| [0016](records/frontend-and-federation/0016-design-system.md) | Design system on React Aria Components and design tokens | Accepted | 2026-10-17 |
| [0017](records/frontend-and-federation/0017-module-federation.md) | Module Federation for shared libraries; build plugins only for build or deploy needs | Accepted | 2026-10-18 |
| [0018](records/frontend-and-federation/0018-registry-and-immutable-releases.md) | Static registry, immutable versioned publish, release by registry change | Accepted | 2026-10-18 |
| [0019](records/frontend-and-federation/0019-host-react-tanstack-router.md) | Host on React and TanStack Router, isolated by container | Accepted | 2026-10-18 |
| [0042](records/frontend-and-federation/0042-generic-results-and-presentational-table.md) | Generic tool results, catalog accepts rules, and a presentational table | Accepted; amended by 0108 | 2026-10-30 |
| [0092](records/frontend-and-federation/0092-design-system-options-chosen-at-run-time.md) | Design-system options chosen at run time | Accepted | 2026-11-25 |

---

## Terms

- **Micro-frontend contract:** the `mount(container, props)` / `unmount(container)` interface shared via
  `federation-core` between the host app and every micro-frontend.

ADR-system terms are in the [ADR index](README.md#terms); shared repository terms are in the
[glossary](../glossary.md). Historical records' `## Terms` sections predate the current terminology rule
(`AGENTS.md` §5) and may point here or to `docs/glossary.md` for baseline terms that are no longer listed.
