# 0026. Module boundaries: tags, a rule table, and cycle checks in lint

- Status: Accepted
- Date: 2026-10-23
- Source: [spec 009](../../../../specs/009-workspace-generators/spec.md) FR-022 to FR-025, research R3 to R5,
  [boundary rules contract](../../../../specs/009-workspace-generators/contracts/boundary-rules.md)

## Terms

- **Scope tag (`scope:*`), Lint, Adapter, Micro-frontend:** see the [glossary](../../../glossary.md) (Lint is under
  ESLint, lint).
- **`@nx/enforce-module-boundaries`, `federation-core`, `tools-deploy`, `tools-lint`, Generator (Nx), Micro-frontend
  contract, Nx project, Project graph, Runtime output, Runtime tag (`runtime:*`), Spec (FR, SC, research R):** see the
  [ADR index](../../README.md#terms).
- **`type:e2e` tag, `type:tool` tag, Family, Feature library, Layer (`type:*`), Tag:** see the
  [Workspace and Boundaries terms](../../workspace-and-boundaries-000.md#terms).
- **Module boundaries:** the rules that say which projects may import which.
- **Rule table:** data in `tools-lint` that lists, for each tag, the tags it may depend on.
- **Cycle:** a chain of imports that leads back to where it started; `import-x/no-cycle` is the lint rule that finds
  one between files.

## Context

The layout in [0025](0025-project-layout.md) means something only if imports respect it: a web feature must not
reach Node code, one app must not import another app's libraries, a domain must not depend on its adapters, and
tools must never end up in runtime output ([0005](../tooling-and-build/0005-tools-hold-tooling-only.md)). Without a check these rules
erode one import at a time. Nx projects can be tagged, and Nx ships a lint rule that checks tags.

## Decision

- **Every project has exactly one `scope:*`, `type:*`, and `runtime:*` tag** in its `package.json` `nx.tags`.
  `tools-lint` checks this when it loads and names any project that breaks it.
- **One rule table, as data**, in `tools-lint` (`src/boundaries/rules.ts`): for each tag, the tags it may depend on,
  per dimension. An import is allowed only when every dimension allows it. The table is turned into
  `@nx/enforce-module-boundaries` constraints, used through `tools-lint` (the rule comes from `@nx/eslint-plugin`, a
  library inside a tool project, [0028](../tooling-and-build/0028-nx-packages-as-tooling-libraries.md)).
- **Scope constraints are generated** from the scopes in the Nx project graph, so a new app or group is covered on
  its next lint run with no table edit.
- **Cycles fail**: between projects (the Nx rule) and between files inside a project (`import-x/no-cycle`).
- **Feature libraries never import each other.** An app's features combine as folders inside its page; a feature
  becomes a library only when a second page needs it ([0025](0025-project-layout.md)). Feature → feature imports
  would let features chain across projects and hide the screen's structure.
- **Layer rules apply between projects only.** Folders inside a page or the platform starter app are not
  layer-checked (they will become libraries later); the file-cycle check still applies there.
- **Tools only in configs and tests**: runtime source (`src/**` minus tests) may never import a `type:tool`
  project; config files and tests may.
- **Existing projects' tags** (SC-008), with the reason for each non-obvious one:
  - `design-system`: `scope:shared type:ui runtime:browser`. Components every web app uses; `ui` keeps it free of
    features and data access.
  - `federation-core`: `scope:shared type:contracts runtime:agnostic`. The host/micro-frontend contract, imported by
    browser apps and by `tools-deploy`; it uses only `URL` and `URLSearchParams`, which both runtimes provide
    ([0030](0030-runtime-tag-declares-environment.md)).
  - `ollama-lib`: `scope:shared type:adapters runtime:node`. The adapter through which Node code reaches models;
    the runtime keeps browser apps from calling a model provider directly.
  - Apps `type:app`, e2e projects `type:e2e`, tools `scope:tooling type:tool runtime:node`.

## Consequences

- A forbidden import fails lint at the importing file and line, naming the tags involved.
- Adding a layer is one new row plus the rows that may use it; no existing row changes and no project is retagged.
- Generators and lint share the family → layers table, so a generator cannot create a layer lint does not know.
- `@nx/enforce-module-boundaries` and Nx resolve imports through TypeScript's JavaScript API, so `nx` and `@nx/js`
  get the workspace's one TypeScript 6 (research R3).
- Imports of apps from libraries or packages are also refused by typecheck, since apps are not dependencies.

## Alternatives considered

- `eslint-plugin-boundaries`: path-based element types, a second vocabulary beside Nx tags, and no project graph.
- `dependency-cruiser`: powerful graph rules, but a separate tool and config outside lint, run on its own.
- No enforcement: the rules live in documents and erode.
- Feature → feature imports within a scope: convenient early, but features then depend on each other's
  internals and the page no longer owns the screen.
