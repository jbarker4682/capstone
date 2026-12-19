# Tooling and Build Decisions

Decisions about how lint, build, test and deploy tooling is held in tool projects and kept out of runtime output, what
gets built and where build and test output goes. They also cover how Nx is used inside tools and how its cache is
shared and fingerprinted.

---

## Current Decisions

| Thread | Current Effective Rule | Original | Amendments / Supersessions |
|---|---|---|---|
| Tooling through tool projects | Lint, build, test, design token, deploy and review capabilities are projects under `tools/*`; consumers call a tool's bin or exported interface and never declare the underlying library, except the hoisted `vitest` and `@vitest/*`. The root `package.json` holds only `nx` and `typescript`. | [0004](records/tooling-and-build/0004-tooling-through-tool-projects.md) | None |
| Tools hold tooling only | Nothing from `tools/*` ends up in an application's runtime output; test helpers imported only by test files count as tooling. Runtime code (UI, the design system, contract types, registry validation) lives in `libs/*`, `packages/*` or `apps/*`. | [0005](records/tooling-and-build/0005-tools-hold-tooling-only.md) | None |
| Output locations | Build output goes to `dist/{projectRoot}/`, except a package, which builds into its own `dist/` folder. Test reports go to `dist/reports/{projectRoot}/{unit\|functional\|e2e}/`, never inside a project's source or build output. | [0011](records/tooling-and-build/0011-output-locations.md) | Partly superseded by [0027](records/workspace-and-boundaries/0027-package-standards-and-license.md) (packages build into their own dist/) |
| What gets built | `tools-build` builds applications (`build web` or `build node`) and packages (`build package`); libraries are never built, and apps bundle workspace library code from source. The build strips types and never typechecks; `build` depends on `typecheck`. | [0013](records/tooling-and-build/0013-only-apps-are-built.md) | Partly superseded by [0027](records/workspace-and-boundaries/0027-package-standards-and-license.md) (packages are built) |
| JavaScript-only web builds | A web build emits JavaScript plus the federation manifest, never HTML, CSS or images; small assets are inlined and an asset over the limit fails the build. There are no `.css` files in source or output: styles are defined in code from design tokens. | [0014](records/tooling-and-build/0014-web-output-javascript-only.md) | None |
| Nx Cloud remote cache | The workspace is connected to Nx Cloud for remote caching, and verification for the definition of done still runs with `--skip-nx-cache`. In CI, `ci.yml` reads the cache with the read-only token and only `deploy.yml`, in the `demo` environment on `main`, writes with the read-write token; `.nx/cache` is never stored with `actions/cache`. | [0023](records/tooling-and-build/0023-nx-cloud-remote-cache.md) | Amended by [0065](records/cloud-and-delivery/0065-github-actions-ci-and-cd.md) (who reads and who writes the cache in CI) |
| Nx packages as libraries | Any `@nx/*` package may be used as a library inside `tools/*`. Nx packages are never used as plugins or executors that stand between Nx and a tool's own CLI, and never in apps, libraries or packages. | [0028](records/tooling-and-build/0028-nx-packages-as-tooling-libraries.md) | None |
| Tool fingerprints for dependents | `build` fingerprints its dependencies through `^forDependents`, a named input that is `production` by default and `packageJson` for a tool that has a tool input. Tests keep `^production`; `build` also fingerprints generated output (`**/src/generated/**`), and tool inputs exclude the tool's own `*.unit.ts` files. | [0083](records/tooling-and-build/0083-dependents-fingerprint-tools-through-tool-inputs.md) | None |
| Editor source resolution | Workspace packages export `"@capstone/source"` before `"types"` so the IDE resolves imports to `src/*.ts` via `tsconfig.base.ide.json` (which links opaque `./vendors.d.ts` entries exported by `tools-*` packages). Projects split IDE `tsconfig.json` from check `tsconfig.lib.json` / `tsconfig.e2e.json`; `typecheck`, `eslint-typed`, and API Extractor read the check config so CLI checks keep `.out-tsc/*.d.ts` boundaries intact. Packages carry `"@capstone/source"` too; their `publishConfig` exports replace it when pnpm packs them, so it never reaches npm. | [0105](records/tooling-and-build/0105-editor-source-resolution-via-custom-conditions.md) | Amended by [0110](records/agent-chat-and-ai/0110-shared-ai-models-package-and-language-model-contract.md) (packages read from source in the workspace and publish `dist/` through `publishConfig`) |

---

## Records in This Topic

| ADR | Decision | Status | Date |
|---|---|---|---|
| [0004](records/tooling-and-build/0004-tooling-through-tool-projects.md) | Tooling only through tool projects | Accepted | 2026-10-14 |
| [0005](records/tooling-and-build/0005-tools-hold-tooling-only.md) | Tool projects hold tooling only | Accepted | 2026-10-17 |
| [0011](records/tooling-and-build/0011-output-locations.md) | Build and test output locations | Accepted; partly superseded by 0027 | 2026-10-15 |
| [0013](records/tooling-and-build/0013-only-apps-are-built.md) | Only apps are built, with a transform-only Vite build | Accepted; partly superseded by 0027 | 2026-10-17 |
| [0014](records/tooling-and-build/0014-web-output-javascript-only.md) | Web builds emit JavaScript only; styles come from tokens in code | Accepted | 2026-10-17 |
| [0023](records/tooling-and-build/0023-nx-cloud-remote-cache.md) | Nx Cloud remote cache | Accepted; amended by 0065 | 2026-10-19 |
| [0028](records/tooling-and-build/0028-nx-packages-as-tooling-libraries.md) | Nx packages as libraries inside tool projects | Accepted | 2026-10-26 |
| [0083](records/tooling-and-build/0083-dependents-fingerprint-tools-through-tool-inputs.md) | Dependents fingerprint tools through tool inputs, not tool source | Accepted | 2026-11-22 |
| [0105](records/tooling-and-build/0105-editor-source-resolution-via-custom-conditions.md) | Editor source resolution through `@capstone/source` and split project tsconfigs | Accepted; amended by 0110 | 2026-12-12 |

---

## Terms

- **Tool input:** a named Nx input (such as `tool-build` or `tool-unit`) fingerprinting a tooling project's files so
  dependent builds invalidate when the tool changes.

ADR-system terms are in the [ADR index](README.md#terms); shared repository terms are in the
[glossary](../glossary.md). Historical records' `## Terms` sections predate the current terminology rule
(`AGENTS.md` §5) and may point here or to `docs/glossary.md` for baseline terms that are no longer listed.
