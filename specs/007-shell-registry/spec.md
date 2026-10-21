# Feature Specification: Host and registry

**Feature Branch**: `007-shell-registry`

**Created**: 2026-10-18

**Status**: Draft

**Input**: User description: "real shell and registry: a host page at /capstone that resolves the micro-frontend for the current path from a registry, loads its bundle by plain URL, mounts and unmounts it into an isolated container, handles load failures and browser navigation, with the micro-frontend runtime contract types in a runtime library; first micro-frontend is the existing design-system sample"

**Clarifications (resolved in conversation, 2026-10-18)**:
- **Names (2026-10-19)**: the shell is called the *host* (project `host`, matching Module Federation's
  host/remote terms); the contract library is `libs/federation/core` (`federation-core`); `tools-deploy`
  separates `publish` (immutable artifacts) from `release` (registry change that makes a version live).
- **Terms.**
  - *Host*: the host page at `/capstone` that decides which micro-frontend to show.
  - *Registry*: the catalog of micro-frontends the host knows: id, name, owned path, versioned bundle
    location, shared-library needs; plus the shared libraries the host provides.
  - *Registry source*: where the host gets the registry at run time.
  - *Owns its path prefix*: an entry for `/capstone/chat` owns every URL starting with
    `/capstone/chat/`; the host never interprets the rest, the micro-frontend's own router does.
  - *Deep link*: arriving directly at an inner URL (e.g. `/capstone/chat/threads/42`).
- **D1 Registry source**: a static JSON document deployed separately from the host (e.g. next to
  the bundles on the CDN), fetched when the host starts, read through one loading interface so a
  registry service can replace it later.
- **D2 Shared libraries**: Module Federation. Libraries used by the host and micro-frontends (e.g.
  React, router, state) are shared: a micro-frontend uses the copy the host provides when its
  version is compatible, otherwise it lazily loads its own copy. Feasibility is proven by a spike in
  the plan; import maps are the fallback if Module Federation does not fit the build tool cleanly.
- **D3 Contract**: framework-neutral `mount(container, props)` / `unmount(container)`; mount props
  include the base path, the current path, `navigate(to)` (for links that leave the micro-frontend),
  and `onError(error)` (to report fatal errors to the host).
- **D4 Host technology**: React with a router library (TanStack Router) for the host's own views;
  versions confirmed in the plan. The host shares these through D2.
- **Q2 Isolation**: a dedicated container element; each micro-frontend scopes its own styles (as the
  design system already does). No shadow root.
- **Versioning**: bundles are published to immutable, versioned locations
  (`<cdn>/<app-id>/<version>/`); the registry is the only place that knows which version is live.
  User-facing URLs carry no version. A developer override can point one micro-frontend at another
  bundle location for testing.
- **Build vs publish**: a web build emits JavaScript plus the build metadata needed to load it (e.g.
  the federation manifest), never HTML, CSS, or images. Files a CDN or environment needs (headers,
  redirects, versioned locations, registry entries) are added at publish time, never by the build.
- **Build plugins**: build-tool plugins are allowed when they serve a build or deploy requirement
  (e.g. Module Federation); legacy transform plugins (e.g. Babel) are not.
- **Constitution**: the build-output and plugin rules above are written into the constitution as
  part of this feature.
- **Testing CDN**: automated tests use a local static "CDN" (versioned folders, cross-origin and
  cache headers, the registry document); publishing to an external CDN is out of scope (opt-in demo
  later).

## User Scenarios & Testing *(mandatory)*

Users are people opening the capstone site in a browser (including keyboard and screen-reader users),
and workspace developers who build, publish, and register micro-frontends.

### User Story 1 - Open a micro-frontend by URL (Priority: P1)

A user opens `/capstone/<app>` or a deep link below it. The host reads the registry, finds the
micro-frontend that owns the path, shows an accessible loading state while it downloads, and mounts it
in the main area. The micro-frontend receives its base path and the current path so it can show the
right inner view.

**Why this priority**: One URL space for many independently built apps is the host's purpose.

**Independent Test**: Publish the design-system sample to the local CDN, register it, open its path and
a deep link below it.

**Acceptance Scenarios**:

1. **Given** a registry entry owning `/capstone/<app>`, **When** a user opens that URL, **Then** a
   loading state is shown and announced, then the micro-frontend renders in the main area.
