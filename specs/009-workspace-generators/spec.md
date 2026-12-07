# Feature Specification: Workspace generators for apps, libs, and packages

**Feature Branch**: `009-workspace-generators`

**Created**: 2026-10-23

**Status**: Draft

**Input**: User description: "Extend `tools-workspace-generators` to generate apps, libs, and packages, using the
decisions in handoff.md. The spec also carries ADRs for the layout, module boundaries, and package standards and
license (the license ADR partly supersedes ADR 0024), and a constitution amendment clarifying that
`@nx/eslint-plugin` is allowed while Principle I says Nx plugins must not be added."

**Decisions (owner, 2026-10-23, see `handoff.md`)**:
- **Layout**: `platform` is a sibling of `web`, not under it, because it serves every client, not only the web.
  - `apps/web/ui/<name>/{app,e2e}`: web UI apps (micro-frontends), as today. `apps/web/bff/<name>` is reserved for
    later and not generated here.
  - `apps/platform/<name>/{app,e2e}`: platform apps (Node services). The starter is one app; its layers move into
    platform libraries as the service grows.
  - `libs/web/pages/<name>`: the page library of web app `<name>`, one to one (owner, 2026-10-24).
  - `libs/web/<group>/<name>`: browser libraries (React and web UI technology).
  - `libs/platform/<group>/<name>`: Node libraries.
  - `libs/runtime-agnostic/<group>/<name>`: libraries that run anywhere (contracts, pure utilities).
  - `packages/<name>`: independently publishable packages.
- **Layers**: web libraries use the types feature, ui, data-access, util, plus page for each app's page library;
  platform libraries are hexagonal: domain, application, adapters, api, plus util for cross-cutting helpers such
  as logging.
- **Web apps**: a generated web UI app includes everything the host needs to load it as a federated module. The app
  is a thin wrapper (mount and unmount, the React root, root providers, host lifecycle) around its page library,
  which holds the app's features as internal folders and composes them (owner, 2026-10-24).
- **Packages**: a package is code that can be published on its own to a package registry and meets first-class
  package standards; libraries stay unpublished. Packages are MIT licensed; the rest of the repository stays
  UNLICENSED.
- **Generators**: one generator per project kind, each in its own folder under `tools/workspace/generators/src/`,
  with shared logic in `src/shared/`, following `create-tooling-project`.
- **Module boundaries** are in this spec: every project carries scope, type, and runtime tags, and a lint rule
  rejects imports that break the allowed directions. The rule comes from `@nx/eslint-plugin`, wrapped by
  `tools-lint`; it is an ESLint plugin, not an Nx plugin that infers targets.
