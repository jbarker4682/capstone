import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { playwright } from '@vitest/browser-playwright';
import { assertBrowserInstalled } from 'tools-test-common/browser';
import { isCI, reportDir } from 'tools-test-common/reports';
import { defineConfig, mergeConfig, type ViteUserConfig } from 'vitest/config';

export interface FunctionalTestConfigOptions {
  environment?: 'browser' | 'node';
  database?: 'postgres';
  overrides?: ViteUserConfig;
}

export function createFunctionalTestConfig(options: FunctionalTestConfigOptions = {}): ViteUserConfig {
  const node = options.environment === 'node';
  if (!node) assertBrowserInstalled('chromium');
  const defaults = defineConfig({
    plugins: node ? [] : [react()],
    test: {
      globals: true,
      // Node tests keep helpers and fixtures beside them, so only *.test.ts files are tests
      include: node ? ['tests/functional/**/*.test.ts'] : ['tests/functional/**/*.{ts,tsx}'],
      watch: false,
      // Vitest stores failure screenshots as attachments; keep them in the reports folder, not the project
      attachmentsDir: join(reportDir('functional'), 'attachments'),
      setupFiles: [fileURLToPath(new URL('../shared/setup.ts', import.meta.url))],
      ...(options.database === 'postgres' && {
        globalSetup: [fileURLToPath(new URL('../postgres/global-setup.ts', import.meta.url))],
      }),
      ...(isCI() && {
        reporters: ['default', 'junit'],
        outputFile: { junit: join(reportDir('functional'), 'junit.xml') },
      }),
      ...(!node && {
        browser: {
          enabled: true,
          headless: true,
          provider: playwright({}),
          instances: [{ browser: 'chromium' }],
        },
      }),
    },
  });
  return options.overrides ? mergeConfig(defaults, options.overrides) : defaults;
}