2. **Given** the same entry, **When** a deep link under it is opened directly, **Then** the same
   micro-frontend renders and receives its base path and the full current path.
3. **Given** `/capstone`, **When** opened, **Then** the host shows a home view listing registered
   micro-frontends as links.
4. **Given** a path no entry owns, **When** opened, **Then** an accessible "not found" view with a link
   home is shown and no micro-frontend is loaded.
5. **Given** any host view, **When** checked, **Then** there are zero automated accessibility
   violations, the page title names the view, and focus moves to the main area after a view change.

---

### User Story 2 - Move between micro-frontends with links and history (Priority: P2)

A user follows links between micro-frontends (from the host's navigation or via a micro-frontend's
`navigate`) and uses back and forward. The previous micro-frontend is unmounted with nothing left
behind, the next one is mounted, and the URL always matches what is shown. Navigation inside one
micro-frontend never remounts it.

**Why this priority**: Without correct history and clean swaps the host is not a usable site.

**Independent Test**: Register two entries; go A → B → back → forward → A's inner route; check content,
URL, styles, and mount/unmount counts at each step.

**Acceptance Scenarios**:

1. **Given** A is shown, **When** the user follows a link to B, **Then** A is unmounted (container empty,
   0 of its styles left) and B is mounted, without a full page reload.
2. **Given** A → B, **When** the user presses back, **Then** A is shown with A's URL; **When** forward,
   **Then** B again.
3. **Given** A is shown, **When** navigation stays within A's path (A's own links, or back/forward
   between A's inner routes), **Then** A is not remounted.
4. **Given** A calls `navigate` to B's path, **When** it happens, **Then** the host performs the switch
   and history records it.
5. **Given** a micro-frontend was loaded once, **When** the user returns, **Then** its code is not
   downloaded again and it starts from a clean mount.
6. **Given** a link to another micro-frontend, **When** the user hovers or focuses it, **Then** the
   host may start downloading it early (preload) without mounting it.

---

### User Story 3 - Failures are contained, loading is visible (Priority: P3)

When a micro-frontend cannot be loaded, has the wrong shape, throws while mounting or unmounting, or
reports a fatal error through `onError`, the user sees an accessible error view in the main area naming
the micro-frontend, with "Try again"; the host's navigation and other micro-frontends keep working.
Slow loads show a loading state, then an error after a timeout.

**Why this priority**: Independently deployed apps fail independently; one must never break the site.

**Independent Test**: Register entries pointing at a missing bundle, a bundle without the contract, a
bundle whose `mount` throws, and one that calls `onError`; open each, retry, then navigate to a healthy
one.

**Acceptance Scenarios**:

1. **Given** an unreachable bundle, **When** its path is opened, **Then** within 10 seconds the host
   shows an error naming the micro-frontend with "Try again", announced to assistive technology.
2. **Given** a module without `mount` or `unmount`, **When** loaded, **Then** the error names the
   contract problem and nothing is mounted.
3. **Given** `mount` or `unmount` throws, or the micro-frontend calls `onError`, **When** it happens,
   **Then** the error view replaces it, the container is cleaned, and navigation still works.
4. **Given** a failed load, **When** "Try again" is chosen after the bundle becomes available,
   **Then** it loads and mounts.
5. **Given** a failing entry, **When** the user navigates to a healthy one, **Then** it loads normally.
6. **Given** the registry itself cannot be loaded or is invalid, **When** the host starts, **Then** it
   shows an accessible site-level error instead of a blank page.

---

### User Story 4 - Shared libraries are loaded once, with a fallback (Priority: P4)

The host provides shared libraries (at least React). A micro-frontend built to share them uses the
host's copies when versions are compatible, so they are downloaded once per page; when a version is
incompatible or the host does not provide a library, the micro-frontend lazily loads its own copy and
still works.

**Why this priority**: Without sharing, every micro-frontend re-downloads the same frameworks.

**Independent Test**: Load two micro-frontends sharing React with the host and count downloads; load a
micro-frontend whose React range the host does not satisfy and confirm it uses its own copy.

**Acceptance Scenarios**:

1. **Given** the host and two micro-frontends sharing a compatible React, **When** both are visited,
   **Then** React is downloaded once for the page.
2. *(Out of scope: all apps use the catalog version of shared libraries.)* **Given** a micro-frontend needing a version the host does not provide, **When** it loads, **Then**
   it loads its own copy only then (not before it is needed) and works.
