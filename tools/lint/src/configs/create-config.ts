// ESLint's JavaScript ruleset
import js from '@eslint/js';

// TypeScript parser and ruleset
import tseslint from 'typescript-eslint';

import { defineConfig } from 'eslint/config';

// declares global variables that exist per JS environment (e.g. window, document, etc... for browser)
import globals from 'globals';

import type { LintOptions, LintConfig } from './types';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// Module boundaries between projects (Nx) and import cycles between files (import-x), spec 009 research R3
import { readCachedProjectGraph } from '@nx/devkit';
import nxPlugin from '@nx/eslint-plugin';

import type { ESLint, Linter } from 'eslint';
import jsxA11y from 'eslint-plugin-jsx-a11y';
import importX, { createNodeResolver } from 'eslint-plugin-import-x';

import { assertTags, depConstraints, type FileSet, type TaggedProject } from '../boundaries/constraints.ts';
import { complexityRules } from './complexity-limits.ts';
import { TEST_FILES } from './test-files.ts';

// The runtime:* tag is the one declaration of where a project runs (ADR 0030); agnostic code may use only
// what Node and browsers both provide
const RUNTIME_GLOBALS = {
  browser: globals.browser,
  node: globals.node,
  agnostic: globals['shared-node-browser'],
};

type Runtime = keyof typeof RUNTIME_GLOBALS;

function isRuntime(value: string): value is Runtime {
  return Object.hasOwn(RUNTIME_GLOBALS, value);
}

// ESLint loads the config from the project folder (Nx runs `eslint .` there), so cwd's package.json is the project
function projectRuntime(cwd: string): Runtime {
  const manifest = JSON.parse(readFileSync(join(cwd, 'package.json'), 'utf8')) as { name?: string; nx?: { tags?: string[] } };
  const runtime = manifest.nx?.tags?.find((tag) => tag.startsWith('runtime:'))?.slice('runtime:'.length);
  if (runtime === undefined || !isRuntime(runtime)) {
    throw new Error(
      `tools-lint: ${manifest.name ?? cwd} needs a runtime tag (runtime:browser, runtime:node, or runtime:agnostic) in package.json nx.tags`,
    );
  }
  return runtime;
}

// typescript-eslint turns no-undef off for TypeScript (the compiler checks names, but every project's types
// include both Node and the DOM), so the other hosts' globals are forbidden by name instead
function foreignGlobals(runtime: Runtime): { name: string; message: string }[] {
  const allowed = new Set(Object.keys(RUNTIME_GLOBALS[runtime]));
  const all = new Set([...Object.keys(globals.browser), ...Object.keys(globals.node)]);
  return [...all]
    .filter((name) => !allowed.has(name))
    .sort((left, right) => left.localeCompare(right))
    .map((name) => ({ name, message: `${name} is not available in runtime:${runtime} code (ADR 0030)` }));
}

// @nx/eslint-plugin types its legacy configs with string severities, which ESLint 10's Plugin type rejects;
// the plugin itself is a valid flat-config plugin, so narrow it on its rules instead of casting
function isPlugin(value: unknown): value is ESLint.Plugin {
  return typeof value === 'object' && value !== null && typeof (value as { rules?: unknown }).rules === 'object';
}

function asPlugin(value: unknown): ESLint.Plugin {
  if (!isPlugin(value)) throw new Error('tools-lint: @nx/eslint-plugin exports no rules');
  return value;
}

const nx = asPlugin(nxPlugin);

// The boundary rule reads the same cached graph; `nx run <project>:lint` builds it first. A plain ESLint run
// without one gets no scope constraints, and the Nx rule itself skips with a warning (research R3)
function workspaceProjects(): TaggedProject[] | undefined {
  try {
    return Object.values(readCachedProjectGraph().nodes).map((node) => ({ name: node.name, tags: node.data.tags ?? [] }));
  } catch {
    return undefined;
  }
}

const EXTENSIONS = ['.ts', '.tsx', '.js', '.jsx'];
// Runtime source: what ships; tests and configs inside src/ are not runtime source
const RUNTIME_SOURCE = { files: ['src/**/*.{js,jsx,ts,tsx}'], ignores: ['**/*.unit.{js,jsx,ts,tsx}', '**/tests/**'] };

function boundaries(projects: TaggedProject[] | undefined): LintConfig[] {
  if (projects !== undefined) assertTags(projects);
  const rule = (files: FileSet): Linter.RuleEntry => ['error', { allow: [], depConstraints: depConstraints(projects ?? [], files) }];
  return [
    // Configs, tests, bins: the rules plus tool interfaces
    { plugins: { '@nx': nx }, rules: { '@nx/enforce-module-boundaries': rule('files') } },
    { ...RUNTIME_SOURCE, rules: { '@nx/enforce-module-boundaries': rule('source') } },
    // Samples built by their parent, not projects (owner, 2026-10-25)
    { files: ['fixtures/**'], rules: { '@nx/enforce-module-boundaries': 'off' } },
    {
      plugins: { 'import-x': importX },
      settings: {
        'import-x/extensions': EXTENSIONS,
        'import-x/resolver-next': [createNodeResolver({ extensions: EXTENSIONS })],
      },
      // Without ignoreExternal the rule walks node_modules: about 5.4 s per project instead of 0.1 s (spike T001 a)
      rules: { 'import-x/no-cycle': ['error', { ignoreExternal: true }] },
    },
  ];
}

export function createESLintConfig(opts: LintOptions = {}): LintConfig[] {
  const runtime = opts.env ?? projectRuntime(process.cwd());
  const env = RUNTIME_GLOBALS[runtime];
  const { ignores, overrides, jsxA11y: a11yLevel } = opts;
  return defineConfig(
    js.configs.recommended,
    tseslint.configs.recommended,
    {
      // A "_" prefix marks any intentionally unused name: a parameter a callback's signature requires
      // or that is skipped to reach a later one, a field taken out of an object to copy the rest, or
      // an ignored array element or caught error
      rules: {
        '@typescript-eslint/no-unused-vars': [
          'error',
          {
            args: 'after-used',
            argsIgnorePattern: '^_',
            varsIgnorePattern: '^_',
            destructuredArrayIgnorePattern: '^_',
            caughtErrorsIgnorePattern: '^_',
          },
        ],
      },
    },
    { languageOptions: { globals: env } },
    // Production and tooling code only: tests keep today's rules (owner, 2026-11-19, #255)
    { ignores: TEST_FILES, rules: complexityRules() },
    // Only runtime source: configs and tests run in Node whatever the project's runtime
    { ...RUNTIME_SOURCE, rules: { 'no-restricted-globals': ['error', ...foreignGlobals(runtime)] } },
    ...boundaries(workspaceProjects()),
    { ignores: ['dist/**', 'coverage/**', '.out-tsc/**', ...(ignores ?? [])] },
    ...(a11yLevel
      ? [
          { files: ['**/*.{jsx,tsx}'], ...jsxA11y.flatConfigs[a11yLevel] },
          {
            files: ['**/*.{jsx,tsx}'],
            rules: {
              'jsx-a11y/no-noninteractive-tabindex': [
                'error',
                { tags: [], roles: ['tabpanel', 'region'], allowExpressionValues: true },
              ],
            },
          } satisfies Linter.Config
        ]
      : []
    ),
    ...(overrides ?? []),
  ) as LintConfig[];
}