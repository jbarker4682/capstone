import { UPPER_CASE_CONSTANTS } from '../upper-case-constants.ts';
import { ruleTester } from './rule-tester.ts';

const UPPER_CASE = [{ messageId: 'upperCase' }];

ruleTester.run('capstone/upper-case-constants', UPPER_CASE_CONSTANTS, {
  valid: [
    "export const SAMPLE_NAME = 'value';",
    'const SAMPLE_LIMITS = { first: 1 } as const;',
    'const createSample = () => 1;',
    'const sample = makeSample();',
    'const sheet = styleSheet({ color: "red" });',
    'const SampleContext = createContext(null);',
    'const label = `value ${render()}`;',
    'function build() { const local = { first: 1 }; return local; }',
    'const { first } = { first: 1 };',
    'let counter = 0;',
  ],
  invalid: [
    { code: "export const sampleName = 'value';", errors: UPPER_CASE },
    { code: 'const pattern = /sample/;', errors: UPPER_CASE },
    { code: 'const limits = { first: 1 } as const;', errors: UPPER_CASE },
    { code: 'const registry = { first: 1 } satisfies Record<string, number>;', errors: UPPER_CASE },
    { code: "const names = ['first'];", errors: UPPER_CASE },
    { code: 'const cache = new Map();', errors: UPPER_CASE },
    { code: 'const frozen = Object.freeze({ first: 1 });', errors: UPPER_CASE },
    { code: 'const label = `value ${name}`;', errors: UPPER_CASE },
  ],
});
