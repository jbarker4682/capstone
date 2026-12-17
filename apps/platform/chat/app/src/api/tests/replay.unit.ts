import type { TurnSource } from 'platform-shared-chat-data';
import { A2UI_REGISTRY, displaysAs, planComponentName } from 'runtime-agnostic-chat-contracts';
import type { RowsResult, ToolResult } from 'runtime-agnostic-shared-data-contracts';
import { generate } from 'tools-test-isolated/generate';
import { z } from 'zod';
import { fixture, rowsOf, SEEDS } from '../../../tests/support/generated-data.ts';
import { buildSurface } from '../../a2ui/build-surface.ts';
import type { DataTools, ToolOutcome } from '../../agent/data-tools.ts';
import { answeredPlanOf, replay, type AnsweredPlan } from '../replay.ts';

describe.each(SEEDS)('replay and answeredPlanOf (seed %i)', (seed) => {
  const source = fixture(seed);
  const { options, random, fresh, kept } = source;
  const surfaceId = z.uuid().parse(generate(z.uuid(), { seed: source.seed() }));
  const rows = (asOf: string): RowsResult => ({ ...rowsOf(source, kept, source.dataset(kept)), asOf });

  // The turn read two results but shows only the first, as a plan may
  const shown = rows('2026-11-14T10:00:00Z');
  const hidden = rows('2026-11-14T10:00:00Z');
  const [shower] = planComponentName.options.filter((name) => displaysAs(name, 'result') && A2UI_REGISTRY[name].shows.accepts(shown));
  if (shower === undefined) throw new Error('nothing in the catalog shows rows');
  const plan: AnsweredPlan = { outcome: 'answered', title: random.word(), components: [{ component: shower, resultId: shown.resultId }] };
  const tool = fresh();
  const call = (resultId: string) => ({ toolName: tool, arguments: { dataset: kept, marker: resultId }, resultId });
  const turnSource: TurnSource = {
    prompt: random.word(),
    createdAt: '2026-11-14T10:00:00Z',
    presentationPlan: plan,
    messages: [],
    toolCalls: [call(shown.resultId), call(hidden.resultId)],
    events: [],
  };

  function tools(answer: (args: unknown) => ToolOutcome): { tools: DataTools; calls: unknown[] } {
    const calls: unknown[] = [];
    return {
      calls,
      tools: {
        list: async () => [],
        call: async (_name, args) => {
          calls.push(args);
          return answer(args);
        },
        close: async () => undefined,
      },
    };
  }

  it('calls again only the reads the plan shows, and rebuilds the surface and asOf from the fresh results', async () => {
    const reread = rows('2026-11-15T09:30:00Z');
    const scripted = tools(() => ({ outcome: 'ok', content: '', result: reread }));
    const replayed = await replay(scripted.tools, plan, turnSource, surfaceId, options);

    expect(scripted.calls).toEqual([call(shown.resultId).arguments]);
    // The fresh result stands under the id the plan names, as the turn stored it
    const expected = buildSurface(surfaceId, plan, new Map<string, ToolResult>([[shown.resultId, reread]]), options);
    if (!expected.ok) throw new Error(expected.issues.join('; '));
    expect(replayed).toEqual({ messages: expected.messages, asOf: reread.asOf });
  });

  it('gives nothing when a read is refused or returns no result', async () => {
    const refused = tools(() => ({ outcome: 'refused', content: random.word() }));
    await expect(replay(refused.tools, plan, turnSource, surfaceId, options)).resolves.toBeUndefined();
    const empty = tools(() => ({ outcome: 'ok', content: '', result: undefined }));
    await expect(replay(empty.tools, plan, turnSource, surfaceId, options)).resolves.toBeUndefined();
  });

  it('takes a stored answered plan, and nothing for a refusal, an invalid plan, or no turn', () => {
    expect(answeredPlanOf(turnSource)).toEqual(plan);
    expect(answeredPlanOf({ ...turnSource, presentationPlan: { outcome: 'refused', title: random.word(), refusalReason: random.word() } })).toBeUndefined();
    expect(answeredPlanOf({ ...turnSource, presentationPlan: { outcome: 'answered' } })).toBeUndefined();
    expect(answeredPlanOf(undefined)).toBeUndefined();
  });
});
