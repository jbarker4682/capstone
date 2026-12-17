import { bindingsFor, stateBindingOf } from '../../index.ts';
import { make, NAMES, propertyOf, SEEDS } from '../../zod-schemas/tests/mocks/a2ui-responses.mock.ts';

describe.each(SEEDS)('stateBindingOf (seed %i)', (seed) => {
  it.each(NAMES)('reads the state binding of a %s at the property its entry declares, if any', (name) => {
    const component = make(name, seed);
    const state = bindingsFor(name).state;
    expect(stateBindingOf(component)).toEqual(state === undefined ? undefined : propertyOf(component, state));
  });
});
