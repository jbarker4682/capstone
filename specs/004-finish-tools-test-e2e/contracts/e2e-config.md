# Contract: `tools-test-e2e`

## Exports

| Subpath | Content |
|---|---|
| `.` | `test` (Playwright), `expect` (extended with `toHaveNoViolations`), `checkA11y` |
| `./config` | `createE2EConfig(options: E2EConfigOptions)`, `E2EConfigOptions` |
| `./tsconfig.e2e.json` | preset `{ compilerOptions: { types: ["node"] } }` |

Options and defaults: [data-model.md](../data-model.md#e2econfigoptions).

`createE2EConfig` calls `assertBrowserInstalled(b)` for every configured browser before returning.

## Bins

| Bin | Behavior |
|---|---|
| `playwright` | Forwards all arguments to `@playwright/test`'s CLI |
| `serve-static` | `serve-static <dir> <port>`: serves `<dir>` on `127.0.0.1:<port>`; `/` → `index.html`; 404 otherwise |

## Tool's own scripts

| Script | Command |
|---|---|
| `typecheck-e2e` | `tsc -p tsconfig.e2e.json --pretty false` |
| `e2e` | `playwright test --config fixtures/app/playwright.config.ts` |

## Outputs

All under `dist/reports/{projectRoot}/e2e/` (`reportDir('e2e')`): traces/screenshots on failure;
on CI also `junit.xml` and `html/`.

Run through `pnpm nx run …` (package scripts put `node_modules/.bin` on `PATH`, required by the
`webServer` command).
