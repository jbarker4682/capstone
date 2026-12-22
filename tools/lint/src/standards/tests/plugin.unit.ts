import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { ESLint, type Linter } from 'eslint';
import { createESLintConfig } from '../../configs/create-eslint-config.ts';
import { PROJECT_DIR, SOURCE_SAMPLES, TEST_FILE_SAMPLES } from '../../configs/tests/test-file-samples.unit.ts';
import { CAPSTONE_PLUGIN } from '../plugin.ts';

// ESLint reports a computed rule entry's severity as a number: 2 is 'error'
const ERROR_SEVERITY = 2;
const RULE_IDS = Object.keys(CAPSTONE_PLUGIN.rules).map((name) => `capstone/${name}`);
const ENVS = ['node', 'browser'] as const;
const TYPESCRIPT_FILE = /\.tsx?$/;

describe('capstone rules in lint (spec 016 T017)', () => {
  for (const env of ENVS) {
    test(`every capstone rule is an error in source and test files (env ${env})`, async () => {
      const lint = new ESLint({ cwd: PROJECT_DIR, overrideConfigFile: true, overrideConfig: createESLintConfig({ env }) });
      for (const file of [...SOURCE_SAMPLES, ...TEST_FILE_SAMPLES].filter((sample) => TYPESCRIPT_FILE.test(sample))) {
        const config: Linter.Config | undefined = await lint.calculateConfigForFile(file);
        for (const id of RULE_IDS) {
          const entry = config?.rules?.[id];
          assert.deepEqual([file, id, Array.isArray(entry) ? entry[0] : entry], [file, id, ERROR_SEVERITY]);
        }
      }
    });
  }
});
