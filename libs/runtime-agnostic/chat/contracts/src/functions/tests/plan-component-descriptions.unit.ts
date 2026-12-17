import { A2UI_REGISTRY, planComponentDescriptions, planComponentName } from '../../index.ts';

describe('planComponentDescriptions', () => {
  it('describes each component a plan can name by its own entry, in order', () => {
    expect(planComponentDescriptions()).toEqual(planComponentName.options.map((name) => A2UI_REGISTRY[name].description));
  });
});
