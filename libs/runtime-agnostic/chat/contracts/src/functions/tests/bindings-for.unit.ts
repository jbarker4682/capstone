import { A2UI_REGISTRY, bindingsFor, extractA2UIBindings } from '../../index.ts';
import { NAMES } from '../../zod-schemas/tests/mocks/a2ui-responses.mock.ts';

describe('bindingsFor', () => {
  it.each(NAMES)("gives a %s the structural properties of its own entry", (name) => {
    expect(bindingsFor(name)).toEqual(extractA2UIBindings(A2UI_REGISTRY[name]));
  });
});
