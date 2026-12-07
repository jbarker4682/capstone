# 0027. Package standards: built output, checks, dry-run release, and MIT

- Status: Accepted
- Date: 2026-10-23
- Source: [spec 009](../../../../specs/009-workspace-generators/spec.md) FR-017 to FR-021, research R10 to R12,
  [package tooling contract](../../../../specs/009-workspace-generators/contracts/package-tooling.md)

## Terms

- **Registry:** see the [glossary](../../../glossary.md).
- **`{projectRoot}`, `exports`, `tools-build`, `tools-deploy`, Bin, CI (continuous integration), ESM, Generator (Nx),
  Package, Runtime tag (`runtime:*`), Spec (FR, SC, research R), Supersede, Target (Nx), tsdown, Vite:** see the
  [ADR index](../../README.md#terms).
- **`build package`, `LICENSE`, Manifest (`package.json`), MIT, UNLICENSED:** see the
  [Workspace and Boundaries terms](../../workspace-and-boundaries-000.md#terms).
- **`^build`:** Nx notation for the `build` target of every project that this project depends on.
- **API Extractor, API report:** API Extractor rolls a package's type declarations into one file and writes the API
  report, a committed listing of the public API.
- **publint, arethetypeswrong:** two tools that check a package before publishing: publint checks the manifest and
  files, arethetypeswrong checks that the types resolve for each kind of consumer.
- **`nx release`:** Nx's command that works out new versions, writes changelogs and publishes packages.
- **Conventional commits:** a commit message format (`feat`, `fix` and so on) from which the next version number is
  worked out.
- **Dry run:** a run that does every step except the lasting one; here it packs the package and uploads nothing.
- **`workspace:` range:** pnpm's dependency notation for the copy in this repository, replaced by a version range when
  the package is published.

## Context

Everything in the repository was private, `UNLICENSED` ([0024](0024-repository-license.md)), and consumed from
source ([0013](../tooling-and-build/0013-only-apps-are-built.md)). Spec 009 adds packages: code meant to be installed from a registry
by projects outside the repository. Those need what libraries never did: a build, a published manifest that
resolves for every consumer, a license that allows reuse, a way to see API changes, and versions.

## Decision

- **Self-contained packages** at `packages/<name>` (`@jrb-capstone/<name>`, `scope:shared`, `type:package`) may
  depend only on published packages, never on a workspace library or app (lint and the build both refuse it).
- **Built output**: `build package` (`tools-build`) writes the package's own `dist/` (npm convention):
  one ESM `index.js` targeting the package's runtime tag, with every declared dependency external, and
  `index.d.ts` rolled up by API Extractor. The source `package.json` is the published manifest (`exports` and
  `types` into `./dist`, `files: ["dist"]`).
- **Consumed from built output inside the workspace too**: consumers resolve `./dist` through `exports`, exactly as
  a registry install would, and every target that can read a package depends on `^build`.
- **Metadata and checks**: required fields (`description`, `license: MIT`, `repository`, `exports`, `sideEffects`,
  `engines.node` for node and agnostic runtimes, `files`, `publishConfig.access`, no `private`), a `LICENSE`, and a
  `README.md`. `check-package` runs publint, our manifest rules, arethetypeswrong (types resolve for `node10`,
  `node16` ESM, and `bundler` consumers), and the API report.
- **API report**: `api/<name>.api.md`, committed. A match leaves it alone; locally a changed API rewrites it, so the
  change shows in review; on CI a difference fails.
- **Release**: `nx release` with `@nx/js`'s version actions (re-exported by `tools-deploy`), independent versions
  from conventional commits, project changelogs, dependents bumped with their dependencies. Before 1.0 a `feat` is
  a patch bump. `pnpm nx release --dry-run --yes` is the one release command; each package's
  `nx-release-publish` runs after its `package-check` and is `publish-package --dry-run`, which packs the package
  and prints it. **The dry run never contacts a registry**, and nothing creates commits or tags; real publishing
  (with tags) comes with CI in #18.
- **One TypeScript 6 for tools**: API Extractor and arethetypeswrong pin older TypeScript versions; overrides give
  them the workspace's one TypeScript 6, pinned exactly (wrapper 6.0.2, compiler 6.0.3).
- **License**: packages are MIT; everything else stays `UNLICENSED` ([0024](0024-repository-license.md)).

## Consequences

- A package can be installed and imported outside the repository as generated; checks fail before a broken
  manifest or wrong types are published.
- In-repo consumers always use a package as it is in the current commit (`workspace:` ranges); releases matter only
  to outside consumers. A package depending on another declares `workspace:^`, published as `^<version>`.
- Typecheck and tests of any project that imports a package wait for that package's build.
- Partly supersedes [0011](../tooling-and-build/0011-output-locations.md) (packages build into their own `dist/`, not
  `dist/{projectRoot}`), [0013](../tooling-and-build/0013-only-apps-are-built.md) (packages are built), and
  [0024](0024-repository-license.md) (packages are MIT).
- **Future option, not adopted**: versioned internal consumption, where in-repo apps depend on published versions
  of a package and adopt new ones on their own schedule. It suits separate teams owning packages and apps; it
  gives up atomic changes across a package and its consumers. Revisit if ownership splits or a package's release
  cadence blocks its consumers.

## Alternatives considered

- Output under root `dist/packages/<name>` with pnpm `publishConfig.linkDirectory`: one output root, but a
  non-standard layout.
- tsdown, or `tsc` emit only: a second bundler beside Vite, or many unbundled files.
- No API report: API changes invisible in review. API Extractor's own TypeScript 5.9: a third TypeScript.
- Changesets: contributor-written change files; conventional commits were chosen. semantic-release: one package
  per repository by design.
- A computed version from `git log` in our own bin (the fallback): reimplements what `nx release` does.
- A real publish now: deferred to CI (#18); the dry run proves everything but the upload.
