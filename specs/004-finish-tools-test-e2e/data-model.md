# Data Model: Finish tools-test-e2e

## E2EConfigOptions

| Field | Type | Default | Notes |
|---|---|---|---|
| `webServer.command` | string | required | Starts the app (e.g. `serve-static public 4310`) |
| `webServer.port` | number | required | Used for readiness URL and `baseURL` |
| `browsers` | `('chromium' \| 'firefox' \| 'webkit')[]` | `['chromium']` | Each must be installed (checked) |
| `overrides` | Playwright config | none | Merged over defaults |

## Effective config

| Setting | Value |
|---|---|
| `testDir` | `tests/e2e` |
| `testMatch` | `**/*.spec.{ts,tsx}` |
| `retries` | `1` on CI, `0` locally |
| `use.baseURL` | `http://127.0.0.1:<port>` |
| `use.trace` | `retain-on-failure` |
| `projects` | one per browser (Playwright device presets) |
| `webServer` | `{ command, url: baseURL, reuseExistingServer: false, timeout: 30000 }` |
| `outputDir` | `reportDir('e2e')` |
| `reporter` | local `[['list']]`; CI adds `['junit', { outputFile: reportDir('e2e')/junit.xml }]`, `['html', { outputFolder: reportDir('e2e')/html, open: 'never' }]` |

## Shared helpers (`tools-test-common`)

| Export | From | Purpose |
|---|---|---|
| `toHaveNoViolations(results)` | `./a11y` | Matcher body shared by Vitest and Playwright `expect.extend` |
| `formatViolations(violations)` | `./a11y` | Message lines `id (impact): help — N node(s)` |
| `assertBrowserInstalled(browser?)` | `./browser` | Throws `BROWSER_MISSING(browser)` |
| `BROWSER_MISSING(browser)` | `./browser` | Message naming `tools-test-common:install-browsers` |
| `findWorkspaceRoot(from?)` | `./reports` | Nearest ancestor containing `nx.json` |
| `reportDir(target, cwd?)` | `./reports` | `<root>/dist/reports/<projectRoot>/<target>` |
| `isCI()` | `./reports` | `Boolean(process.env.CI)` |

## Output convention

```text
dist/
  <projectRoot>/                       build output only (tools-build, later)
  reports/<projectRoot>/
    unit/        junit.xml (CI)          coverage/ reserved
    functional/  junit.xml (CI), screenshots/
    e2e/         junit.xml + html/ (CI), traces on failure
```

## tools-test-isolated changes

| Factory | Change |
|---|---|
| `createUnitTestConfig` | CI: `reporters: ['default', 'junit']`, `outputFile.junit: reportDir('unit')/junit.xml` |
| `createFunctionalTestConfig` | CI: same with `functional`; `browser.screenshotDirectory: reportDir('functional')/screenshots` |

## Consumer project (future apps)

| File | Requirement |
|---|---|
| `package.json` | `devDependencies['tools-test-e2e'] = 'workspace:*'`; `scripts.e2e = 'playwright test'` |
| `playwright.config.ts` | default export of `createE2EConfig({ webServer: { command, port } })` |
| `tsconfig.e2e.json` | extends `[<offset>tsconfig.base.spec.json, "tools-test-e2e/tsconfig.e2e.json"]` |
| `tests/e2e/**/*.spec.ts` | import `test`, `expect`, `checkA11y` from `tools-test-e2e` |

## Workspace changes

| Location | Change |
|---|---|
| `catalog` | `playwright: 1.64.1`, `@playwright/test: 1.64.1`, `@axe-core/playwright: 4.14.0` |
| `overrides` | `axe-core: 'catalog:'` |
| `nx.json` | `tool-common`; `tool-e2e` expanded; `e2e.cache: false`; e2e input `playwright.config.ts` |
