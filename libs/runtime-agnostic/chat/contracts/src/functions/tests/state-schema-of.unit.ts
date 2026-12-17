import { A2UI_REGISTRY, bindingsFor, stateSchemaOf, type A2UIMetadata } from '../../index.ts';
import { NAMES } from '../../zod-schemas/tests/mocks/a2ui-responses.mock.ts';

describe('stateSchemaOf', () => {
  it.each(NAMES)('gives %s a state schema exactly when it has a state binding', (name) => {
    expect(stateSchemaOf(name) === undefined).toBe(bindingsFor(name).state === undefined);
  });

  it.each(NAMES)("is the %s entry's own", (name) => {
    const entry: A2UIMetadata = A2UI_REGISTRY[name];
    expect(stateSchemaOf(name)).toBe(entry.state);
  });
});
