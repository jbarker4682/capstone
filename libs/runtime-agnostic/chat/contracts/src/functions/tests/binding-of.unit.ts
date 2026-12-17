import { bindingOf, bindingsFor } from '../../index.ts';
import { make, NAMES, propertyOf, SEEDS } from '../../zod-schemas/tests/mocks/a2ui-responses.mock.ts';

describe.each(SEEDS)('bindingOf (seed %i)', (seed) => {
  it.each(NAMES)('reads each binding of a %s at the property its entry declares', (name) => {
    const component = make(name, seed);
    for (const binding of bindingsFor(name).bindings) {
      expect(bindingOf(component, binding)).toEqual(propertyOf(component, binding));
    }
  });

  it.each(NAMES)('reads no binding of a %s at a property that is not one', (name) => {
    const component = make(name, seed);
    const others = Object.keys(component).filter((key) => !bindingsFor(name).bindings.includes(key));
    for (const key of others) {
      expect(bindingOf(component, key), key).toBeUndefined();
    }
  });
});
