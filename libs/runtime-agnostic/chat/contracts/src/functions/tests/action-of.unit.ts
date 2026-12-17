import { actionOf, bindingsFor } from '../../index.ts';
import { make, NAMES, propertyOf, SEEDS } from '../../zod-schemas/tests/mocks/a2ui-responses.mock.ts';

describe.each(SEEDS)('actionOf (seed %i)', (seed) => {
  it.each(NAMES)('reads the action of a %s at the property its entry declares, if any', (name) => {
    const component = make(name, seed);
    const action = bindingsFor(name).action;
    expect(actionOf(component)).toEqual(action === undefined ? undefined : propertyOf(component, action));
  });
});
