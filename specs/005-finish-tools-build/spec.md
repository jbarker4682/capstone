# Feature Specification: Finish tools-build

**Feature Branch**: `005-finish-tools-build`

**Created**: 2026-10-17

**Status**: Draft

**Input**: User description: "finish the tools-build project"

**Clarifications (resolved in conversation)**:
- Scope: the tool builds **applications only**, of two kinds: web UI and Node.js (servers and
  other processes). Shared/internal libraries are never compiled to JavaScript; they only emit
  declaration files during `typecheck`, which dependent projects use for their own typechecking.
- Web UI architecture: micro-frontend loaded at runtime by a shell (host) page. A web UI build
  emits **JavaScript only** (no HTML, CSS, or static asset files): one entry file exposing a
  `mount` / `unmount` contract, plus lazy-loaded chunks for features or component groups loaded
  on user action or from agent-driven UI metadata (e.g. A2UI component mappings). The shell
  decides which entry to load (e.g. from the URL path) and gives it a container element.
- Web UI defaults (approved): UI framework bundled into each micro-frontend (no runtime dependency
  on the shell); small assets inlined; a minimal test shell inside the tool proves loading.
- Styling: styles are defined in code from design tokens, emitted as CSS custom properties plus
  typed TypeScript, and added to the page at runtime by the app's code (added when the entry or a
  chunk loads, all removed on unmount). No `.css` files exist in source or output; the build has
  no CSS support and no style plugin. No React Compiler and no routing code generation, so the
  build stays transform-only.
- Transform only: the build strips TypeScript annotations and never typechecks; typechecking is
  the `typecheck` target that `build` depends on.
- Design system (A): React Aria Components as the foundation of a runtime library
  `libs/design-system`, consumed from source like every library, delivered in spec 006. The
  token pipeline (DTCG JSON + generator, or tokens authored in TypeScript) is chosen in 006. This
  spec proves the style lifecycle with a tiny style helper inside the web UI sample.
- Tool projects (`tools/*`) hold tooling only, never code consumed at runtime.
- Proof (A): one sample project per app type inside the tool: web UI (React + TypeScript), web
  service (REST + MCP), platform process (core AI integration, stubbed model).

## User Scenarios & Testing *(mandatory)*

Users are workspace developers (human or AI agent) building deployable applications. Target names,
file locations, entry points, and the mount contract are observable behavior.

Consumers today: none (`apps/web/ui` and `apps/platform` are empty). Intended consumers: web UI
micro-frontends, web services, and platform processes created later by an app generator. This
feature proves the tool with samples inside the tool.

### User Story 1 - Build a web UI micro-frontend as JavaScript only (Priority: P1)

A developer runs a web UI project's `build` target. The tool bundles the app's code, the source of
every workspace library it imports, and its UI framework (including style code) into JavaScript only: one
entry file plus a chunk per lazy-loaded group, in the project's build output folder. A shell page
loads the entry file at runtime, mounts the app into a container element, and later unmounts it;
lazy groups load only when the app first needs them.

**Why this priority**: The web UI is the user-facing half of the capstone and the micro-frontend
contract is what every future UI must honor.

**Independent Test**: Build the sample web UI; the output folder contains only JavaScript files (the
entry and one chunk per lazy group); a test shell page loads the entry, mounts it, sees the
sample's content and styles, triggers the lazy group and sees its chunk load and render, unmounts,
and sees the container empty and every style removed.

**Acceptance Scenarios**:

1. **Given** the sample web UI, **When** `build` runs, **Then** the build output folder contains
   only JavaScript files: an entry file with a stable name and one chunk per lazy group.
2. **Given** the built file and the test shell, **When** the shell loads the file and calls
   `mount(container, props)`, **Then** the sample renders inside the container with its styles
   applied and receives the props.
3. **Given** a mounted sample whose lazy group has loaded, **When** the shell calls
   `unmount(container)`, **Then** the container is empty and no styles from the entry or any chunk
   remain on the page.
4. **Given** the sample imports a workspace library, **When** `build` runs, **Then** the
   library's code is included from its source, with no build of the library.
