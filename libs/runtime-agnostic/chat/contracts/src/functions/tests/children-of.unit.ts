import { bindingsFor, childrenOf } from '../../index.ts';
import { make, NAMES, propertyOf, SEEDS } from '../../zod-schemas/tests/mocks/a2ui-responses.mock.ts';

describe.each(SEEDS)('childrenOf (seed %i)', (seed) => {
  it.each(NAMES)('reads the children of a %s at the property its entry declares, if any', (name) => {
    const component = make(name, seed);
    const children = bindingsFor(name).children;
    expect(childrenOf(component)).toEqual(children === undefined ? [] : propertyOf(component, children));
  });
});
