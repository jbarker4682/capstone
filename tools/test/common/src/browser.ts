import { existsSync } from 'node:fs';
import { chromium, firefox, webkit } from 'playwright';

export type BrowserName = 'chromium' | 'firefox' | 'webkit';

const LABELS: Record<BrowserName, string> = { chromium: 'Chromium', firefox: 'Firefox', webkit: 'WebKit' };
const LAUNCHERS = { chromium, firefox, webkit };

// Playwright's own hint (`npx playwright install`) doesn't apply in this pnpm workspace.
export function BROWSER_MISSING(browser: BrowserName): string {
  const extra = browser === 'chromium' ? '' : ` -- ${browser}`;
  return `${LABELS[browser]} for tests is not installed. Run: pnpm nx run tools-test-common:install-browsers${extra}`;
}

export function assertBrowserInstalled(
  browser: BrowserName = 'chromium',
  executablePath: string = LAUNCHERS[browser].executablePath(),
): void {
  if (!existsSync(executablePath)) {throw new Error(BROWSER_MISSING(browser));}
}
