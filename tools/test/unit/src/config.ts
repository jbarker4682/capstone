import { defineConfig, type ViteUserConfig } from 'vitest/config';

export interface UnitTestConfigOptions {
  environment?: 'node' | 'dom';
  overrides?: ViteUserConfig;
}

export function createUnitTestConfig(): ViteUserConfig {
  return defineConfig({
    test: {
      globals: true,
      include: ['src/**/*.unit.{ts,tsx}', 'tests/unit/**/*.{ts,tsx}'],
      environment: 'node',
      watch: false,
    },
  });
}
