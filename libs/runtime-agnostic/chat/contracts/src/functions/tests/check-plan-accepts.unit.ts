import { actionMetadata, groupKey, rowsResult, summaryResult, type ToolResult } from 'runtime-agnostic-shared-data-contracts';
import { generate, randomSource, type RandomSource } from 'tools-test-isolated/generate';
import { A2UI_REGISTRY, checkPlanAccepts, planComponentName, type PlanAcceptsContext, type PlanComponent, type PlanComponentName } from '../../index.ts';

const SEEDS = [1, 2, 3, 4, 5, 6];

const RESULT_SHOWN = planComponentName.options.filter((name) => A2UI_REGISTRY[name].shows.kind === 'result');
const ACTION_SHOWN = planComponentName.options.filter((name) => A2UI_REGISTRY[name].shows.kind === 'action');

type ResultCase = 'rows' | 'grouped summary' | 'summary without groups';
const CASES: readonly ResultCase[] = ['rows', 'grouped summary', 'summary without groups'];

// Which results each component that shows one takes, as spec 012 contracts/a2ui-catalog.md publishes them
const PUBLISHED: { readonly [Name in PlanComponentName]?: readonly ResultCase[] } = {
  DataTable: ['rows', 'grouped summary'],
  Card: ['summary without groups'],
};

const RESULT_CASES: [PlanComponentName, ResultCase, boolean][] = RESULT_SHOWN.flatMap((name) =>
  CASES.map((resultCase): [PlanComponentName, ResultCase, boolean] => [name, resultCase, (PUBLISHED[name] ?? []).includes(resultCase)]),
);

function first<T>(items: readonly T[]): T {
  const [item] = items;
  if (item === undefined) throw new RangeError('expected at least one item');
  return item;
}

function freshKeys(random: RandomSource): () => string {
  const used = new Set<string>();
  return () => {
    let key = random.key();
    while (used.has(key)) key = random.key();
    used.add(key);
    return key;
  };
}

// The generator leaves an optional property out half the time, so the grouping is set after generating
function resultsFor(seed: number, random: RandomSource): Record<ResultCase, ToolResult> {
  const summary = summaryResult.parse(generate(summaryResult, { seed: seed + 1 }));
  const { groupBy: _groupBy, ...ungrouped } = summary.query;
  const groups = Array.from({ length: random.int(1, 3) }, (_, index) => groupKey.parse(generate(groupKey, { seed: seed * 10 + index })));
  return {
    rows: rowsResult.parse(generate(rowsResult, { seed })),
    'grouped summary': summaryResult.parse({ ...summary, query: { ...ungrouped, groupBy: groups } }),
    // Both ways a summary has no groups: no groupBy, or an empty one
    'summary without groups': summaryResult.parse({ ...summary, query: random.bool() ? ungrouped : { ...ungrouped, groupBy: [] } }),
  };
}

describe('the published result table', () => {
  it('covers every component that shows a result', () => {
    expect(Object.keys(PUBLISHED).sort()).toEqual([...RESULT_SHOWN].sort());
  });
});

describe.each(SEEDS)('checkPlanAccepts (ADR 0042, seed %i)', (seed) => {
  const random = randomSource(seed);
  const fresh = freshKeys(random);
  const results = resultsFor(seed, random);
  // Results are found by the id the plan names, so the map's keys are the ids
  const ids: Record<ResultCase, string> = { rows: fresh(), 'grouped summary': fresh(), 'summary without groups': fresh() };
  const action = actionMetadata.parse(generate(actionMetadata, { seed, overrides: { '/name': fresh } }));
  const context: PlanAcceptsContext = {
    results: new Map(CASES.map((resultCase) => [ids[resultCase], results[resultCase]])),
    actions: new Map([[action.name, action]]),
  };
  const check = (components: PlanComponent[]) => checkPlanAccepts({ outcome: 'answered', title: random.word(), components }, context);

  it.each(RESULT_CASES)('judges a %s of %s (accepted: %s)', (name, resultCase, accepted) => {
    expect(check([{ component: name, resultId: ids[resultCase] }])).toHaveLength(accepted ? 0 : 1);
  });

  it.each(RESULT_SHOWN)('refuses a %s naming a result this turn did not produce, or none, naming what it named', (name) => {
    const missing = fresh();
    const [unproduced] = check([{ component: name, resultId: missing }]);
    expect(unproduced?.startsWith('components[0]: ')).toBe(true);
    expect(unproduced).toContain(missing);
    expect(check([{ component: name }])).toHaveLength(1);
  });

  it.each(ACTION_SHOWN)('accepts a %s naming a published action', (name) => {
    expect(check([{ component: name, action: action.name }])).toEqual([]);
  });

  it.each(ACTION_SHOWN)('refuses a %s naming an action not published, or none, naming it so the model can pick one that is', (name) => {
    const unpublished = fresh();
    const [issue] = check([{ component: name, action: unpublished }]);
    expect(issue?.startsWith('components[0]: ')).toBe(true);
    expect(issue).toContain(unpublished);
    expect(check([{ component: name }])).toHaveLength(1);
  });

  it('names the offending component by its place in the plan', () => {
    const issues = check([
      { component: first(ACTION_SHOWN), action: action.name },
      { component: first(RESULT_SHOWN), resultId: fresh() },
    ]);
    expect(issues).toHaveLength(1);
    expect(issues[0]?.startsWith('components[1]: ')).toBe(true);
  });

  it('has nothing to check in a refusal', () => {
    expect(checkPlanAccepts({ outcome: 'refused', title: random.word(), refusalReason: random.word() }, context)).toEqual([]);
  });
});
