import type { Linter } from 'eslint';
import { defineConfig } from 'eslint/config';
import tseslint from 'typescript-eslint';
import { TEST_FILES } from './test-files.ts';
import type { LintConfig } from './types.ts';

// TypeScript files no tsconfig.lib.json includes by design (configs, declarations, build output): excluded so
// ESLint's typed parser only runs on production and tooling source
export const NOT_TYPED = ['**/*.config.ts', '**/*.d.ts', 'bin/**', 'dist/**', '.out-tsc/**'];

// typescript-eslint's own list of its type-aware rules: the config that turns every one of them off
const TYPE_AWARE = new Set(Object.keys(tseslint.configs.disableTypeChecked.rules ?? {}));

const SEVERITIES: readonly unknown[] = [0, 1, 2, 'off', 'warn', 'error'];

// typescript-eslint declares a config's rules only as `object` (compatibility-types.d.ts), so each entry is checked
function isRuleConfig(value: unknown): value is Linter.RuleEntry {
  return SEVERITIES.includes(Array.isArray(value) ? value[0] : value);
}

// recommendedTypeCheckedOnly also carries typescript-eslint's eslint-recommended block, which turns on core rules lint
// already runs (no-var, prefer-const ...): only its type-aware rules are taken (owner, 2026-11-19)
function typeAwareRules(): Linter.RulesRecord {
  const rules: Linter.RulesRecord = {};
  for (const config of tseslint.configs.recommendedTypeCheckedOnly) {
    const entries: [string, unknown][] = Object.entries(config.rules ?? {});
    for (const [rule, entry] of entries) {
      if (!TYPE_AWARE.has(rule)) {
        continue;
      }
      if (!isRuleConfig(entry)) {
        throw new Error(`tools-lint: typescript-eslint's ${rule} has no severity`);
      }
      rules[rule] = entry;
    }
  }
  // Catch deprecated third-party components, props, and types during typecheck whenever dependencies advance
  rules['@typescript-eslint/no-deprecated'] = 'error';
  // A switch over a union names every member, so a new member fails typecheck instead of falling into default
  // (spec 016 T012; data-conversion switches, standing rules)
  rules['@typescript-eslint/switch-exhaustiveness-check'] = [
    'error',
    { allowDefaultCaseForExhaustiveSwitch: true, considerDefaultExhaustiveForUnions: false },
  ];
  return rules;
}

/**
 * The type-aware rules (typescript-eslint's recommendedTypeCheckedOnly) on a project's production and tooling code,
 * run inside its typecheck target by `eslint-typed` (owner, 2026-11-19, #255; amended by ADR 0105). Type information
 * comes from `./tsconfig.lib.json` (the check config `typecheck` compiles), because typescript-eslint's project
 * service always loads the nearest `tsconfig.json`, which is now the editor config. `tsconfigRootDir` is the project
 * folder, since typescript-eslint's default is the folder of the config file, which is this tool's. typescript-eslint's
 * base config brings only its parser and plugin.
 */
export function createTypedConfig(cwd: string = process.cwd()): LintConfig[] {
  return defineConfig(
    { ignores: [...TEST_FILES, ...NOT_TYPED] },
    {
      files: ['**/*.{ts,tsx}'],
      extends: [tseslint.configs.base],
      languageOptions: { parserOptions: { project: './tsconfig.lib.json', tsconfigRootDir: cwd } },
      rules: typeAwareRules(),
    },
  );
}
