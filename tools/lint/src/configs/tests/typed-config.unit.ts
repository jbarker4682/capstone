import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, matchesGlob } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { ESLint, type Linter } from 'eslint';
import tseslint from 'typescript-eslint';
import { createESLintConfig } from '../create-eslint-config.ts';
import { createTypedConfig, NOT_TYPED } from '../typed-config.ts';
import { CONFIG_AND_BIN_SAMPLES, PROJECT_DIR, SOURCE_SAMPLES, TEST_FILE_SAMPLES, UNTYPED_SAMPLES } from './test-file-samples.unit.ts';

// typescript-eslint's own list of its type-aware rules: the config that turns every one of them off
const TYPE_AWARE = new Set(Object.keys(tseslint.configs.disableTypeChecked.rules ?? {}));

// A TypeScript file's resolved config: Linter.Config types languageOptions generically (@eslint/core's
// Record<string, unknown>); for the JavaScript language ESLint declares them as Linter.LanguageOptions, with parserOptions
interface ScriptConfig extends Linter.Config {
  readonly languageOptions?: Linter.LanguageOptions;
}

const cwd = PROJECT_DIR;
const typed = new ESLint({ cwd, overrideConfigFile: true, overrideConfig: createTypedConfig(cwd) });
const lint = new ESLint({ cwd, overrideConfigFile: true, overrideConfig: createESLintConfig({ env: 'node' }) });

function enabled(config: Linter.Config | undefined): string[] {
  return Object.entries(config?.rules ?? {})
    .filter(([, entry]) => {
      const severity = Array.isArray(entry) ? entry[0] : entry;
      return severity !== undefined && severity !== 0 && severity !== 'off';
    })
    .map(([rule]) => rule);
}

describe('type-aware rules inside typecheck (#255)', () => {
  test('production and tooling source gets type information from tsconfig.lib.json', async () => {
    for (const file of SOURCE_SAMPLES) {
      const config: ScriptConfig | undefined = await typed.calculateConfigForFile(file);
      assert.equal(config?.languageOptions?.parserOptions?.project, './tsconfig.lib.json', file);
      assert.equal(config?.languageOptions?.parserOptions?.projectService, undefined, file);
      assert.equal(config?.languageOptions?.parserOptions?.tsconfigRootDir, cwd, file);
    }
  });

  test('only type-aware rules run there', async () => {
    for (const file of SOURCE_SAMPLES) {
      const rules = enabled(await typed.calculateConfigForFile(file));
      assert.ok(rules.length > 0, file);
      assert.ok(rules.includes('@typescript-eslint/no-deprecated'), file);
      assert.deepEqual(rules.filter((rule) => !TYPE_AWARE.has(rule)), [], file);
    }
  });

  test('lint runs none of them, so it needs no type information', async () => {
    for (const file of [...SOURCE_SAMPLES, ...CONFIG_AND_BIN_SAMPLES, ...TEST_FILE_SAMPLES]) {
      assert.deepEqual(enabled(await lint.calculateConfigForFile(file)).filter((rule) => TYPE_AWARE.has(rule)), [], file);
    }
  });

  test('every skipped-file pattern has a sample', () => {
    for (const pattern of NOT_TYPED) {
      assert.ok(UNTYPED_SAMPLES.some((file) => matchesGlob(file, pattern)), `${pattern} has no sample`);
    }
  });

  test('test files, configs, declarations, bins and build output are never type-checked', async () => {
    for (const file of [...TEST_FILE_SAMPLES, ...UNTYPED_SAMPLES]) {
      assert.equal(await typed.isPathIgnored(file), true, file);
    }
  });
});

describe('switch exhaustiveness in typecheck (spec 016 T012)', () => {
  const RULE = '@typescript-eslint/switch-exhaustiveness-check';
  const MEMBERS = ['first', 'second', 'third'];
  const UNION = MEMBERS.map((member) => `'${member}'`).join(' | ');
  // The samples are real files of a throwaway project: under CI=true typescript-eslint builds its program once from
  // disk (typescript-estree inferSingleRun), so text handed to lintText for another file would not be what it checks
  const SAMPLES = { partial: source(MEMBERS.slice(0, 1), true), exhaustive: source(MEMBERS, false), exhaustiveWithDefault: source(MEMBERS, true) };
  const sampleDir = mkdtempSync(join(tmpdir(), 'tools-lint-switch-'));
  const sampleLint = new ESLint({ cwd: sampleDir, overrideConfigFile: true, overrideConfig: createTypedConfig(sampleDir) });

  function source(cases: readonly string[], withDefault: boolean): string {
    const arms = cases.map((member) => `    case '${member}':\n      return 1;`);
    const fallback = withDefault ? ['    default:\n      return 0;'] : [];
    return [`export function pick(value: ${UNION}): number {`, '  switch (value) {', ...arms, ...fallback, '  }', '}', ''].join('\n');
  }

  async function findings(name: keyof typeof SAMPLES): Promise<number> {
    const [result] = await sampleLint.lintFiles([`src/${name}.ts`]);
    return (result?.messages ?? []).filter((message) => message.ruleId === RULE).length;
  }

  before(() => {
    mkdirSync(join(sampleDir, 'src'));
    writeFileSync(join(sampleDir, 'tsconfig.lib.json'), JSON.stringify({ compilerOptions: { strict: true, noEmit: true }, include: ['src/**/*.ts'] }));
    for (const [name, code] of Object.entries(SAMPLES)) {
      writeFileSync(join(sampleDir, 'src', `${name}.ts`), code);
    }
  });

  after(() => {
    rmSync(sampleDir, { recursive: true, force: true });
  });

  test('runs as an error that does not count default as covering a union', async () => {
    for (const file of SOURCE_SAMPLES) {
      const config: Linter.Config | undefined = await typed.calculateConfigForFile(file);
      assert.deepEqual(
        config?.rules?.[RULE],
        [2, { allowDefaultCaseForExhaustiveSwitch: true, considerDefaultExhaustiveForUnions: false }],
        file,
      );
    }
  });

  test('a union switch that leaves a member to default fails', async () => {
    assert.equal(await findings('partial'), 1);
  });

  test('a union switch that names every member passes, with or without default', async () => {
    assert.equal(await findings('exhaustive'), 0);
    assert.equal(await findings('exhaustiveWithDefault'), 0);
  });
});