5. **Given** a mounted sample, **When** the user action that needs the lazy group has not
   happened, **Then** its chunk has not been requested; **When** it happens, **Then** the chunk
   loads (resolved relative to the entry file's URL), adds its styles, and renders.
6. **Given** two micro-frontends mounted in the same shell, **When** one is unmounted, **Then** the
   other keeps rendering and keeps its styles.

---

### User Story 2 - Build a Node web service that runs from its build output (Priority: P2)

A developer runs a web service project's `build` target. The tool produces a build output folder
from which the service starts with a single Node command. The sample service answers a REST
request and an MCP request.

**Why this priority**: Micro-frontends talk to backend services; services must be deployable on
their own.

**Independent Test**: Build the sample service, start it from the build output folder, call its
REST endpoint and its MCP endpoint, get the expected answers, and stop it.

**Acceptance Scenarios**:

1. **Given** the sample service, **When** `build` runs, **Then** the output folder holds an entry
   file and a manifest listing only the service's production dependencies.
2. **Given** the built service started from its output folder (after installing the listed
   production dependencies), **When** a client calls the REST endpoint, **Then** it gets the
   expected response.
3. **Given** the running built service, **When** an MCP client lists and calls the sample tool,
   **Then** it gets the expected tool list and result.
4. **Given** the service imports a workspace library, **When** `build` runs, **Then** the
   library's code is included from its source, and the library is not listed as a dependency.

---

### User Story 3 - Build a Node platform process (Priority: P3)

A developer runs a platform project's `build` target. The tool produces the same kind of Node
output as US2. The sample platform process performs one AI integration step through a library
interface backed by a stub (no network, no real model) and exits successfully.

**Why this priority**: Platform processes host the core AI work; the build must not assume every
Node app is a server.

**Independent Test**: Build the sample platform process, run it from the build output folder, and
see it print the stubbed result and exit with code 0.

**Acceptance Scenarios**:

1. **Given** the sample platform process, **When** `build` runs and the built entry file is run,
   **Then** it prints the stubbed AI result and exits with code 0.
2. **Given** the stub reports an error, **When** the built process runs, **Then** it exits non-zero
   with the error message.

---

### User Story 4 - Clear failures, clean output, caching (Priority: P4)

A developer gets a build failure that names the problem, never sees stale or non-production files
in the output, and does not rebuild unchanged projects.

**Why this priority**: Builds run in CI and feed deployments; wrong or stale output is costly.

**Independent Test**: Introduce a broken import in a sample, build, see a failure naming the file;
fix it and build twice, the second run is a cache hit; confirm the output holds no test, spec,
fixture, or source-map-only leftovers from an earlier build.

**Acceptance Scenarios**:

1. **Given** a sample with an import that cannot be resolved, **When** `build` runs, **Then** it
   fails, names the file and the import, and writes no output.
2. **Given** a sample with a type error, **When** `build` runs, **Then** it fails before bundling
   (type errors are reported by `typecheck`, which `build` depends on).
3. **Given** a previous build's output, **When** `build` runs again after a file is removed from
   the project, **Then** nothing from the earlier build remains in the output folder.
4. **Given** no changes since the last build, **When** `build` runs again, **Then** the result
   comes from the cache.
5. **Given** a project, **When** `build` runs, **Then** the output contains no unit, functional,
   e2e, or story files.

### Edge Cases

- A web UI imports an image or font: small assets are inlined into JavaScript; an asset too
  large to inline fails the build with a message naming the asset and the limit and saying to
  host it externally, instead of emitting an asset file. Fonts are expected to be loaded by the
  shell or a CDN.
- A web UI imports a `.css` file: the build fails, naming the file and pointing to defining styles
  in code from design tokens.
- The same micro-frontend is mounted twice: its runtime-added styles are not duplicated.
- A lazy chunk fails to load (e.g. network error): the app receives an error naming the chunk; the
  rest of the micro-frontend keeps working.
- A shell serves the bundle from a different path than the build assumed: chunks still load,
  because they resolve relative to the entry file.
- `unmount` is called on a container that was never mounted: no error, nothing changes.
- A Node app imports a package that is not declared in its own manifest: the build fails naming
  the package.
- A Node app imports a Node built-in module: it is not bundled and not listed as a dependency.
- A workspace library imports another workspace library: both are included from source.
- A project has no `build.config.ts`: the tool's defaults for the project's app type apply.
- The app type cannot be determined: the build fails asking for the type to be set.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The tool MUST expose a single `build` capability that consumer projects call from a
  package script, declaring only the build tool as a dependency (Constitution Principle II).
- **FR-002**: The tool MUST support exactly two app types: `web` (micro-frontend) and `node`
  (servers and other processes). Each project declares its type; per-project settings live in an
  optional `build.config.ts`.
- **FR-003**: Build output MUST go to `dist/{projectRoot}/` (workspace convention), and the Nx
  `build` target's declared output MUST match that path.
- **FR-004**: Each build MUST start from an empty output folder.
- **FR-005**: Workspace libraries MUST be included from their source; libraries MUST NOT need or
  have a `build` target.
- **FR-006**: A `web` build MUST emit JavaScript files only: one entry ES module with a stable name
  exporting `mount(container, props?)` and `unmount(container)`, plus one chunk per lazy-loaded
  group; chunks MUST resolve relative to the entry file's URL.
- **FR-007**: A `web` build MUST include the UI framework, style code, and small assets as
  JavaScript, MUST NOT support CSS files, and MUST fail on a `.css` import with guidance. Adding
  styles at runtime is the app's code; `unmount` MUST leave no elements or styles behind (contract,
  FR-014).
