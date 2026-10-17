import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isCI, reportDir } from 'tools-test-common/reports';
import { defineConfig, mergeConfig, type ViteUserConfig } from 'vitest/config';

export interface UnitTestConfigOptions {
  environment?: 'node' | 'dom';
  overrides?: ViteUserConfig;
}

const ENVIRONMENTS = { node: 'node', dom: 'jsdom' } as const;

export function createUnitTestConfig(options: UnitTestConfigOptions = {}): ViteUserConfig {
  const defaults = defineConfig({
    test: {
      globals: true,
      include: ['src/**/*.unit.{ts,tsx}', 'tests/unit/**/*.{ts,tsx}'],
      environment: ENVIRONMENTS[options.environment ?? 'node'],
      watch: false,
      setupFiles: [fileURLToPath(new URL('../shared/setup.ts', import.meta.url))],
      ...(isCI() && { reporters: ['default', 'junit'], outputFile: { junit: join(reportDir('unit'), 'junit.xml') } }),
    },
  });
  return options.overrides ? mergeConfig(defaults, options.overrides) : defaults;
}
