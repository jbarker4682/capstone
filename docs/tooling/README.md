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

Bin `eslint`; one ESLint 9 flat config (`@eslint/js`, `typescript-eslint`, `eslint-plugin-jsx-a11y`,
loaded through `jiti` so configs are TypeScript). Each project has a one-line `eslint.config.ts` that
uses the shared config. Zero warnings is part of the definition of done; `eslint-disable` is not
allowed.

## tools-build

Bins `build web` (Module Federation remote: JavaScript plus `mf-manifest.json`) and `build node`
(deployable `main.js` plus a generated `package.json`). Vite 8 (Rolldown + Oxc). See
[`tools/build/README.md`](../../tools/build/README.md).

## tools-design-tokens

Bin `design-tokens`: DTCG token files → a typed TypeScript module of scoped CSS custom properties with
light and dark themes (Terrazzo). See [`tools/design-tokens/README.md`](../../tools/design-tokens/README.md).

## tools-deploy

Bins `publish` (immutable `<cdn>/<app-id>/<version>/`), `release` (validate and make a registry live),
`serve-cdn` (local CDN). See [`tools/deploy/README.md`](../../tools/deploy/README.md).

## tools-test-common

Shared helpers for the test tools (no bin): `./a11y` (axe result formatting and the
`toHaveNoViolations` matcher), `./browser` (checks Playwright's browser is installed, with a clear
message), `./reports` (report folders under `dist/reports/{projectRoot}/…`, CI detection). It tests
itself with `node --test` so it does not depend on the tools built on it. Target `install-browsers`
installs Chromium.

## tools-test-isolated

Bin `vitest`. Two levels:

- **unit**: `src/**/*.unit.ts`, Node by default, jsdom by opt-in (`environment: 'dom'`).
- **functional**: `tests/functional/**`, Vitest browser mode in real Chromium (Playwright provider),
  with React rendering helpers (`./react`).

Exports ready-made configs (`./unit`, `./functional`), test globals types, and tsconfigs, so a
project's `vitest.config.ts` is one line.

## tools-test-e2e

Bins `playwright` and `serve-static` (a minimal static server for app fixtures). Exports
`createE2EConfig` (`./config`: web server, browsers, report folders, CI retries) and, from `.`,
Playwright's `test`/`expect`, `checkA11y` (axe), and the Playwright types consumers need.

## tools-workspace-generators

Nx generator `create-tooling-project`: scaffolds a new `tools/*` project with the standard scripts,
tsconfigs, and lint config (spec 001).
