import { INTERFACE_HYGIENE } from '../interface-hygiene.ts';
import { ruleTester } from './rule-tester.ts';

const PROPERTY = { messageId: 'readonlyProperty' };
const COLLECTION = { messageId: 'readonlyCollection' };

ruleTester.run('capstone/interface-hygiene', INTERFACE_HYGIENE, {
  valid: [
    'interface Sample { readonly id: string; readonly names: readonly string[]; readonly pair: readonly [string, number] }',
    'interface Sample { readonly names: ReadonlyArray<string>; readonly ids?: readonly string[] | undefined }',
    'type Sample = { readonly id: string };',
    "type Sample = Pick<Other, 'id'>;",
    'interface Sample { read(): void }',
    'type Sample = string[];',
  ],
  invalid: [
    { code: 'interface Sample { id: string }', output: 'interface Sample { readonly id: string }', errors: [PROPERTY] },
    { code: 'type Sample = { names: string[] };', output: 'type Sample = { readonly names: readonly string[] };', errors: [PROPERTY, COLLECTION] },
    {
      code: 'interface Sample { readonly pair: [string, number] }',
      output: 'interface Sample { readonly pair: readonly [string, number] }',
      errors: [COLLECTION],
    },
    {
      code: 'interface Sample { readonly ids: string[] | undefined }',
      output: 'interface Sample { readonly ids: readonly string[] | undefined }',
      errors: [COLLECTION],
    },
    { code: 'interface Sample { ids?: string[] }', output: 'interface Sample { readonly ids?: readonly string[] }', errors: [PROPERTY, COLLECTION] },
  ],
});
