# Contract: generated projects

What each generator writes. Every manifest has `"type": "module"`, the tags in
[research.md](../research.md) R2, and devDependencies only on the tool projects it calls. "Passes" means the target
succeeds on first run with no edits (FR-004).

## Web app — `apps/web/ui/<name>/app`

| File | Content |
|---|---|
| `package.json` | `<name>-app`, `version: 0.0.1` (the registry `location` uses it), private, `UNLICENSED`; scripts `lint`, `typecheck`, `typecheck-unit`, `unit`, `build` (`build web`, federation from `tools-build`'s defaults as in `design-system-sample-app`), `publish`; peer + dev `react`, `react-dom`; dependencies `design-system`, `<name>-page` (regular dependencies are bundled into the app; federation shares only `peerDependencies`, i.e. React); dev `federation-core`, `tools-build`, `tools-deploy`, `tools-lint`, `tools-test-isolated` |
| `src/main.tsx` | thin wrapper: `mount` / `unmount` typed by `MicroFrontendModule`, the React root, `DesignSystemRoot`, rendering `<Name>Page` with the base path |
| `src/tests/main.unit.tsx` | jsdom: mount renders the page's heading; unmount empties the container |
| `tsconfig.json`, `tsconfig.unit.json`, `eslint.config.ts` (browser, jsx-a11y strict), `vitest.config.ts` (`dom`) | as in existing apps |
| host registry | entry appended to `apps/web/ui/host/app/registry/local.json` |

Targets: `lint`, `typecheck`, `typecheck-unit`, `unit`, `build`, `publish`.

## Page — `libs/web/pages/<name>` (always, with the web app)

| File | Content |
|---|---|
| `package.json` | `<name>-page`, private, `UNLICENSED`, `sideEffects: false`, tags `scope:<name>`, `type:page`, `runtime:browser`; exports types from `.out-tsc`, code from `src`; scripts `lint`, `typecheck`, `typecheck-unit`, `unit`, `typecheck-functional`, `functional`; dependency `design-system` |
| `src/index.ts`, `src/<Name>Page.tsx` | named export `<Name>Page({ basePath })`: heading `<Title>` and the base path, using the design system |
| `README.md` | the folder convention (`src/features/<feature>/` for the app's own features), that layer rules do not apply inside the page (file cycles do), and that a feature needed by a second app moves, with every library it depends on, to `libs/web/shared/<name>` (`scope:shared`) |
| `src/tests/<Name>Page.unit.tsx`, `tests/functional/<name>-page.test.tsx` | renders the heading; functional: axe has no violations |
| configs | `tsconfig.json`, `tsconfig.unit.json`, `tsconfig.functional.json`, `eslint.config.ts` (browser, jsx-a11y strict, as for apps), `vitest.config.ts`, `vitest.functional.config.ts` |

Targets: `lint`, `typecheck`, `typecheck-unit`, `unit`, `typecheck-functional`, `functional`.

## Web app e2e — `apps/web/ui/<name>/e2e` (with `--e2e`)

| File | Content |
|---|---|
| `package.json` | `<name>-e2e`; scripts `lint`, `typecheck-e2e`, `e2e-deploy` (`e2e-deploy`), `e2e` (`playwright test`); `nx.targets.e2e-deploy.dependsOn` builds of `<name>-app` and `host-app`; `e2e` depends on `e2e-deploy`; dev `tools-build`, `tools-deploy`, `tools-lint`, `tools-test-e2e` |
| `e2e.deploy.json` | `{ "apps": [{ "project": "<name>-app" }], "host": "host-app", "registry": "fixtures/registry.json" }` |
| `fixtures/registry.json` | one entry for the app |
| `playwright.config.ts` | `createE2EConfig({ cdn: {} })` |
| `tests/e2e/app.spec.ts` | opens `/capstone`, sees the app listed; opens `/capstone/<name>`, sees the heading, `checkA11y` has no violations; navigates to `/capstone` and the app's heading and mount content are gone (unmounted); returns to `/capstone/<name>` and sees the heading again |

Targets: `lint`, `typecheck-e2e`, `e2e-deploy`, `e2e`.

## Platform app — `apps/platform/<name>/app`

| File | Content |
|---|---|
| `package.json` | `platform-<name>-app`; scripts `lint`, `typecheck`, `typecheck-unit`, `unit`, `build` (`build node`, which bundles workspace libraries such as `platform-shared-logging` into the output, ADR 0013, so `node dist/.../main.js` runs alone); dependency `platform-shared-logging`; no third-party runtime dependencies |
| `src/config.ts`, `src/server.ts`, `src/main.ts` | [research.md](../research.md) R8 |
| `src/tests/*.unit.ts` | config parsing (incl. a missing required setting through a test schema), health route, request ID (a handled request writes a JSON log line whose `requestId` equals the echoed id, captured stream), shutdown that finishes in-flight work (exit 0), shutdown past `SHUTDOWN_TIMEOUT_MS` (exit 1) |

## Platform app e2e — `apps/platform/<name>/e2e` (with `--e2e`)

`platform-<name>-e2e`; `playwright.config.ts` is `createE2EConfig({ webServer: { command: 'node <dist>/main.js', port: 4360, readyPath: '/health' } })` with `PORT=4360` (not the CDN port 4350, not 3000);
`e2e` depends on `platform-<name>-app:build`; one test calls `/health` and checks the `x-request-id` echo; one spawns the built `main.js` through `node:child_process` (not Playwright's `webServer`) with `PORT=x` and expects exit 1 and stderr naming `PORT`.

## Library — `libs/<family>/<group>/<name>`

| File | Content |
|---|---|
| `package.json` | `<family>-<group>-<name>`, private, `UNLICENSED`, `sideEffects: false`, exports types from `.out-tsc`, code from `src`; scripts `lint`, `typecheck`, `typecheck-unit`, `unit` (+ `typecheck-functional`, `functional` for web `feature` and `ui`) |
| `src/index.ts` (+ `.tsx` component for web `ui`/`feature`) | one named export |
| `src/tests/index.unit.ts`, `tests/functional/*.test.tsx` (web `feature`, `ui`) | one passing test each |
| configs | `eslint.config.ts` with no `env`: `tools-lint` refuses the globals the project's `runtime:*` tag lacks (ADR 0030); web `feature` and `ui` also jsx-a11y strict |

## Package — `packages/<name>`

| File | Content |
|---|---|
| `package.json` | metadata in [data-model.md](../data-model.md#package-metadata); scripts `lint`, `typecheck`, `typecheck-unit`, `unit`, `build` (`build package`), `package-check` (`check-package`), `nx-release-publish` (`publish-package --dry-run`) |
| `LICENSE` | MIT, copyright the repository owner, current year |
| `README.md` | name, description, install, usage of the starter export |
| `src/index.ts`, `src/tests/index.unit.ts` | one named export and its test |
| `api/<name>.api.md` | the initial API report |
| `nx.targets.build.outputs` | `["{projectRoot}/dist"]` |

Targets: `lint`, `typecheck`, `typecheck-unit`, `unit`, `build`, `package-check`, `nx-release-publish`.
