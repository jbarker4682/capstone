import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TEST_FILES } from '../../../configs/test-files.ts';
import { ROLE_FILES, TEST_FILE_SUFFIXES } from '../../constants.ts';
import { ROLE_LAYOUT_AND_FILENAME } from '../role-layout-and-filename.ts';
import { ruleTester } from './rule-tester.ts';

const ONE_VALUE = 'export const first = 1;';
const TWO_VALUES = 'export const first = 1; export const second = 2;';
const SUFFIXES = TEST_FILE_SUFFIXES.split('|');
const SUFFIX_GLOB = /^\*\*\/\*\.([a-z]+)\.\{ts,tsx,js,jsx\}$/;

// One list of test-file suffixes: the rules' TEST_FILE_SUFFIXES names the same suffixes as the TEST_FILES globs
test('TEST_FILE_SUFFIXES names the suffixes of the TEST_FILES globs', () => {
  const globbed = TEST_FILES.flatMap((glob) => SUFFIX_GLOB.exec(glob)?.[1] ?? []);
  assert.deepEqual([...globbed].sort(), [...SUFFIXES].sort());
});

ruleTester.run('capstone/role-layout-and-filename', ROLE_LAYOUT_AND_FILENAME, {
  valid: [
    { code: 'export function sampleThing() {}', filename: 'src/functions/sample-thing.ts' },
    { code: 'export const SAMPLE_LIMITS = {};', filename: 'src/sample-limits.ts' },
    // C10 (3): hyphens dropped and case ignored, so acronyms need no splitting
    { code: 'export function createESLintConfig() {}', filename: 'src/configs/create-eslint-config.ts' },
    { code: 'export interface A2UIFormResponse {} export const a2uiFormResponse = 1;', filename: 'src/a2ui-form-response.ts' },
    { code: 'export function CardView() { return null; }', filename: 'src/components/CardView.tsx' },
    { code: 'export function SearchIcon() { return null; }', filename: 'src/icons/SearchIcon.tsx' },
    { code: 'export function useSample() {}', filename: 'src/hooks/use-sample.tsx' },
    // C5 (a) and C10 (1): two exported values, or only types, leave no single primary export
    { code: TWO_VALUES, filename: 'src/anything.ts' },
    { code: 'export interface Sample {} export type Other = string;', filename: 'src/anything.ts' },
    { code: "export * from './first.ts';", filename: 'src/anything.ts' },
    // Role files, composition modules (C5 b), config files (C10 2) and files outside the judged sources
    ...[...ROLE_FILES].map((name) => ({
      code: ONE_VALUE,
      filename: `src/${name}`,
    })),
    { code: ONE_VALUE, filename: 'src/vendors/registry.ts' },
    { code: ONE_VALUE, filename: 'src/review-cli.ts' },
    { code: ONE_VALUE, filename: 'src/main.ts' },
    ...SUFFIXES.map((suffix) => ({ code: ONE_VALUE, filename: `src/sample.${suffix}.ts` })),
    { code: 'export default {};', filename: 'src/sample.config.ts' },
    { code: ONE_VALUE, filename: 'src/sample.config.ts' },
    { code: ONE_VALUE, filename: 'src/generated/systems/sample.ts' },
    { code: ONE_VALUE, filename: 'src/tests/support.ts' },
    { code: ONE_VALUE, filename: 'src/mocks/rows.mock.ts' },
    { code: ONE_VALUE, filename: 'src/ambient.d.ts' },
    { code: ONE_VALUE, filename: 'bin/run.ts' },
    // C5 (c): an option's configuration file keeps its role suffix
    { code: 'export const GROK_RESPONSES = {};', filename: 'src/vendors/x-ai/responses-adapter.ts' },
    { code: 'export const LOCAL_SECRETS = {};', filename: 'src/sources/local/local-source.ts' },
    // Check 4 counts values only, and leaves tests of functions/ files alone
    { code: 'export interface Sample {} export function sampleThing() {}', filename: 'src/functions/sample-thing.ts' },
    { code: TWO_VALUES, filename: 'src/functions/tests/sample-thing.unit.ts' },
    { code: TWO_VALUES, filename: 'src/functions/index.ts' },
  ],
  invalid: [
    { code: ONE_VALUE, filename: 'src/classes/first.ts', errors: [{ messageId: 'classes' }] },
    { code: '', filename: 'src/mocks/rows.unit.ts', errors: [{ messageId: 'unitInMocks' }] },
    { code: '', filename: 'src/tests/index.unit.ts', errors: [{ messageId: 'barrelTest' }] },
    { code: '', filename: 'src/index.test.tsx', errors: [{ messageId: 'barrelTest' }] },
    { code: TWO_VALUES, filename: 'src/functions/first.ts', errors: [{ messageId: 'oneFunction' }] },
    { code: 'export function sampleThing() {}', filename: 'src/sample_thing.ts', errors: [{ messageId: 'fileName' }] },
    { code: 'export function sampleThing() {}', filename: 'src/other-thing.ts', errors: [{ messageId: 'fileName' }] },
    { code: 'export function CardView() { return null; }', filename: 'src/components/card-view.tsx', errors: [{ messageId: 'fileName' }] },
    { code: 'export function CardView() { return null; }', filename: 'src/components/Card.tsx', errors: [{ messageId: 'fileName' }] },
    // C5 (c) needs both the role suffix and an UPPER_CASE configuration object
    { code: 'export function createAdapter() {}', filename: 'src/vendors/x-ai/responses-adapter.ts', errors: [{ messageId: 'fileName' }] },
    // C5 (d), owner decision: enclosing folder names are not dropped from the export's name
    { code: 'export function consultRun() {}', filename: 'src/consult/run.ts', errors: [{ messageId: 'fileName' }] },
  ],
});
