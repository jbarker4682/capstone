import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { playwright } from '@vitest/browser-playwright';
import { chromium } from 'playwright';
import { defineConfig, mergeConfig, type ViteUserConfig } from 'vitest/config';

export const BROWSER_MISSING =
  'Chromium for functional tests is not installed. Run: pnpm nx run tools-test-isolated:install-browsers';

export interface FunctionalTestConfigOptions {
  overrides?: ViteUserConfig;
}

// Playwright's own hint (`npx playwright install`) doesn't apply in this pnpm workspace.
export function assertBrowserInstalled(executablePath: string = chromium.executablePath()): void {
  if (!existsSync(executablePath)) throw new Error(BROWSER_MISSING);
}

export function createFunctionalTestConfig(options: FunctionalTestConfigOptions = {}): ViteUserConfig {
  assertBrowserInstalled();
  const defaults = defineConfig({
    plugins: [react()],
    test: {
      globals: true,
      include: ['tests/functional/**/*.{ts,tsx}'],
      watch: false,
      setupFiles: [fileURLToPath(new URL('../shared/setup.ts', import.meta.url))],
      browser: {
        enabled: true,
        headless: true,
        provider: playwright({}),
        instances: [{ browser: 'chromium' }],
      },
    },
  });
  return options.overrides ? mergeConfig(defaults, options.overrides) : defaults;
}
