import { A2UI_REGISTRY, planComponentName, planNeedOf } from '../../index.ts';

describe('planNeedOf', () => {
  // spec 012 contracts/answer-plan.md: a component showing a result names its resultId, one showing an action its action
  it.each(planComponentName.options)('makes a plan %s name what its entry shows', (name) => {
    expect(planNeedOf(name)).toBe(A2UI_REGISTRY[name].shows.kind === 'result' ? 'resultId' : 'action');
  });
});
