# Tooling projects

Every lint, build, test, design-token, and deploy capability lives in a project under `tools/*`.
Projects call a tool's **bin** from their `package.json` scripts and list the tool as a
`devDependency`; they never depend on `eslint`, `vite`, `vitest`, or `playwright` directly. Missing
capability → extend the tool, not the consumer. Tools also re-export the types consumers need (e.g.
Playwright's `Page`), so consumers never import the underlying library for types.

Why: one place to upgrade, configure, and audit tooling; every project builds and tests the same way;
Nx targets stay plain scripts (no Nx plugins). Tool code is tooling only and never ships in an app's
runtime output (constitution Principle II).

```jsonc
// a typical web app's package.json
{
  "scripts": {
    "lint": "eslint .",
    "typecheck": "tsc -p tsconfig.json --pretty false",
    "build": "build web",
    "publish": "publish"
  },
  "devDependencies": { "tools-lint": "workspace:*", "tools-build": "workspace:*", "tools-deploy": "workspace:*" }
}
```

## tools-lint

Bin `eslint`; one ESLint 10 flat config (`@eslint/js`, `typescript-eslint`, `eslint-plugin-jsx-a11y`,
loaded through `jiti` so configs are TypeScript). Each project has a one-line `eslint.config.ts` that
uses the shared config. Zero warnings is part of the definition of done; `eslint-disable` is not
allowed. On top of the code rules:

- **Boundary rules** ([ADR 0026](../adr/0026-module-boundaries.md)): every project has one `scope:*`, `type:*`, and
  `runtime:*` tag; a rule table (`tools-lint/boundaries`) becomes `@nx/enforce-module-boundaries` constraints, so an
  import fails unless its type, scope, and runtime all allow it. Scope constraints come from the project graph.
  Runtime source may never import a tool; configs and tests may. Rules:
  [`contracts/boundary-rules.md`](../../specs/009-workspace-generators/contracts/boundary-rules.md).
- **Cycles**: between projects (the Nx rule) and between files inside a project (`import-x/no-cycle`).
- **Runtime globals** ([ADR 0030](../adr/0030-runtime-tag-declares-environment.md)): in runtime source, every
  Node or browser global the project's `runtime:*` tag lacks is refused (`no-restricted-globals`).

## tools-build

Bins `build web` (Module Federation remote: JavaScript plus `mf-manifest.json`), `build node`
(deployable `main.js` plus a generated `package.json`), and `build package` (a package's own `dist/`: ESM
`index.js` for its runtime tag and declarations rolled up by API Extractor). Bin `check-package` checks a built
package: publint, manifest rules (MIT, `LICENSE`, not private), type resolution (arethetypeswrong), and the API
report `api/<name>.api.md`. Vite 8 (Rolldown + Oxc). See [`tools/build/README.md`](../../tools/build/README.md).

## tools-design-tokens

Bin `design-tokens`: DTCG token files → a typed TypeScript module of scoped CSS custom properties with
light and dark themes (Terrazzo). See [`tools/design-tokens/README.md`](../../tools/design-tokens/README.md).

## tools-deploy

Bins `publish` (immutable `<cdn>/<app-id>/<version>/`), `release` (validate and make a registry live),
`serve-cdn` (local CDN), and `publish-package --dry-run` (packs a package and prints its files and manifest; a
package's `nx-release-publish`). It also re-exports `@nx/js`'s version actions for `nx release`. See
[`tools/deploy/README.md`](../../tools/deploy/README.md).

## tools-test-common

Shared helpers for the test tools (no bin): `./a11y` (axe result formatting and the
`toHaveNoViolations` matcher), `./browser` (checks Playwright's browser is installed, with a clear
message), `./reports` (report folders under `dist/reports/{projectRoot}/…`, the e2e test CDN folder `cdnDir()`,
CI detection). It tests
itself with `node --test` so it does not depend on the tools built on it. Target `install-browsers`
installs Chromium.

## tools-test-isolated

Bin `vitest`. Two levels:

- **unit**: `src/**/*.unit.ts` (new tests in a `tests/` folder next to the file they test,
  [ADR 0029](../adr/0029-unit-tests-in-tests-folder.md)), Node by default, jsdom by opt-in (`environment: 'dom'`).
- **functional**: `tests/functional/**`, Vitest browser mode in real Chromium (Playwright provider),
  with React rendering helpers (`./react`).

Exports ready-made configs (`./unit`, `./functional`), test globals types, and tsconfigs, so a
project's `vitest.config.ts` is one line.

## tools-test-e2e

Bins `playwright`, `serve-static` (a minimal static server for app fixtures), `e2e-fixtures` (builds the test
micro-frontends in an e2e project's `fixtures/`), and `e2e-deploy` (publishes the apps in `e2e.deploy.json` and the
host to the project's test CDN and releases its registry). Exports `createE2EConfig` (`./config`: either a
`webServer` the project starts, or `cdn` to serve its test CDN; browsers, report folders, CI retries) and, from
`.`, Playwright's `test`/`expect`, `checkA11y` (axe), and the Playwright types consumers need.

## tools-workspace-generators

Nx generators for every kind of project, in the layout of [ADR 0025](../adr/0025-project-layout.md):
`create-web-app` (app, page, optional e2e, host registry entry), `create-platform-app` (Node service, optional
e2e), `create-library` (family, group, layer), `create-package` (publishable MIT package), and
`create-tooling-project`. Options and output: [`tools/workspace/generators/README.md`](../../tools/workspace/generators/README.md).

## Package release

`pnpm nx release --dry-run --yes` is the one release command ([ADR 0027](../adr/0027-package-standards-and-license.md)):
for `packages/*` it prints the next version from conventional commits, the changelog entry, and each package's
`publish-package --dry-run` output (after `package-check`). It changes no file, creates no tag, and contacts no
registry; real publishing comes with CI (#18).
