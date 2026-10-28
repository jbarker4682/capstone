# Contract: package build, checks, and release

## `build package` (tools-build)

Run from a package folder by its `build` script. Output `packages/<name>/dist/` (npm convention), emptied first.
The package's `runtime:*` tag sets the target: `node` builds for Node with `node:` built-ins external; `browser`
builds for browsers; `agnostic` builds one ESM entry with Rolldown `platform: 'neutral'` (lint allows only the globals Node and browsers share there, ADR 0030).
A `browser` or `agnostic` package that imports a `node:` built-in fails the build, naming the file.
- `index.js` (ESM, every declared dependency and peer external);
- `index.d.ts` (rolled up from `.out-tsc` by API Extractor, running on TypeScript 6 through the workspace
  override).

The source `package.json` is the published manifest (`exports`, `types`, `files: ["dist"]`); `README.md` and
`LICENSE` sit next to it. The package's `build` target declares `outputs: ["{projectRoot}/dist"]`.

Fails naming the file or package for: an import of an undeclared package; an import of a workspace library or app
(also a lint error); a missing `LICENSE` or `README.md`.

## `check-package` (tools-build)

Run by `package-check` after `build`:
1. `publint` on the build output: no errors or warnings; plus our manifest rules: `license` is `MIT`, `LICENSE`
   exists, the manifest is not `private`;
2. type resolution for `node16` (ESM), `bundler`, and `node10` consumers: no problems except `node10` subpath
   resolution, which is ignored for packages with only a `.` export;
3. API report: compares the rolled-up API with `api/<name>.api.md`. A match leaves the file untouched. Locally a
   difference rewrites the file and prints a notice; with `CI=true` a difference fails.

Exit 0 when all pass; otherwise non-zero with each problem.

## Release

- `pnpm nx release --dry-run --yes` is the one release command (without `--yes` Nx skips publishing when not
  interactive): Nx runs each package's `nx-release-publish` script, which is `publish-package --dry-run` (Nx passes
  no `--dryRun` to a script). For each package with conventional commits since its last release, prints the next
  version (independent per package), the changelog entry, and the `nx-release-publish` dry run; changes no file
  and contacts no registry.
- Version actions: `@nx/js`'s, re-exported by `tools-deploy` from a CommonJS file (`nx.json`
  `release.version.versionActions`); the last release is the package's git tag (`currentVersionResolver: "git-tag"`),
  and until a first tag exists the version comes from `package.json` (`fallbackCurrentVersionResolver: "disk"`) and
  the changelog starts at the first commit (`automaticFromRef`); never a registry. No tags are created until #18 turns tagging on with
  real publishing.
- The packed manifest of a package that depends on another has `^<version>` in place of `workspace:^`.
- `publish-package` (tools-deploy), the `nx-release-publish` script: with `--dry-run`, `pnpm pack` from the package
  folder into a temporary folder (pnpm replaces `workspace:` ranges, as on publish), prints the tarball's file
  list and manifest, and deletes the tarball. It never runs `pnpm publish`, contacts a registry, or reads registry
  credentials. Without `--dry-run` it refuses with "real publishing is not enabled (#18)".

## Consumption inside the workspace

Consumers declare `workspace:*`; a package depending on another package declares `workspace:^` (published as
`^<version>`). Releases bump dependent packages.


Workspace consumers resolve `./dist` through the package's `exports`, as a registry install would; no TypeScript
path or Vite alias points at a package's source. `typecheck`, `typecheck-unit`, `unit`, `typecheck-functional`,
`functional`, `build`, and `e2e` depend on `^build`.
