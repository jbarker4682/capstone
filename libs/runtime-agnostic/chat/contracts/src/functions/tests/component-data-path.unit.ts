import { bindingsFor, componentDataPath, dataBinding } from '../../index.ts';
import { isBindingName, make, NAMES, SEEDS } from '../../zod-schemas/tests/mocks/a2ui-responses.mock.ts';

describe.each(SEEDS)('componentDataPath (seed %i)', (seed) => {
  it.each(NAMES)('keeps the data of each %s binding under the component id, as a JSON Pointer', (name) => {
    const component = make(name, seed);
    for (const binding of bindingsFor(name).bindings.filter(isBindingName)) {
      const path = componentDataPath(component.id, binding);
      expect(path).toBe(`/components/${component.id}/${binding}`);
      expect(dataBinding.safeParse({ path }).success).toBe(true);
    }
  });
});