- **FR-008**: A `node` build MUST emit an entry file runnable with a single Node command plus a
  manifest listing only the app's production third-party dependencies (workspace libraries and
  Node built-ins excluded).
- **FR-009**: Builds MUST be production builds: minified for `web`, no test/spec/fixture/story
  files, source maps emitted as separate files only for `node` [default; research may adjust].
- **FR-010**: Build failures MUST name the file and the problem and exit non-zero, without writing
  partial output.
- **FR-011**: The `build` target MUST remain cached and depend on `typecheck`.
- **FR-012**: The tool MUST ship one sample per scenario inside the tool: web UI (React +
  TypeScript) with one lazy-loaded component group, a tiny token-based style helper, and a test
  shell page, web service (REST + MCP), platform process (stubbed AI integration), each importing a sample workspace library. Samples are not workspace projects.
- **FR-013**: The tool's own tests MUST build each sample and verify its runtime behavior from the
  build output (US1–US3).
- **FR-014**: The micro-frontend contract (`mount` / `unmount`, props, style lifecycle; the shape
  of the build output) MUST be documented in the tool so future shells and micro-frontends can
  rely on it. Runtime helpers or types for the contract MUST live in a runtime library (shell
  spec), not in `tools-build`.
- **FR-015**: The build MUST only strip TypeScript annotations and MUST NOT typecheck; `build`
  depends on `typecheck` for type errors.
- **FR-016**: A `web` project MUST be able to name chunk groups in `build.config.ts` (e.g. one
  group per component-catalog area), and each named group MUST produce its own chunk.

### Key Entities

- **App type**: `web` or `node`; selects defaults and output shape.
- **Build config**: optional per-project settings (entry, app type, overrides).
- **Micro-frontend bundle**: the `web` output: an entry file exporting `mount` and `unmount`, plus
  lazy chunks.
- **Chunk group**: a named set of lazily imported modules emitted as one chunk.
- **Shell (host) page**: loads a bundle at runtime and gives it a container; only a test shell is
  in scope.
- **Node build output**: entry file + production dependency manifest.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: The sample web UI's output contains only JavaScript files (1 entry + 1 chunk per lazy
  group), and the test shell mounts, loads the lazy group, and unmounts it with 0 leftover
  elements or styles.
- **SC-002**: The sample service and sample platform process each run from their build output with
  1 command, and all of their behavior checks pass.
- **SC-003**: A consumer declares 1 build dependency (the tool) and no bundler or framework build
  package.
- **SC-004**: An unchanged rebuild is served from cache 100% of the time.
- **SC-005**: Broken-import and missing-dependency failures name the file or package in 100% of
  cases.
- **SC-006**: The tool's lint, typecheck, and unit/functional checks pass.

## Assumptions

- Production deployment of web UIs: the bundle is served as a static file by whatever serves the
  shell; how that is served is out of scope.
- Node apps keep third-party packages out of the bundle and list them in the output manifest
  (installed at deploy time); research checks this against a fully self-contained bundle.
- The MCP library for the sample service and its version are chosen in research and require
  dependency approval; the sample's MCP endpoint is minimal (one tool).
- The platform sample calls a model only through a library interface backed by a stub (Constitution
  Principle V); no network access.
- The A2UI renderer and component catalog are a later spec; this spec only guarantees the build can
  produce named lazy groups for them.
- The design system (React Aria Components foundation) is spec 006 and builds on this tool.
- UI framework sharing across micro-frontends (e.g. via the shell) is a later optimization.
- Out of scope (later specs): the real shell at `localhost/capstone`, the bundle registry/manifest,
  serving shell, bundles, and services from one origin, an app generator, Storybook, container
  images, publishing, and `build` targets for `ollama-lib` or existing app folders.
- Also out of scope: "package" builds (JS + declarations for use outside the repo) and shared
  runtime modules (one copy of React / the design system loaded by the shell via an import map);
  each is a later spec if needed.
- Bundler and package choices and versions are deferred to research.
