import { describe, it } from 'node:test';
import { RuleTester } from 'eslint';
import tseslint from 'typescript-eslint';

// ESLint's RuleTester runs each case through the describe and it it is given (mocha's globals by default), so the
// rule suites run under node:test like the rest of tools-lint's tests; typescript-eslint's parser reads TypeScript
RuleTester.describe = describe;
RuleTester.it = it;
RuleTester.itOnly = it.only;

export const ruleTester = new RuleTester({ languageOptions: { parser: tseslint.parser } });
