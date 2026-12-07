# 0025. Project layout: families, groups, layers, and app → page → features

- Status: Accepted
- Date: 2026-10-23
- Source: [spec 009](../../../../specs/009-workspace-generators/spec.md) FR-007 to FR-016, research R1, R2, R6, R8;
  constitution 2.0.0 Principle I

## Terms

- **Group, Scope tag (`scope:*`), E2E (end-to-end):** see the [glossary](../../../glossary.md) (E2E (end-to-end) is
  under E2e (end-to-end) test).
- **`tools-lint`, Constitution, Generator (Nx), Package, Page, Platform app, Spec (FR, SC, research R):** see the
  [ADR index](../../README.md#terms).
- **Family, Feature library, Layer (`type:*`), Tag, Workspace glob:** see the
  [Workspace and Boundaries terms](../../workspace-and-boundaries-000.md#terms).
- **Feature:** one part of a page's screen, kept as a folder in the page until a second page needs it.
- **Lifecycle wrapper (`mount`/`unmount`):** the two functions a web app exports to put its page on the screen and
  take it off again.
- **Backend-for-frontend:** a server-side service made for one user interface; `apps/web/bff` is reserved for one.

## Context

Spec 009 adds generators for every kind of project, so the layout they write becomes the layout of the
repository. Until then there was one convention, `apps/web/ui/<name>/{app,e2e}` ([0020](0020-app-layout.md)), and
libraries sat flat under `libs/`. The coming apps (the agent chat app, platform services) need a place for browser
code, Node code, and code both use, a way to keep one app's code private to it, and a rule for where a feature
lives as it grows from one screen to several apps.

## Decision

- **Families** say where code runs: `web` (browser), `platform` (Node), `runtime-agnostic` (both). Libraries live
  at `libs/<family>/<group>/<name>` (package `<family>-<group>-<name>`). The family for code that runs in both is
  `runtime-agnostic`, not `shared`, so no family and group share a name (owner, 2026-10-27).
- **Groups are scopes.** A library's group is its `scope:*` tag; the group `shared` means `scope:shared`, the only
  scope every other scope may import. One app's group is private to that app.
- **Layers** per family, as the `type:*` tag: `web` has `feature`, `ui`, `data-access`, `util`; `platform` has
  `domain`, `application`, `adapters`, `api`, `util`; `runtime-agnostic` has `contracts`, `util`. The table lives in
  `tools-lint` and the generators import it, so the two cannot disagree ([0026](0026-module-boundaries.md)).
- **Web app → page → features → shared libraries.** A web app at `apps/web/ui/<name>/app` (`<name>-app`) is a thin
  lifecycle wrapper (`mount`/`unmount`) around one page, `libs/web/pages/<name>` (`<name>-page`, `type:page`), one
  to one. The page owns the screen: its features are folders inside it. A feature becomes a library only when a
  second page needs it, and it then moves with every library it depends on to `libs/web/shared/<name>`. The web
  group `pages` is reserved for pages, and no group may be a family or layer name, so the `ui` layer and the pages
  folder never share a name (owner, 2026-10-27).
- **Platform apps** live at `apps/platform/<name>/{app,e2e}` (`platform-<name>-app`). The starter is one app whose
  layers are folders; they move into `libs/platform/<name>/…` libraries as the service grows. Logging goes
  through `libs/platform/shared/logging` (`platform-shared-logging`).
- **Packages** (publishable) live at `packages/<name>` (`@jrb-capstone/<name>`, [0027](0027-package-standards-and-license.md)).
- `apps/web/bff` is reserved for a future backend-for-frontend; nothing uses it yet.
- E2E projects stay next to their app (`<name>-e2e`, [0020](0020-app-layout.md)).

## Consequences

- A project's path says its runtime, owner, and layer; the tags repeat that for the boundary rules.
- Apps never import feature libraries directly: screen structure stays in the page, and an app stays replaceable.
- Moving a feature out of a page is a deliberate step taken when a second page needs it, not up front.
- The workspace globs are `apps/web/ui/*/*`, `apps/platform/*/*`, and `libs/*/*/*`, which also covers pages at
  `libs/web/pages/<name>`.
- Existing libraries (`libs/design-system`, `libs/federation/core`, `libs/ollama`) keep their paths until #13
  moves them into families.

## Alternatives considered

- Platform under web (`apps/web/platform/…`): mixes browser and Node code in one tree, and the runtime boundary
  then needs path exceptions.
- Flat `libs/<name>`: no place for scope or runtime in the path, so ownership lives only in tags nobody sees.
- Domain-first folders (`libs/<domain>/{web,platform}/…`): groups a domain's code together, but splits each
  family's conventions across every domain and makes the shared tier hard to find.
- Apps composing feature libraries directly: puts screen structure in the app and lets features chain across
  projects; the page keeps both in one place.
