import { fileURLToPath } from 'node:url';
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
      setupFiles: [fileURLToPath(import.meta.resolve('vi-axe/extend-expect'))],
    },
  });
  return options.overrides ? mergeConfig(defaults, options.overrides) : defaults;
}
