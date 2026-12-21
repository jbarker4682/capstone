# Workspace and Boundaries Decisions

How the repository is organized: the monorepo and its package manager, dependency versions, where projects and files
live and how they are named, licenses, and which projects may import which. It also holds the decision to keep these
records.

---

## Current Decisions

| Thread | Current Effective Rule | Original | Amendments / Supersessions |
|---|---|---|---|
| Decision records | Each significant architecture or workflow decision is recorded as one Architecture Decision Record in the MADR style, one record per decision, indexed in the ADR README. A record is never rewritten to change a decision: a new record supersedes it, and the old record's status links to the new one. | [0001](records/workspace-and-boundaries/0001-record-architecture-decisions.md) | None |
| Monorepo and package manager | The repository is an Nx monorepo on pnpm workspaces; npm and yarn are not used. Projects are found through the `packages:` globs in `pnpm-workspace.yaml`, live under `apps/*`, `libs/*`, `packages/*` or `tools/*`, and are consumed only through their entry point, never by deep imports into `src/`. | [0002](records/workspace-and-boundaries/0002-nx-monorepo-on-pnpm.md) | None |
| No Nx plugins | No Nx plugins are added: each project's targets are inferred from the scripts in its own `package.json`. Any `@nx/*` package may be used as a library inside `tools/*`, but never as a plugin or executor, and not in apps, libraries or packages. | [0003](records/workspace-and-boundaries/0003-no-nx-plugins.md) | Refined by [0028](records/tooling-and-build/0028-nx-packages-as-tooling-libraries.md) (Nx packages as libraries inside tool projects) |
| Dependency versions | Shared dependency versions are declared once in the `catalog:` of `pnpm-workspace.yaml` and projects reference them as `catalog:`; `overrides` force a single instance where transitive copies would split. Only `vitest` and `@vitest/*` are hoisted. | [0007](records/workspace-and-boundaries/0007-one-version-per-dependency.md) | None |
| Project generators | New projects are created by the local Nx generators in `tools-workspace-generators`, one feature folder per generator under `src/<generator>/`, registered in `generators.json`. Libraries and tools are never compiled to JavaScript: `typecheck` emits declarations to `{projectRoot}/.out-tsc`, and a project's `package.json` exports resolve types from `.out-tsc` and runtime code from source. | [0008](records/workspace-and-boundaries/0008-workspace-generators.md) | None |
| App layout | A web app lives in `apps/web/ui/<name>/app` (project `<name>-app`) with its end-to-end tests in `apps/web/ui/<name>/e2e` (project `<name>-e2e`, tag `type:e2e`); a platform app lives at `apps/platform/<name>/{app,e2e}` (`platform-<name>-app`). Test micro-frontends live in the e2e project's `fixtures/`, never inside an app. | [0020](records/workspace-and-boundaries/0020-app-layout.md) | Extended by [0025](records/workspace-and-boundaries/0025-project-layout.md) (pages, platform apps) |
| Repository license | The root `LICENSE` reserves all rights, and the root `package.json` and every Nx project set `license: UNLICENSED`, except packages, which are MIT. `.github/CODEOWNERS` names the owner as default owner of every path. | [0024](records/workspace-and-boundaries/0024-repository-license.md) | Partly superseded by [0027](records/workspace-and-boundaries/0027-package-standards-and-license.md) (packages are MIT) |
| Project layout | Libraries live at `libs/<family>/<group>/<name>`: the family (`web`, `platform` or `runtime-agnostic`) says where code runs and the group is the library's `scope:*` tag, with `shared` the only scope every other scope may import. A web app at `apps/web/ui/<name>/app` wraps one page at `libs/web/pages/<name>`, whose features are folders inside it until a second page needs one. | [0025](records/workspace-and-boundaries/0025-project-layout.md) | None |
| Module boundaries | Every project has exactly one `scope:*`, `type:*` and `runtime:*` tag in its `package.json` `nx.tags`, and an import is allowed only when the rule table in `tools-lint` (`src/boundaries/rules.ts`) allows it in every dimension. Cycles fail lint, both between projects and between files inside a project. | [0026](records/workspace-and-boundaries/0026-module-boundaries.md) | None |
| Publishable packages | Each package is built by `build package` into its own `dist/` and is MIT; everything else stays `UNLICENSED`. Inside the workspace a package is read from source, as a library is (`@capstone/source`, types from `.out-tsc/`, code from `src/`); its `publishConfig` holds the `dist/` exports that pnpm writes into the packed manifest, and `check-package` checks that tarball. `pnpm nx release --dry-run --yes` is the one release command, and the dry run never contacts a registry. | [0027](records/workspace-and-boundaries/0027-package-standards-and-license.md) | Amended by [0110](records/agent-chat-and-ai/0110-shared-ai-models-package-and-language-model-contract.md) (source exports in the workspace, `dist/` through `publishConfig`, checks on the `pnpm pack` tarball) |
| Runtime tags | The `runtime:*` tag in a project's `package.json` (`runtime:browser`, `runtime:node` or `runtime:agnostic`) is the single declaration of where the project runs. `tools-lint` reads the tag and refuses, in runtime source, every Node or browser global that runtime lacks, and `build package` takes its Rolldown platform from the tag. | [0030](records/workspace-and-boundaries/0030-runtime-tag-declares-environment.md) | None |
| Source file names | Each source file created on or after 2026-11-05 takes the name of its primary export: a React component module `PascalCase.tsx` (`Button.tsx`), an icon module, one icon per file, `<Name>Icon.tsx` (`CheckIcon.tsx`), and every other module kebab-case (`valueSchema` in `value-schema.ts`). Fixed role files (`index.ts`, `types.ts`, `constants.ts`, `styles.ts`, `functions.ts`, `cli.ts`, `main.tsx`, `mount.tsx`) keep their names (`tools/review`'s entry module is `review-cli.ts` instead of `cli.ts`), and a unit test takes its module's name, `tests/<FileName>.unit.ts`. | [0050](records/workspace-and-boundaries/0050-file-names-follow-primary-export.md) | Amended by [0107](records/workspace-and-boundaries/0107-react-component-and-icon-filenames.md) (React component `PascalCase.tsx` and icon `<Name>Icon.tsx` file names); amended by [0110](records/agent-chat-and-ai/0110-shared-ai-models-package-and-language-model-contract.md) (`tools/review`'s entry module is `review-cli.ts`) |

---

## Records in This Topic

| ADR | Decision | Status | Date |
|---|---|---|---|
| [0001](records/workspace-and-boundaries/0001-record-architecture-decisions.md) | Record architecture decisions as ADRs | Accepted | 2026-10-23 |
| [0002](records/workspace-and-boundaries/0002-nx-monorepo-on-pnpm.md) | Nx monorepo on pnpm workspaces | Accepted | 2026-10-14 |
| [0003](records/workspace-and-boundaries/0003-no-nx-plugins.md) | No Nx plugins; targets come from package.json scripts | Accepted; refined by 0028 | 2026-10-14 |
| [0007](records/workspace-and-boundaries/0007-one-version-per-dependency.md) | One version per dependency: pnpm catalog and overrides | Accepted | 2026-10-14 |
| [0008](records/workspace-and-boundaries/0008-workspace-generators.md) | Workspace generators, and libraries consumed from source | Accepted | 2026-10-14 |
| [0020](records/workspace-and-boundaries/0020-app-layout.md) | App layout: apps/web/ui/\<name\>/{app,e2e} | Accepted; extended by 0025 | 2026-10-20 |
| [0024](records/workspace-and-boundaries/0024-repository-license.md) | Repository license: UNLICENSED | Accepted; partly superseded by 0027 | 2026-10-21 |
| [0025](records/workspace-and-boundaries/0025-project-layout.md) | Project layout: families, groups, layers, and app → page → features | Accepted | 2026-10-23 |
| [0026](records/workspace-and-boundaries/0026-module-boundaries.md) | Module boundaries: tags, a rule table, and cycle checks in lint | Accepted | 2026-10-23 |
| [0027](records/workspace-and-boundaries/0027-package-standards-and-license.md) | Package standards: built output, checks, dry-run release, and MIT | Accepted; amended by 0110 | 2026-10-23 |
| [0030](records/workspace-and-boundaries/0030-runtime-tag-declares-environment.md) | The runtime tag declares where a project runs: browser, node, or agnostic | Accepted | 2026-10-26 |
| [0050](records/workspace-and-boundaries/0050-file-names-follow-primary-export.md) | Source file names take the hyphenated name of their primary export | Accepted; amended by 0107 | 2026-11-05 |
| [0107](records/workspace-and-boundaries/0107-react-component-and-icon-filenames.md) | React component modules use `PascalCase.tsx` and icon modules use `<Name>Icon.tsx`; all other source files stay kebab-case | Accepted; amended by 0110 | 2026-12-17 |

---

## Terms

- **Consumed from source:** a workspace library imported directly as TypeScript source and bundled by its consuming
  app, with no independent build step.
- **Family / layer (`type:*`) / runtime (`runtime:*`):** the three orthogonal tag dimensions governing workspace
  module boundaries (`libs/<family>/<group>/<name>`).

ADR-system terms are in the [ADR index](README.md#terms); shared repository terms are in the
[glossary](../glossary.md). Historical records' `## Terms` sections predate the current terminology rule
(`AGENTS.md` §5) and may point here or to `docs/glossary.md` for baseline terms that are no longer listed.
