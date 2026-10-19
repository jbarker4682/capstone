import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { playwright } from '@vitest/browser-playwright';
import { assertBrowserInstalled } from 'tools-test-common/browser';
import { isCI, reportDir } from 'tools-test-common/reports';
import { defineConfig, mergeConfig, type ViteUserConfig } from 'vitest/config';

export interface FunctionalTestConfigOptions {
  overrides?: ViteUserConfig;
}

export function createFunctionalTestConfig(options: FunctionalTestConfigOptions = {}): ViteUserConfig {
  assertBrowserInstalled('chromium');
  const defaults = defineConfig({
    plugins: [react()],
    test: {
      globals: true,
      include: ['tests/functional/**/*.{ts,tsx}'],
      watch: false,
      // Vitest stores failure screenshots as attachments; keep them in the reports folder, not the project
      attachmentsDir: join(reportDir('functional'), 'attachments'),
      setupFiles: [fileURLToPath(new URL('../shared/setup.ts', import.meta.url))],
      ...(isCI() && {
        reporters: ['default', 'junit'],
        outputFile: { junit: join(reportDir('functional'), 'junit.xml') },
      }),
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
