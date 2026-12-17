import { randomSource } from 'tools-test-isolated/generate';
import { z } from 'zod';
import { childList, componentAction, dataBinding, extractA2UIBindings, jsonPointer, stateBinding } from '../../index.ts';
import { freshKeys, SEEDS } from '../../zod-schemas/tests/mocks/a2ui-responses.mock.ts';

describe.each(SEEDS)('extractA2UIBindings (seed %i)', (seed) => {
  const fresh = freshKeys(randomSource(seed));

  it('finds the structural properties by the schemas they use, under any property names', () => {
    const firstBinding = fresh();
    const lookalike = fresh();
    const state = fresh();
    const children = fresh();
    const other = fresh();
    const action = fresh();
    const lastBinding = fresh();
    const schema = z.strictObject({
      [firstBinding]: dataBinding,
      // The same shape as a binding, but not the binding schema, so not a binding
      [lookalike]: z.strictObject({ path: jsonPointer }),
      [state]: stateBinding,
      [children]: childList,
      [other]: z.string(),
      [action]: componentAction,
      [lastBinding]: dataBinding,
    });
    expect(extractA2UIBindings({ schema })).toEqual({ bindings: [firstBinding, state, lastBinding], state, children, action });
  });

  it('finds none in an entry that uses none of the structural schemas', () => {
    const schema = z.strictObject({ [fresh()]: z.strictObject({ path: jsonPointer }), [fresh()]: z.array(z.string()) });
    expect(extractA2UIBindings({ schema })).toEqual({ bindings: [], state: undefined, children: undefined, action: undefined });
  });
});
