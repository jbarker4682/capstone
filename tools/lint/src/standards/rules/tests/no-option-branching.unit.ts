import { randomUUID } from 'node:crypto';
import { TEST_FILE_SUFFIXES } from '../../constants.ts';
import { NO_OPTION_BRANCHING } from '../no-option-branching.ts';
import { ruleTester } from './rule-tester.ts';

// A generated option name: the rule judges the comparison, never which option it names
const OPTION = `option-${randomUUID().slice(0, 8)}`;
const BRANCH = [{ messageId: 'branch' }];
const OPTION_IMPORT = [{ messageId: 'optionImport' }];
const GENERIC = 'src/chat/send.ts';

ruleTester.run('capstone/no-option-branching', NO_OPTION_BRANCHING, {
  valid: [
    // Inside a concrete option, and in composition modules
    ...['providers', 'accounts', 'sources', 'vendors', 'auth'].map((kind) => ({
      code: `if (provider === '${OPTION}') {}`,
      filename: `src/${kind}/${OPTION}/client.ts`,
    })),
    { code: `if (source === '${OPTION}') {}`, filename: 'src/generated/systems/sample.ts' },
    // An auth option may import the shared code beside it, as a vendor may
    { code: "import { cookieValue } from '../cookie-value.ts';", filename: `src/auth/${OPTION}/session.ts` },
    { code: `if (provider === '${OPTION}') {}`, filename: 'src/cli.ts' },
    { code: `if (provider === '${OPTION}') {}`, filename: 'src/main.ts' },
    { code: `if (vendor === '${OPTION}') {}`, filename: 'src/vendors/registry.ts' },
    { code: `if (vendor === '${OPTION}') {}`, filename: 'src/review-cli.ts' },
    {
      code: `export const SAMPLE_OPTIONS = { first: 1 } satisfies Record<string, number>; if (provider === '${OPTION}') {}`,
      filename: GENERIC,
    },
    {
      code: `import { first } from './accounts/${OPTION}/first.ts'; export const SAMPLE_OPTIONS = { first } as const satisfies Readonly<Record<string, number>>;`,
      filename: GENERIC,
    },
    // A test of a composition module binds the concrete options it registers, whatever its test suffix
    ...TEST_FILE_SUFFIXES.split('|').map((suffix) => ({
      code: `import { first } from '../providers/${OPTION}/first.ts';`,
      filename: `src/tests/cli.${suffix}.ts`,
    })),
    { code: `import { first } from '../providers/${OPTION}/first.ts';`, filename: 'src/tests/main.unit.ts' },
    { code: `import { first } from '../../providers/${OPTION}/first.ts';`, filename: 'src/vendors/tests/registry.unit.ts' },
    // Outside src, comparisons of other names, and comparisons with no string literal
    { code: `if (provider === '${OPTION}') {}`, filename: 'bin/run.ts' },
    { code: `if (role === '${OPTION}') {}`, filename: GENERIC },
    { code: 'if (provider === other) {}', filename: GENERIC },
    { code: 'switch (message.role) { case "user": break; }', filename: GENERIC },
    // C6: a vendor's own files may import their siblings, and shared role folders are not options
    { code: "import { ask } from './ask.ts';", filename: `src/vendors/${OPTION}/adapter.ts` },
    { code: "import { ask } from '../functions/ask.ts';", filename: 'src/vendors/registry.ts' },
    { code: "import { ask } from './vendors/functions/ask.ts';", filename: GENERIC },
  ],
  invalid: [
    { code: `if (provider === '${OPTION}') {}`, filename: GENERIC, errors: BRANCH },
    { code: `if ('${OPTION}' !== settings.AI_PROVIDER) {}`, filename: GENERIC, errors: BRANCH },
    { code: `if (env['SECRET_SOURCE'] === '${OPTION}') {}`, filename: GENERIC, errors: BRANCH },
    { code: `const pick = harnessName === '${OPTION}';`, filename: GENERIC, errors: BRANCH },
    { code: `switch (strategy) { case '${OPTION}': break; case 'other': break; }`, filename: GENERIC, errors: [...BRANCH, ...BRANCH] },
    // C6: shared vendor code compares a vendor selector, and generic code imports a concrete option
    { code: `if (vendor === '${OPTION}') {}`, filename: 'src/vendors/functions/ask.ts', errors: BRANCH },
    { code: `import { client } from './providers/${OPTION}/client.ts';`, filename: GENERIC, errors: OPTION_IMPORT },
    { code: `import { client } from '../vendors/${OPTION}';`, filename: 'src/vendors/functions/ask.ts', errors: OPTION_IMPORT },
    { code: `import { signIn } from '../auth/${OPTION}/sign-in.ts';`, filename: GENERIC, errors: OPTION_IMPORT },
    // Code beside the auth options picks no option by name and imports none: only a composition module may
    { code: `if (strategy === '${OPTION}') {}`, filename: 'src/auth/select-auth.ts', errors: BRANCH },
    { code: `import { signIn } from './${OPTION}/sign-in.ts';`, filename: 'src/auth/select-auth.ts', errors: OPTION_IMPORT },
    // A registry needs `satisfies Record<...>`, and a test of generic code is generic
    { code: `import { first } from './accounts/${OPTION}/first.ts'; export const SAMPLE_OPTIONS = { first } as const;`, filename: GENERIC, errors: OPTION_IMPORT },
    { code: `import { first } from '../providers/${OPTION}/first.ts';`, filename: 'src/tests/send.unit.ts', errors: OPTION_IMPORT },
  ],
});
