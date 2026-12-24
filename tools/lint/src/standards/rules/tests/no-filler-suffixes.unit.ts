import { NO_FILLER_SUFFIXES } from '../no-filler-suffixes.ts';
import { ruleTester } from './rule-tester.ts';

// The suffixes of spec 016 contracts/enforcement-matrix.md section 3.4, a published contract
const FILLERS = ['Entry', 'Data', 'Info', 'Helper', 'Manager', 'Util', 'Spec', 'Parts'];

ruleTester.run('capstone/no-filler-suffixes', NO_FILLER_SUFFIXES, {
  valid: [
    'interface MenuButtonItem { readonly label: string }',
    'interface LanguageModel { readonly id: string }',
    'type DefaultLanguageModel = { readonly id: string };',
    'interface ModelClient { readonly id: string }',
    "const AI_MODEL = 'sample';",
    "const DEFAULT_LANGUAGE_MODEL = 'sample';",
    'function DataTable() { return null; }',
    'function readLanguageModels() { return []; }',
    { code: 'type CardComponent = { readonly id: string };', filename: 'src/Card.tsx' },
    'function build() { const localData = 1; return localData; }',
  ],
  invalid: [
    ...FILLERS.map((suffix) => ({ code: `interface Sample${suffix} { readonly id: string }`, errors: [{ messageId: 'filler' }] })),
    ...FILLERS.map((suffix) => ({ code: `const SAMPLE_${suffix.toUpperCase()} = 1;`, errors: [{ messageId: 'filler' }] })),
    // A filler word alone, as the PascalCase cases above are (Wave 2 BOM N3)
    ...FILLERS.map((suffix) => ({ code: `const ${suffix.toUpperCase()} = 1;`, errors: [{ messageId: 'filler' }] })),
    { code: 'class SampleManager {}', errors: [{ messageId: 'filler' }] },
    { code: 'function readSupportedModel() { return 1; }', errors: [{ messageId: 'model' }] },
    { code: 'type Model = { readonly id: string };', errors: [{ messageId: 'model' }] },
    { code: "const PROVIDER_MODEL = 'sample';", errors: [{ messageId: 'model' }] },
    { code: 'type FormComponent = { readonly id: string };', filename: 'src/form.ts', errors: [{ messageId: 'component' }] },
  ],
});