3. **Given** a library a micro-frontend bundles normally (not shared), **When** it loads, **Then**
   nothing changes for it.
4. **Given** the design-system sample, **When** built as a shared micro-frontend, **Then** all its
   existing behavior (themes, lazy chunk, popovers, cleanup) still holds.

---

### User Story 5 - Publish, register, override (Priority: P5)

A developer builds a micro-frontend, publishes it to a versioned location, and updates its registry
entry to make that version live, without rebuilding the host or any other micro-frontend. Rolling back
is pointing the entry at the previous version. A developer can override one micro-frontend's location
for testing on the running site. Contract types shared by the host and micro-frontends make contract
mismatches type errors.

**Why this priority**: Independent release and rollback is the reason for micro-frontends.

**Independent Test**: Publish two versions of the sample to the local CDN, switch the registry entry
between them, and confirm the site shows each without other changes; apply an override.

**Acceptance Scenarios**:

1. **Given** a build, **When** it is published, **Then** it lands in `<cdn>/<app-id>/<version>/`
   (version from the micro-frontend's package version) and an existing version folder is never
   overwritten.
2. **Given** two published versions, **When** the registry entry points at either, **Then** the site
   serves that version after a reload, with no rebuild of anything.
3. **Given** an invalid registry (duplicate id, overlapping paths, missing field, path outside
   `/capstone`, incompatible shared-library requirements), **When** validated, **Then** validation fails
   naming the entry and the problem.
4. **Given** a developer override for one micro-frontend, **When** active, **Then** only that
   micro-frontend loads from the override location, and the override is visible on the page so it is
   not mistaken for the live version.
5. **Given** a micro-frontend entry module, **When** typechecked against the shared contract, **Then** a
   missing or mistyped `mount`, `unmount`, or mount-prop use is a type error.
6. **Given** a developer, **When** they run the host locally, **Then** registered micro-frontends load
   from their build output through the local CDN without manual copying.

### Edge Cases

- Overlapping owned paths (`/capstone/a`, `/capstone/a/b`): rejected by validation.
- Trailing slash: `/capstone/app` and `/capstone/app/` are the same; paths are case-sensitive.
- Rapid navigation (A → B → C before B loads): only C mounts; B never mounts late; nothing leaks.
- Navigating away during a mount or right after a failure: the container is cleaned exactly once.
- A micro-frontend changes the URL outside its path without `navigate`: the host still reacts on the
  next history change and documents `navigate` as the supported way.
- Same bundle requested by two URLs differing in query or hash: the host always uses the registered
  plain location, so one module instance exists.
- Cross-origin CDN: bundles and the registry are served with the headers browsers need for cross-origin
  module loading; missing headers surface as the normal load error.
- A shared library becomes available only after a micro-frontend loaded its own copy: that
  micro-frontend keeps its own copy until reloaded.
- An override pointing at an unreachable location: the normal load error, naming the override.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The host MUST serve the site at `/capstone` and every path below it and decide what to show
  from the registry and the current path.
- **FR-002**: The registry MUST describe each micro-frontend with at least id, display name, owned path
  (below `/capstone`), versioned bundle location, and shared-library requirements, plus the shared
  libraries the host provides; it MUST be validated, failing with a message naming the entry.
- **FR-003**: The registry MUST be a static document fetched at host start from a location configured at
  deploy time, read through one loading interface replaceable by a service later.
- **FR-004**: The host MUST load a micro-frontend only when its path is first visited (or preloaded),
  at most once per page session, from its registered location exactly.
- **FR-005**: The host MUST mount into a dedicated container in the main area, passing base path, current
  path, `navigate`, and `onError`, and MUST unmount before showing anything else there.
- **FR-006**: Each micro-frontend MUST scope its own styles to its container; the host MUST NOT use
  shadow roots. Tests MUST show no styles survive an unmount.
- **FR-007**: URL and history MUST stay in sync: links, `navigate`, and back/forward swap micro-frontends
  without full reloads; navigation within one micro-frontend's path MUST NOT remount it.
- **FR-008**: With overlapping navigations, only the latest MUST mount; superseded loads MUST NOT mount.
- **FR-009**: The host MUST show an accessible, announced loading state while a micro-frontend loads,
  and MUST treat a load exceeding 10 seconds as a failure.
- **FR-010**: Load failures, contract violations, errors thrown by `mount`/`unmount`, and errors reported
  via `onError` MUST be contained by the host's error boundary: an accessible error view naming the
  micro-frontend, "Try again", working navigation. Errors inside a micro-frontend's own rendering are
  handled by its own boundaries and reported via `onError` when fatal.
- **FR-011**: Home and not-found views MUST exist; a registry that cannot be loaded or is invalid MUST
  produce an accessible site-level error.
- **FR-012**: Host views MUST have zero automated accessibility violations, a title per view, focus moved
  to the main area on view change, and announced loading and error states.
- **FR-013**: Shared libraries MUST be loaded at most once per page when versions are compatible; an
  incompatible or unprovided shared library MUST fall back to the micro-frontend's own copy, loaded
  lazily when first needed. *(Fallback out of scope: all apps use the catalog version.)*
- **FR-014**: The build tool MUST build web micro-frontends (and the host) so they can share libraries as
  in FR-013, keeping the existing guarantees (no HTML/CSS/image output, named lazy groups, dependency
  checks, stale output removed). Build output MUST be environment-independent: identical output works
  from any location.
- **FR-015**: A publish step MUST copy a build into `<cdn>/<app-id>/<version>/` (never overwriting an
  existing version) and add CDN-required files; making a version live MUST be a registry change only.
  In this feature the publish target is the local CDN used by tests and local development.
- **FR-016**: A developer override MUST let one micro-frontend load from another location on the running
  site, visibly marked while active, without affecting others.
- **FR-017**: The micro-frontend runtime contract (module shape, mount props, registry entry and shared
  library shapes) MUST live once in a runtime library used by the host and micro-frontends, never in a
  tool project.
- **FR-018**: The design-system sample MUST be the first registered micro-frontend, adapted to the shared
  contract without behavior changes; a second entry for navigation tests may be another sample or the
  same sample under another path.
- **FR-019**: Documentation MUST be updated: the micro-frontend contract (spec 005 contract and
  `tools/build/README.md`) for the build-vs-publish rule, and the constitution (MINOR amendment) for the
  build-output rule and the build-plugin rule (plugins allowed for build/deploy requirements; legacy
  transform plugins such as Babel not allowed).
- **FR-020**: Behavior MUST be covered by tests: registry validation, path resolution, and contract
  handling (unit); the user stories in a real browser against the local CDN (e2e).

### Key Entities

- **Registry**: version of the document, shared libraries the host provides (name, version), and entries.
- **Registry entry**: id, display name, owned path, bundle location (CDN + app id + version),
  shared-library requirements (name, compatible versions), optional description.
- **Micro-frontend module**: what loading an entry yields: `mount` and `unmount`.
- **Mount props**: base path, current path, `navigate(to)`, `onError(error)`.
- **Published version**: an immutable folder `<cdn>/<app-id>/<version>/` holding one build plus
  CDN-required files.
- **Override**: a developer-set replacement location for one entry, active until cleared.
- **Host view state**: home, loading (entry), mounted (entry), error (entry or site, reason), not found.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 100% of registered paths and deep links open the right micro-frontend on first load and after
  back/forward, with the URL always matching the content.
- **SC-002**: After switching away from a micro-frontend, 0 of its content and 0 of its styles remain.
- **SC-003**: In 100% of the failure cases above the user sees an error with "Try again" within 10 seconds,
  and navigation to a healthy micro-frontend still works.
- **SC-004**: Releasing or rolling back a micro-frontend takes 1 registry change and 0 rebuilds.
- **SC-005**: With two micro-frontends sharing a compatible framework version with the host, that
  framework is downloaded once per page.
- **SC-006**: Host views have 0 automated accessibility violations.
- **SC-007**: Each micro-frontend's code is downloaded at most once per page session and only when first
  needed or preloaded.

## Assumptions

- One micro-frontend at a time in the main area; the host owns a minimal frame (site title, navigation
  to registered micro-frontends). Several micro-frontends side by side are out of scope.
- Inner routing is each micro-frontend's concern (its own router with its base path).
- Authentication, permissions, per-user registries, A/B tests, and gradual rollout are out of scope.
- Publishing to an external CDN or registry service is out of scope; the local CDN stands in. Free
  options for a later opt-in demo were researched (e.g. static hosting providers with versioned folders).
- The host's own page (HTML) is a serving concern added at publish time, not emitted by the
  micro-frontend build; how it is served is decided in the plan.
- The agent chat app (next spec) is the first real micro-frontend; it is not part of this feature.
