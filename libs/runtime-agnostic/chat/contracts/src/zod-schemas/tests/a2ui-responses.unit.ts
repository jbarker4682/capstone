import { randomSource } from 'tools-test-isolated/generate';
import { a2uiResponses, ROOT_COMPONENT_ID } from '../../index.ts';
import { first, freshKeys, layout, SEEDS, surface } from './mocks/a2ui-responses.mock.ts';

describe.each(SEEDS)("a surface's component list (seed %i)", (seed) => {
  const components = surface(seed);
  const [, ...children] = components;
  const child = first(children);
  const fresh = freshKeys(randomSource(seed + 3000), components.map((component) => component.id));
  const issues = (list: unknown): string[] => a2uiResponses.safeParse(list).error?.issues.map((issue) => issue.message) ?? [];

  it('accepts the root layout over generated components', () => {
    expect(a2uiResponses.parse(components)).toEqual(components);
  });

  it('requires exactly one root', () => {
    expect(issues(children)).toContain(`expected one '${ROOT_COMPONENT_ID}' component, found 0`);
    expect(issues([...components, layout(ROOT_COMPONENT_ID, [child.id], seed + 1)])).toContain(`component id '${ROOT_COMPONENT_ID}' is repeated`);
  });

  it('requires every id to be unique', () => {
    expect(issues([...components, child])).toContain(`component id '${child.id}' is repeated`);
  });

  it('requires every child to be defined', () => {
    expect(issues(components.filter((component) => component !== child))).toContain(`'${ROOT_COMPONENT_ID}' names undefined child '${child.id}'`);
  });

  it('checks the children of every layout, not only the root', () => {
    const missing = fresh();
    const nested = layout(fresh(), [missing], seed + 2);
    expect(issues([...components, nested])).toContain(`'${nested.id}' names undefined child '${missing}'`);
  });
});
