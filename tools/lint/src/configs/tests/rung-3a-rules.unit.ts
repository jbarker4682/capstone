import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { ESLint } from 'eslint';
import { createESLintConfig } from '../create-eslint-config.ts';
import { PROJECT_DIR, SOURCE_SAMPLES } from './test-file-samples.unit.ts';

const lint = new ESLint({ cwd: PROJECT_DIR, overrideConfigFile: true, overrideConfig: createESLintConfig({ env: 'node' }) });

const [SOURCE_FILE = 'src/sample.ts'] = SOURCE_SAMPLES;
const ASSERTION_RULES = new Set(['@typescript-eslint/consistent-type-assertions', 'no-restricted-syntax']);
const DECLARATIONS = 'interface Shape {\n  size: number;\n}\ndeclare const value: unknown;\n';

async function ruleIds(code: string, filePath: string = SOURCE_FILE): Promise<string[]> {
  const [result] = await lint.lintText(code, { filePath });
  return (result?.messages ?? []).flatMap((message) => (message.ruleId === null ? [] : [message.ruleId]));
}

async function assertionFindings(expression: string): Promise<number> {
  const ids = await ruleIds(`${DECLARATIONS}export const result = ${expression};\n`);
  return ids.filter((id) => ASSERTION_RULES.has(id)).length;
}

describe('Rung 3a built-in rules in lint (spec 016 T012)', () => {
  test('an inline disable comment does not switch a rule off', async () => {
    const ids = await ruleIds('declare const ready: boolean;\n// eslint-disable-next-line curly\nif (ready) console.log(ready);\n');
    assert.ok(ids.includes('curly'), ids.join(', '));
  });

  test('inline configuration is off and unused disable directives are errors', async () => {
    const config = await lint.calculateConfigForFile(SOURCE_FILE);
    assert.equal(config?.linterOptions?.noInlineConfig, true);
    assert.equal(config?.linterOptions?.reportUnusedDisableDirectives, 2);
  });

  test('every if, else and loop body needs braces', async () => {
    assert.ok((await ruleIds('declare const ready: boolean;\nif (ready) console.log(ready);\n')).includes('curly'));
    assert.ok((await ruleIds('declare const items: number[];\nfor (const item of items) console.log(item);\n')).includes('curly'));
    assert.equal((await ruleIds('declare const ready: boolean;\nif (ready) {\n  console.log(ready);\n}\n')).includes('curly'), false);
  });

  test('a default export fails in source', async () => {
    assert.ok((await ruleIds('export default 1;\n')).includes('import-x/no-default-export'));
  });

  test('tool config modules and Playwright globalSetup modules may export default', async () => {
    for (const file of ['vite.config.ts', 'eslint.config.js', 'prettier.config.mjs', 'e2e/global-setup.ts']) {
      assert.equal((await ruleIds('export default 1;\n', file)).includes('import-x/no-default-export'), false, file);
    }
  });

  test('every type assertion other than as const fails', async () => {
    for (const expression of ['value as Shape', '{ size: 1 } as Shape', '<Shape>value', 'value as unknown as Shape']) {
      assert.ok((await assertionFindings(expression)) > 0, expression);
    }
  });

  test('as const and satisfies pass', async () => {
    for (const expression of ["['first', 'second'] as const", '{ size: 1 } satisfies Shape']) {
      assert.equal(await assertionFindings(expression), 0, expression);
    }
  });
});