- **Out of scope**: moving the existing libraries (`libs/design-system`, `libs/federation/core`, `libs/ollama`) to
  the new layout (cleanup spec, #13); blocking cycles in a git hook and CI (#47).

## Clarifications

### Session 2026-10-23

- Q: How far does package release go in this spec? → A: Versioning and a changelog from conventional commits,
  plus a dry-run publish; nothing is published to a registry (a real publish belongs with CI, #18).
- Q: The web app's e2e option needs the build, deploy, and test steps `host-e2e` runs through its own scripts.
  Move them now or defer the option? → A: Move them now: everything common or shared in `host-e2e` moves into
  `tools-test-e2e` (if not already there); `host-e2e` and generated e2e projects both use it.
- Q: Which libraries may every project import, regardless of scope? → A: Any library in a group named `shared`,
  in any family (`libs/web/shared/*`, `libs/platform/shared/*`, `libs/runtime-agnostic/shared/*`), is `scope:shared`; runtime
  and layer rules still apply. Shared libraries depending on each other is the known risk (cycles, scattered
  concerns), so their imports follow the layer rules and cycle detection, and the rule set must allow adding
  layers later without retagging or moving existing projects.
- Q: What may a package depend on, and how do projects inside the repo use it? → A: A package is completely
  self-contained: it imports only other packages and its own declared third-party dependencies, never libraries
  or apps, so it can be published without any other monorepo code except other packages. Inside the repo, apps,
  libraries, and other packages use a package's built output, exactly as an outside consumer would, so every
  consumer depends on the package's build.
- Q: Besides the health check and graceful shutdown, what operational basics should a generated platform app
  start with? → A: Validated configuration from the environment, and structured logging with a request ID through
  our own logging interface in a shared platform library; no telemetry vendor or format is chosen (telemetry
  stack investigation: #50, which then changes only that library).

### Session 2026-10-24

- Q: How do two features of one web app combine, when feature libraries may not import each other? → A: Each web
  app is a thin wrapper around one page library (`libs/web/pages/<name>`, one to one, same scope). The page
  holds the app's own features as internal folders, which may import each other freely as long as no file-level
  import cycle exists. A feature moves out into a feature library only when a second page needs it. Direction:
  app → page → its internal features → shared libraries. Feature libraries still may not import each other.

### Session 2026-10-27

- Q: The family and the group are both named `shared` (`libs/shared/shared/*`); is that intended? → A: No; the
  family becomes `runtime-agnostic`, which names what it decides (runtime, `runtime:agnostic`). No value may appear
  in two naming dimensions.
- Q: The web group `ui` holds pages and `ui` is also a web layer; is that intended? → A: No; pages move to
  `libs/web/pages/<name>` and `pages` is the reserved web group. A group may not match a family or layer name.

## User Scenarios & Testing *(mandatory)*

Users are workspace developers (human or AI agent) adding projects to the monorepo, and reviewers reading why the
repository is shaped this way. Because this is developer tooling, paths, package names, targets, and tags are the
observable behavior and are specified as such.

### User Story 1 - Generate a web UI app the host can load (Priority: P1)

A developer runs the web app generator with a name. They get `apps/web/ui/<name>/app`: a micro-frontend that
lints, typechecks, builds, and, once published to the local CDN, opens in the running host at its own path with no
hand edits; and its page library `libs/web/pages/<name>`, which holds the starter view. Optionally they also get
`apps/web/ui/<name>/e2e`.

**Why this priority**: the next spec (agent chat app, #10) starts by creating a web app; this is the generator's
first real use.

**Independent Test**: generate a throwaway web app, run its lint, typecheck, and build targets, publish it to the
local CDN, open its path in the host, see it render, navigate away and back; then remove it.

**Acceptance Scenarios**:

1. **Given** no project at `apps/web/ui/<name>`, **When** the generator runs with `<name>`, **Then**
   `apps/web/ui/<name>/app` exists with package name `<name>-app`, and `libs/web/pages/<name>` exists with
   package name `<name>-page` and tags `scope:<name>`, `type:page`, `runtime:browser`; with no edits to generated
   files the app passes lint, typecheck, tests, and build, and the page passes lint, typecheck, unit, and functional
   tests (it has no build target, FR-016).
2. **Given** a generated web app, **When** it is built, **Then** its output follows the micro-frontend contract
   (ADR 0015) and the federated build (ADR 0017): JavaScript plus its federation manifest, sharing the
   libraries the host provides (React, ADR 0017); its other dependencies, including the design system, are bundled.
3. **Given** a generated and published web app, **When** a user opens its path below `/capstone` in the locally
   run host, **Then** the host lists it on the home view, loads it, and mounts it; leaving the path unmounts it
   with nothing left behind.
4. **Given** the e2e option, **When** the generator runs, **Then** `apps/web/ui/<name>/e2e` exists (project
   `<name>-e2e`, tags `scope:<name>`, `type:e2e`, `runtime:node`) with one passing test that opens the app through
   the host.
5. **Given** a generated web app, **When** its accessibility is checked, **Then** its starter view has zero
   automated accessibility violations.

---

### User Story 2 - Generate a library in the right family, group, and layer (Priority: P2)

A developer runs the library generator for the web, platform, or runtime-agnostic family, with a group, a name, and a layer.
They get `libs/<family>/<group>/<name>`, consumed from source, with tags that say which projects may import it.

**Why this priority**: feature libraries are most of the code the chat app and later platform services will add;
the layout and tags decide what may depend on what.

**Independent Test**: generate one library per family, check its path and tags, see a layer the family lacks
refused, and run lint, typecheck, and unit tests for each (the allowed and forbidden import check belongs to US3).

**Acceptance Scenarios**:

1. **Given** the web family, group `chat`, name `thread`, layer `feature`, **When** the generator runs, **Then**
   `libs/web/chat/thread` exists with package name `web-chat-thread` and tags `scope:chat`, `type:feature`,
   `runtime:browser`, and lint, typecheck, unit, and functional pass.
2. **Given** the platform family and layer `domain`, **When** the generator runs, **Then**
   `libs/platform/<group>/<name>` exists with tags `scope:<group>`, `type:domain`, `runtime:node`, and lint,
   typecheck, and unit pass.
3. **Given** the runtime-agnostic family, **When** the generator runs, **Then** `libs/runtime-agnostic/<group>/<name>` exists with tag
   `runtime:agnostic`, and its starter code uses no browser-only or Node-only features.
4. **Given** a layer that does not belong to the family (for example `domain` for a web library), **When** the
   generator runs, **Then** it stops, lists the layers allowed for that family, and writes nothing.
5. **Given** a generated library, **When** another project imports it, **Then** types come from its emitted
   declarations and code from its source, as for existing libraries (ADR 0008).

---

### User Story 3 - Imports that break the architecture fail lint (Priority: P3)

A developer adds an import that crosses a boundary: a browser project importing a Node project, a lower layer
importing a higher one, one scope importing another scope's internals, or a cycle between projects. Lint fails
at the importing file and line, naming the refusing tags (and, for a cycle, both projects); allowed imports pass.

**Why this priority**: tags without enforcement are documentation. Enforcing them from the first generated project
keeps the layout from eroding.

**Independent Test**: in a scratch copy of the workspace, add one forbidden import per rule and one allowed import;
lint fails exactly for the forbidden ones.

**Acceptance Scenarios**:

1. **Given** a `runtime:browser` project, **When** it imports a `runtime:node` project, **Then** lint fails at the import naming
   the refusing tags.
2. **Given** a `type:domain` library, **When** it imports a `type:adapters` library, **Then** lint fails; **Given**
   `type:adapters` importing `type:domain`, **Then** lint passes.
3. **Given** a project in `scope:a`, **When** it imports a project in `scope:b` (neither being `scope:shared`),
   **Then** lint fails.
4. **Given** two projects that import each other, **When** lint runs, **Then** it reports the circular dependency.
5. **Given** the workspace after this feature, **When** lint runs for every project, **Then** it passes: every
   existing project has tags in the new scheme, and existing imports are allowed by the rules.
6. **Given** a project's config files (lint, test, build configs) importing a tool project, **When** lint runs,
   **Then** that is allowed.

---

### User Story 4 - Generate a platform app (Priority: P4)

A developer runs the platform app generator with a name. They get `apps/platform/<name>/app`: a Node service that
builds, starts from its build output with one command, answers a health check, and shuts down cleanly when asked
to stop. Optionally they also get `apps/platform/<name>/e2e`.

**Why this priority**: platform services follow the chat app; the generator makes their shape consistent from the
start, but nothing needs one immediately.

**Independent Test**: generate a throwaway platform app, build it, start it from its output, call its health check,
send it a stop signal, and see it exit cleanly; then remove it.

**Acceptance Scenarios**:

1. **Given** no project at `apps/platform/<name>`, **When** the generator runs, **Then**
   `apps/platform/<name>/app` exists with package name `platform-<name>-app` and tags `type:app`, `runtime:node`,
   and lint, typecheck, unit, and build pass.
2. **Given** the built app started from its output, **When** its health check is called, **Then** it reports
   healthy.
3. **Given** the running app, **When** it receives a stop signal, **Then** it stops accepting new requests,
   finishes in-flight ones, and exits with code 0 within a bounded time; if in-flight work outlasts the shutdown
   timeout, it exits with code 1.
4. **Given** a setting with an invalid value in the environment, **When** the app starts, **Then** it exits
   non-zero with a message naming every invalid setting, before accepting any request.
5. **Given** the running app, **When** it handles a request, **Then** every log line it writes is structured
   (machine-readable fields, not free text) and carries that request's ID.
6. **Given** the e2e option, **When** the generator runs, **Then** `apps/platform/<name>/e2e` exists with one
   passing test against the started app.

---

### User Story 5 - Generate a publishable package (Priority: P5)

A developer runs the package generator with a name. They get `packages/<name>`: a package that builds to a
publishable artifact, carries complete package metadata under the MIT license, and passes package-quality checks,
so it could be published without further changes.

**Why this priority**: packages demonstrate the publishing side of a monorepo; nothing in the repository needs one
yet.

**Independent Test**: generate a throwaway package, build it, run its package checks, pack it, install the packed
artifact in an empty folder outside the workspace, and import it with types; then remove it.

**Acceptance Scenarios**:

1. **Given** no project at `packages/<name>`, **When** the generator runs, **Then** `packages/<name>` exists with
   package metadata for publishing: name, version, MIT license and license file, description, repository, entry
   points with types, module format, side-effects flag, supported runtime versions, and the list of published
   files.
2. **Given** a generated package, **When** it is built, **Then** the artifact holds JavaScript and type
   declarations only, outside the project's source, with no workspace-only references.
3. **Given** a generated package, **When** its package checks run, **Then** they confirm the metadata and entry
   points resolve for consumers (module and type resolution), and a public API report is compared with the
   committed one so that API changes show up in review.
4. **Given** the packed artifact installed outside the workspace, **When** a consumer imports it, **Then** code and
   types resolve.
5. **Given** a generated package with a new conventional commit touching it, **When** the release step runs in
   dry-run mode, **Then** it reports the next version and the changelog entry, and the publish it would perform,
   without publishing or changing any file.
6. **Given** a generated package, **When** it imports a workspace library or app, **Then** lint fails at the import naming the
   refusing tags; **When** it imports another package, **Then** lint passes and the other package is a declared
   dependency that resolves to a published version on publish.
7. **Given** a workspace app, library, or package, **When** it imports a generated package, **Then** it resolves
   the package's built output (code and declarations), the package is built first when needed, and a change to
   the package's source reaches the consumer only through a rebuild.

---

### User Story 6 - The reasoning is recorded (Priority: P6)

A reviewer reads the ADR index and the constitution and finds the layout, the module boundary rules, and the
package standards and license, each with its reasons and alternatives, and the constitution no longer reads as
forbidding the boundary rule.

**Why this priority**: the decisions were made in conversation; without records the next contributor has only the
generated output to infer them from.

**Independent Test**: read `docs/adrs/README.md`, the new ADRs, ADR 0024, and constitution Principle I.

**Acceptance Scenarios**:

1. **Given** the ADR index, **When** read, **Then** it lists new accepted ADRs for the project layout, module
   boundaries, and package standards and license.
2. **Given** ADR 0024, **When** read, **Then** its status says it is partly superseded by the license ADR (packages
   are MIT; the rest stays UNLICENSED).
3. **Given** constitution Principle I, **When** read, **Then** it distinguishes Nx plugins that infer targets
   (still forbidden) from ESLint rule packages published by Nx (allowed), and the version is bumped with a Sync
   Impact Report.
4. **Given** `AGENTS.md`, **When** read, **Then** its repository shape and "Never" list match the new layout and
   the clarified plugin rule.

---

### Edge Cases

- The target path already holds a project: the generator stops, says so, and changes nothing (as
  `create-tooling-project` does).
- An invalid name or group (consecutive or trailing separators, a leading digit, uppercase, `/` in a single
  segment): rejected before anything is written.
- A path not covered by a workspace glob: rejected; the globs this feature needs are added by the feature itself.
- A generated web app's path below `/capstone` overlaps an existing registry entry: the generator stops and names
  the existing entry.
- A package name already used by another workspace project: rejected.
- The web app's page path (`libs/web/pages/<name>`) or package name (`<name>-page`) already exists: rejected,
  like the app's own path.
- A library in the web group `pages`, or in a group that matches a family or layer name: rejected; `libs/web/pages/`
  holds pages, and no value may appear in two naming dimensions.
- Dry run: lists the files that would be written, writes nothing.
- Skipping the dependency install: supported, as in `create-tooling-project`.
- Family versus group: the family decides runtime; the group named `shared` in any family decides scope
  (`scope:shared`); family and group values never overlap.
- Shared libraries importing each other: allowed only downward through the layer rules (for example a shared `ui`
  library may import a shared `util` library, never the reverse), and any cycle fails lint, so a growing set of
  shared libraries cannot form loops.
- Existing projects that do not fit a layer (for example a library mixing UI and data access): tagged with the
  closest layer and listed for the cleanup spec, not split here.

## Requirements *(mandatory)*

### Functional Requirements

**Generators**

- **FR-001**: `tools-workspace-generators` MUST provide one generator per project kind: web UI app, platform app,
  library, and package, each in its own folder under `src/` with its own options schema and templates, registered
  in the generators manifest. Logic used by more than one generator (name and path validation, workspace globs,
  tags, install) MUST live in `src/shared/`, and `create-tooling-project` MUST use it too; its output changes only
  by gaining the three tags of FR-005.
- **FR-002**: Every generator MUST validate its inputs, refuse existing paths, names already used by a workspace
  project, and paths outside the workspace globs, and leave the workspace unchanged on any error.
- **FR-003**: Every generator MUST support a dry run and skipping the dependency install.
- **FR-004**: Every generated project MUST pass its lint, typecheck, and test targets, and build where it has one,
  on first run with no edits to generated files, and MUST use the workspace tool projects through their bins and
  interfaces only (constitution Principle II).
- **FR-005**: Every generated project MUST carry exactly one `scope:*`, one `type:*`, and one `runtime:*` tag.
- **FR-006**: Every generated manifest MUST be private and `UNLICENSED`, except packages (FR-020).

**Web UI app**

- **FR-007**: The web app generator MUST create `apps/web/ui/<name>/app` (project `<name>-app`, tags `type:app`,
  `runtime:browser`, `scope:<name>`), built as a federated micro-frontend that implements the micro-frontend
  contract and shares the libraries the host provides (React, ADR 0017; other dependencies are bundled). The app holds only mount and unmount, the React root, root providers,
  and host lifecycle handling, and renders its page.
- **FR-007a**: The web app generator MUST also create the app's page library `libs/web/pages/<name>` (project
  `<name>-page`, tags `type:page`, `runtime:browser`, `scope:<name>`), consumed from source like other libraries,
  holding the starter view, with no build target and with unit and functional (browser) tests, like a web `ui`
  library. Only its app and that app's e2e project
  import the page.
- **FR-008**: The generated web app MUST be loadable by the locally run host after publishing, without hand edits:
  the generator MUST add an entry for it (id, name, owned path below `/capstone`, location) to the host's local
  registry.
- **FR-009**: The generated web app's starter view MUST use the design system and have zero automated
  accessibility violations.
- **FR-010**: With the e2e option, the generator MUST also create `apps/web/ui/<name>/e2e` (project
  `<name>-e2e`, tags `scope:<name>`, `type:e2e`, `runtime:node`) with one test that opens the app through the
  deployed host and passes.
- **FR-010a**: Everything common or shared in `host-e2e` that a second app e2e project needs (building the apps
  under test, publishing them to a test CDN, serving the host and CDN, Playwright configuration for testing
  through the deployed host) MUST move into `tools-test-e2e`, unless it is already there. `host-e2e` MUST use the
  moved capability with no loss of its existing tests, and the generated web app e2e project MUST use it too.
  What stays in `host-e2e` is only host-specific (its test micro-frontends and their registry).

**Platform app**

- **FR-011**: The platform app generator MUST create `apps/platform/<name>/app` (project `platform-<name>-app`,
  tags `type:app`, `runtime:node`, `scope:<name>`), built as a Node app that starts from its build output with
  one command.
- **FR-012**: The generated platform app MUST expose a health check and MUST shut down gracefully on a stop signal
  (stop accepting work, finish in-flight work, exit 0 within a bounded time), with unit tests for both.
- **FR-012a**: The generated platform app MUST read its configuration from the environment and validate it at
  startup, exiting non-zero with a message naming each missing or invalid setting. The starter's settings all have
  defaults, so end to end only invalid values occur; the configuration reader supports required settings, and a
  unit test covers a missing required setting.
- **FR-012b**: The generated platform app MUST log only through the logging interface of a new shared platform
  library (`libs/platform/shared/logging`, `scope:shared`, `runtime:node`), which writes structured log lines and
  attaches a request ID to every line written while handling a request. The library MUST NOT expose a specific
  logger or telemetry vendor in its interface, so the telemetry decision (#50) changes only the library. It is
  created with the library generator in this spec and has unit tests.
- **FR-013**: With the e2e option, the generator MUST also create `apps/platform/<name>/e2e` (project
  `platform-<name>-e2e`, tags `scope:<name>`, `type:e2e`, `runtime:node`) with one test against the started app
  that passes.

**Library**

- **FR-014**: The library generator MUST take a family (`web`, `platform`, `runtime-agnostic`), a group, a name, and a layer,
  and create `libs/<family>/<group>/<name>` with package name `<family>-<group>-<name>`, tags `scope:<group>`
  (`scope:shared` when the group is `shared`, in any family), `type:<layer>`, and the family's runtime tag (`runtime:browser`,
  `runtime:node`, `runtime:agnostic`). The web group `pages` is reserved (`libs/web/pages/` holds pages), and a group
  that matches a family or layer name MUST be refused, naming the reason. The `runtime:*` tag is the one declaration of where a project runs: lint MUST refuse, in runtime source, the
  globals the runtime lacks (`agnostic`: ECMAScript plus the globals Node and browsers both provide; owner, 2026-10-26, ADR 0030).
- **FR-015**: Allowed layers MUST be: web `feature`, `ui`, `data-access`, `util`; platform `domain`,
  `application`, `adapters`, `api`, `util`; runtime-agnostic `contracts`, `util`. Any other combination MUST be rejected with the
  allowed list.
- **FR-016**: Generated libraries MUST be consumed from source with declarations emitted to `.out-tsc` (ADR 0008),
  MUST NOT have a build target, and MUST have unit tests; web `feature` and `ui` libraries (the ones holding
  components) MUST also have functional (browser) tests.

**Package**

- **FR-017**: The package generator MUST create `packages/<name>` with complete publishing metadata: name, version,
  description, MIT license with a license file, repository, entry points with types, module format, side-effects
  flag, supported runtime versions (`engines.node` for `node` and `agnostic` packages; the ES target, ES2022,
  stated in the README for `browser` packages), and the list of published files. It MUST take a runtime option (`browser`,
  `node`, `agnostic`, default `agnostic`) and tag the package `type:package`, `scope:shared`, and
  `runtime:<runtime>`.
- **FR-017a**: A package MUST be self-contained: it may import only other packages and its own declared
  third-party dependencies, never libraries, apps, or tools at runtime. Dependencies on other packages MUST be
  declared so that publishing replaces workspace references with published versions.
- **FR-017b**: Inside the workspace, apps, libraries, and packages MUST consume a package's built artifact, as an
  outside consumer would, never its source; every consumer target that reads the package (typecheck, tests,
  build) MUST depend on the package's build, so the package is built first and its cached result reused.
- **FR-018**: A generated package MUST build to an artifact of JavaScript and type declarations in its own
  `dist/` folder (npm convention; root `dist/` stays for app builds and test reports), with no workspace-only
  references, through the workspace build tool.
- **FR-019**: A generated package MUST have package checks that verify its metadata and that its entry points
  resolve for consumers, and a public API report compared with the committed one.
- **FR-020**: A generated package MUST be MIT licensed and MUST NOT be marked private; all other projects stay
  `UNLICENSED`.
- **FR-021**: Packages MUST have a release step that derives the next version and a changelog entry from
  conventional commits touching the package, and a dry-run publish that reports what would be published. This
  spec MUST NOT publish to any registry; a real publish is left to CI (#18).

**Module boundaries**

- **FR-022**: Lint MUST reject imports between projects that break these rules, at the importing file and line, naming the
  source tag and the tags it may depend on (a cycle names both projects). An import is allowed only when every dimension below allows it:
  - runtime: `runtime:browser` and `runtime:node` projects may import only their own runtime and
    `runtime:agnostic`; `runtime:agnostic` may import only `runtime:agnostic`. `type:e2e` projects are tagged
    `runtime:node` (they run in Node) but skip the runtime dimension (they drive the apps they test; runtime rules
    match runtime and type together, and no rule names `type:e2e`); tools are `runtime:node` and constrained like any Node
    project.
  - layers: web `page` → `feature`, `ui`, `data-access`, `util`, shared `contracts`, `type:package`; web `feature` → `ui`, `data-access`, `util`
    (never another `feature` library: features combine inside a page); `ui` → `ui`, `util`; `data-access` → `data-access`,
    `util`; `util` → `util`. Platform `api` → `application`, `domain`; `adapters` → `adapters`, `application`, `domain` (scope still applies, so only its own scope's or a
    `scope:shared` adapters library such as `ollama-lib`);
    `application` → `domain`; `domain` → `domain`; every platform layer → platform `util`; platform `util` → `util`. Runtime-agnostic family `contracts` → `contracts`, `util`; `util` → `util`. Any
    library layer may import runtime-agnostic family `contracts` and `util` (scope still applies). `type:app` may import its
    page, any library, and `type:package`; only the app and its same-scope `type:e2e` project may import a
    `type:page`; only a same-scope `type:e2e` project may import an app (no app, library, or package imports an
    app). `type:package` may import only `type:package`; any app, library, or package
    may import `type:package`. `type:tool`: FR-023.
  - scope: a project may import its own scope and `scope:shared` only; a `scope:shared` project may import only
    `scope:shared` projects.
  - cycles: a circular dependency between projects fails lint, and so does an import cycle between files inside a
    project.
- **FR-022a**: The boundary rules MUST be defined in one place as data (each tag and the tags it may import), so
  a new layer or tier (for example a foundation layer below `util`, or a split of a crowded shared group) is added
  by adding entries, without renaming existing tags or moving existing projects; the rule set MUST have tests
  that show adding a layer leaves existing allowed imports allowed. Scopes are open-ended (every new app or group
  adds one), so scope rules MUST cover every scope tag present in the workspace without a table edit; a scope that
  appears in no table MUST still be refused from importing another scope. The generators MUST read the allowed
  layers per family from the same source as the rules.
- **FR-022b**: Layer rules apply between projects. Inside a page or a platform starter app, the code's own folders
  are not layer-checked (only file cycles are); the page documents its folder convention and the rule that a
  feature moves into a library when a second page needs it. A second page belongs to another app and scope, so a
  feature used by two apps, and every library it still depends on, moves to the group `shared`
  (`libs/web/shared/<name>`, `scope:shared`); `libs/web/<app>/…` stays private to that app.
- **FR-023**: Tool projects (`type:tool`) MUST be importable by any project's config and test files, and MUST NOT
  be importable from runtime source (anything shipped in an app's or package's output). Tool projects may import
  other tools and `scope:shared` `contracts` and `util` libraries and packages that are not browser-only (for
  example `tools-deploy` reads `federation-core` to validate registries), never adapters or a domain's libraries. Files under a project's `fixtures/` folder are samples, not project code: the
  boundary rule does not check them (file cycles still apply); a folder there with its own `package.json` (for example
  `host-e2e`'s test micro-frontends) is a sample built by `e2e-fixtures`, not a workspace project: no workspace glob
  covers it, and its parent's lint config lints it.
- **FR-024**: The rule MUST be provided through `tools-lint`, so consumers declare only `tools-lint`.
- **FR-025**: Every existing project MUST be tagged in the new scheme without being moved, and lint MUST pass for
  every project when this feature is done; projects that fit no layer cleanly are listed in the cleanup issue
  (#13).

**Workspace, records, and governance**

- **FR-026**: `pnpm-workspace.yaml` MUST cover the new paths with `apps/platform/*/*` and `libs/*/*/*`
  (which also covers `libs/web/pages/<name>`); existing globs stay
  until the cleanup spec moves the existing libraries.
- **FR-027**: New ADRs MUST record the project layout, the module boundary rules, and the package standards and
  license; ADR 0024 (license) and ADR 0011 (output locations) MUST be marked partly superseded by the package ADR;
  ADR 0003 (no Nx plugins) MUST be marked refined by the boundaries ADR, which records that Nx packages may be used
  as libraries; and the ADR index updated.
- **FR-028**: The constitution MUST be amended (with a Sync Impact Report and a MAJOR version bump, 1.7.0 → 2.0.0,
  because two principles are redefined): Principle I forbids
  Nx plugins used to infer targets or to stand between a target and its tool's own CLI, allows Nx packages used as
  libraries (generators, ESLint rules, release version actions), and names the families of the new layout;
  Principle II's output rule sends package builds to `{projectRoot}/dist/` and the e2e test CDN to
  `dist/reports/{projectRoot}/cdn`; packages are MIT, self-contained, and consumed from their build output; the stack
  line names ESLint 10; `AGENTS.md` §1 and §4 MUST match, including §1's note that the build,
  deploy, test steps move into a test tool once a second e2e project needs them (done by FR-010a). It is then
  amended 2.0.0 → 2.1.0 (MINOR, owner 2026-10-26): Nx packages may be used as libraries inside `tools/*`, never as
  plugins or executors between Nx and a tool's own CLI (ADR 0028).
- **FR-029**: Each generator MUST have unit tests covering its paths, names, tags, validation, refusal cases, and
  dry run; and a check MUST generate one project of each kind in a scratch workspace copy and run its targets
  (the US1, US2, US4, US5 independent tests).
- **FR-030**: The tooling docs and the generators' README MUST describe each generator, its options, and the
  layout and tags it produces.

### Key Entities

- **Project kind**: web UI app, page, platform app, library, package, tooling project; decides path, targets, and
  tags.
- **Page**: a web app's one-to-one library, holding the app's own features; only its app and that app's e2e
  project import it.
- **Family**: web, platform, runtime-agnostic; decides the runtime tag and the allowed layers.
- **Group**: a domain name under a family (for example `chat`); becomes the project's scope.
- **Layer**: the library's role inside its family; decides what it may import.
- **Tags**: `scope:*`, `type:*`, `runtime:*` on every project; the input of the boundary rules.
- **Boundary rule set**: the allowed import directions by runtime, layer, and scope, plus cycle detection.
- **Registry entry**: the host's local record that makes a generated web app loadable.
- **Package metadata**: the publishing fields, license, entry points, and public API report of a package.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: One project of each kind (web app with its page and e2e, platform app with e2e, one library per
  family, package)
  is generated and passes all of its targets on first run with 0 edits to generated files.
- **SC-002**: A generated web app opens in the locally run host at its path within 1 command after publishing,
  with 0 hand edits to registry or host files.
- **SC-003**: Generating any project takes under 1 minute, excluding dependency install.
- **SC-004**: Each boundary rule (runtime, layer including pages, scope including shared-to-shared imports,
  package, project and file cycles, tooling) has at least one forbidden import that
  fails lint and one allowed import that passes, in 100% of runs.
- **SC-005**: After this feature, 100% of workspace projects carry one scope, one type, and one runtime tag, and
  lint passes for all of them.
- **SC-006**: A generated package, packed and installed outside the workspace, imports with code and types
  resolving, and its package checks report 0 problems.
- **SC-007**: Running a generator against an existing path, an invalid name, or a bad family and layer pair changes
  0 files.
- **SC-008**: A reviewer can find the reason for the layout, the boundary rules, and the package license from the
  ADR index in 1 step.
- **SC-009**: After the shared e2e steps move into `tools-test-e2e`, `host-e2e` runs the same number of tests as
  before and all pass, and a generated web app's e2e project holds no build, deploy, or serve scripts of its own.

## Assumptions

- Group names are scopes. Apps and their pages get `scope:<name>`; a web app and the libraries it owns share a
  scope only if the libraries' group equals the app's name (for the chat app: `apps/web/ui/chat`,
  `libs/web/pages/chat`, `libs/web/chat/*`). Pages take the app's scope, not the folder name `pages`.
- `apps/web/bff/*` stays reserved and is not generated; its glob is added when a BFF is first needed.
- Tracing, metrics, log export, and browser telemetry are out of scope until the telemetry stack is chosen (#50).
- The platform app's starter is an HTTP service (health check, graceful shutdown); workers and scheduled jobs reuse
  it or get their own option when first needed.
- Writing the host's local registry entry is the generator's job until registry discovery (#9) replaces
  hand-maintained registry files; #9 then replaces that step.
- Package builds are new for the build tool (today it builds apps only, ADR 0013); extending `tools-build` (or a
  new tool) for packages is a tool interface change approved with the plan. Package-check tools are new
  dependencies, approved with the plan.
- Packages use the npm scope `@jrb-capstone` (owner, 2026-10-23).
- Each package is versioned independently (its own version and changelog), the usual choice for unrelated
  packages; a fixed shared version can be adopted later if packages ship as a set.
- Platform projects are prefixed `platform-` so a web app and a platform app can share a name (for example `chat`)
  without a package-name clash; web app names stay `<name>-app` to match `host-app`.
- Existing cross-cutting libraries keep their paths and are tagged `scope:shared` (the design system,
  `federation-core`, and `ollama-lib`, the AI adapter, Principle V: a domain reaches models through its app or its
  `adapters` libraries, which import `ollama-lib`; `domain` and `application` libraries do not); the
  cleanup spec (#13) moves them into `shared` groups (for example `libs/web/shared/design-system`,
  `libs/platform/shared/ollama`).
- Existing tags (`type:app`, `type:lib`, `type:tool`, `type:e2e`) are replaced by the new scheme where they
  conflict; `type:lib` disappears in favor of layers.
- Storybook stories for generated web libraries come with the Storybook spec (#11).
- Blocking cycles in a git hook and CI is #47; this feature makes cycles fail lint only.
- Package releases need commit messages that follow the conventional commits format, which the milestone workflow
  already uses; enforcing the format (for example a commit-message lint) is not part of this spec.
