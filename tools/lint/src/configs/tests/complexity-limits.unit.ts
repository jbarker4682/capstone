import assert from 'node:assert/strict';
import { matchesGlob } from 'node:path';
import { describe, test } from 'node:test';
import { ESLint, type Linter } from 'eslint';
import { COMPLEXITY_LIMITS } from '../complexity-limits.ts';
import { createESLintConfig } from '../create-eslint-config.ts';
import { TEST_FILES } from '../test-files.ts';
import { CONFIG_AND_BIN_SAMPLES, PROJECT_DIR, SOURCE_SAMPLES, TEST_FILE_SAMPLES } from './test-file-samples.unit.ts';

const lint = new ESLint({ cwd: PROJECT_DIR, overrideConfigFile: true, overrideConfig: createESLintConfig({ env: 'node' }) });

async function rulesFor(file: string): Promise<Partial<Linter.RulesRecord>> {
  const config: Linter.Config | undefined = await lint.calculateConfigForFile(file);
  return config?.rules ?? {};
}

describe('complexity limits in lint (#255)', () => {
  test('every test-file pattern has a sample', () => {
    for (const pattern of TEST_FILES) {
      assert.ok(TEST_FILE_SAMPLES.some((file) => matchesGlob(file, pattern)), `${pattern} has no sample`);
    }
  });

  test('production and tooling code gets each limit as an error', async () => {
    for (const file of [...SOURCE_SAMPLES, ...CONFIG_AND_BIN_SAMPLES]) {
      const rules = await rulesFor(file);
      for (const [rule, max] of Object.entries(COMPLEXITY_LIMITS)) assert.deepEqual(rules[rule], [2, max], `${file}: ${rule}`);
    }
  });

  test('test files keep the rules they had', async () => {
    for (const file of TEST_FILE_SAMPLES) {
      const rules = await rulesFor(file);
      for (const rule of Object.keys(COMPLEXITY_LIMITS)) assert.equal(rules[rule], undefined, `${file}: ${rule}`);
    }
  });
});
