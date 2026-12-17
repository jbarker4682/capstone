import {
  FAKE_MODEL,
  ServiceProviderUnavailableError,
  type ClientRequest,
  type ClientResponse,
  type ServiceProviderClient,
} from 'platform-shared-service-providers';
import { A2UI_REGISTRY, displaysAs, planComponentName, type ProgressEvent } from 'runtime-agnostic-chat-contracts';
import {
  aggregate,
  measure,
  resultShape,
  rowsResult,
  summaryResult,
  type Measure,
  type MeasureValue,
  type RowsResult,
  type SummaryResult,
  type ToolResult,
} from 'runtime-agnostic-shared-data-contracts';
import { generate } from 'tools-test-isolated/generate';
import { z } from 'zod';
import { fixture, rowsOf, SEEDS, someOf, summaryOf } from '../../../tests/support/generated-data.ts';
import { buildSurface } from '../../a2ui/build-surface.ts';
import type { DataTools, ToolOutcome } from '../data-tools.ts';
import { dateMessage, TOOLS_PROMPT } from '../prompts.ts';
import { runTurn, type TurnInput } from '../run-turn.ts';

type Reply = ClientResponse | Error | ((request: ClientRequest) => Promise<ClientResponse>);

/** A model that answers each call with the next reply, and records what it was sent. */
function scripted(replies: Reply[]): ServiceProviderClient & { readonly requests: ClientRequest[] } {
  const requests: ClientRequest[] = [];
  return {
    requests,
    languageModel: FAKE_MODEL,
    providerModelKey: FAKE_MODEL.name,
    async chat(request) {
      requests.push(request);
      const reply = replies.shift();
      if (reply === undefined) throw new Error('the script has no more replies');
      if (reply instanceof Error) throw reply;
      return typeof reply === 'function' ? reply(request) : reply;
    },
  };
}

const planOf = (value: unknown): ClientResponse => ({ content: JSON.stringify(value), toolCalls: [] });

// How the plan step's user message that lists the turn's results begins; the list follows as JSON
const RESULTS_LISTED = 'The results of this turn: ';

describe.each(SEEDS)('runTurn (seed %i)', (seed) => {
  const source = fixture(seed);
  const { options, random, fresh } = source;
  const generated = rowsOf(source, source.kept, source.dataset(source.kept));
  // Each row value is two fresh keys run together, text no result shape can hold, so a leak to the model is found
  const RESULT: RowsResult = rowsResult.parse({
    ...generated,
    rows: Array.from({ length: random.int(1, 3) }, () => ({ ref: fresh(), values: Object.fromEntries(generated.columns.map((column) => [column.key, `${fresh()}${fresh()}`])) })),
  });
  const surfaceId = z.uuid().parse(generate(z.uuid(), { seed: source.seed() }));
  // The entries the plans name, read from the registry: one that shows these rows, one that shows an action
  const [shower] = planComponentName.options.filter((name) => displaysAs(name, 'result') && A2UI_REGISTRY[name].shows.accepts(RESULT));
  const [actor] = planComponentName.options.filter((name) => displaysAs(name, 'action'));
  const [published] = [...options.actions.values()];
  if (shower === undefined || actor === undefined || published === undefined) throw new Error('nothing to show these rows or an action with');
  // The read tool's name is the data service's; the loop checks none
  const tool = fresh();
  // The day and time zone the turn route hands in; the loop passes them on to the model as they are
  const today = random.date();
  const { timeZone } = options;

  const callTool = (name = tool): ClientResponse => ({ content: '', toolCalls: [{ id: fresh(), name, arguments: { dataset: source.kept } }] });
  const done: ClientResponse ={ content: random.word(), toolCalls: [] };
  const table = planOf({ outcome: 'answered', title: random.word(), components: [{ component: shower, resultId: RESULT.resultId }] });
  const actionPlan = (action: string) => planOf({ outcome: 'answered', title: random.word(), components: [{ component: actor, action }] });

  function tools(outcome: ToolOutcome = { outcome: 'ok', content: JSON.stringify(resultShape(RESULT)), result: RESULT }): DataTools & { readonly calls: string[] } {
    const calls: string[] = [];
    return {
      calls,
      list: async () => [{ name: tool, description: random.word(), parameters: { type: 'object' } }],
      call: async (name) => {
        calls.push(name);
        return outcome;
      },
      close: async () => undefined,
    };
  }

  // Tools that answer each call with the next of these results, as the data service answers each query with its own
  function answering(results: readonly ToolResult[]): DataTools {
    const left = [...results];
    return {
      ...tools(),
      call: async () => {
        const result = left.shift();
        if (result === undefined) throw new Error('no result is left to answer with');
        return { outcome: 'ok', content: JSON.stringify(resultShape(result)), result };
      },
    };
  }

  function turn(client: ServiceProviderClient, overrides: Partial<TurnInput> = {}) {
    const progress: ProgressEvent['phase'][] = [];
    const input: TurnInput = {
      serviceProvider: { id: 'fake', client },
      tools: tools(),
      prompt: `${random.word()} ${random.word()}`,
      today,
      timeZone,
      actions: options.actions,
      messages: options.messages,
      maxSteps: 3,
      signal: new AbortController().signal,
      stopped: () => 'timed_out',
      onProgress: (phase) => progress.push(phase),
      view: (plan, results) => buildSurface(surfaceId, plan, results, options),
      ...overrides,
    };
    return { progress, outcome: runTurn(input) };
  }

  it('answers: tools first, then a plan with no tools, recording every attempt and call', async () => {
    const model = scripted([callTool(), done, table]);
    const { progress, outcome } = turn(model);
    const result = await outcome;
    // Status and reason together, and each step's issues, so a refused plan shows why
    expect([result.status, result.reason]).toEqual(['answered', null]);
    expect(result.steps.map((step) => [step.stepNumber, step.validationOutcome, step.validationErrors])).toEqual([
      [1, null, null],
      [2, null, null],
      [3, 'valid', null],
    ]);
    expect(result.messages.length).toBeGreaterThan(0);
    expect(progress).toEqual(['thinking', 'querying_data', 'thinking', 'validating_view']);
    expect(result.toolCalls).toEqual([expect.objectContaining({ toolName: tool, outcome: 'ok', resultId: RESULT.resultId, agentStepId: result.steps[0]?.id })]);
    // Phase 1 offers tools and no format; Phase 2 the reverse (ADR 0041)
    expect(model.requests.map((request) => [request.tools !== undefined, request.format !== undefined])).toEqual([
      [true, false],
      [true, false],
      [false, true],
    ]);
  });

  it("sends the first tool step the tools prompt, then today's date in the owner's time zone, then the question (#326)", async () => {
    const model = scripted([callTool(), done, table]);
    const prompt = `${random.word()} ${random.word()}`;
    await turn(model, { prompt }).outcome;
    expect(model.requests[0]?.messages).toEqual([
      { role: 'system', content: TOOLS_PROMPT },
      { role: 'system', content: dateMessage(today, timeZone) },
      { role: 'user', content: prompt },
    ]);
  });

  it("marks each result in the plan step's list empty when it matched nothing, and only then (#326)", async () => {
    const metadata = source.dataset(source.kept);
    const { key: column } = random.pick(metadata.columns);
    const count = measure.parse({ column, fn: 'count' });
    // The aggregates other than a count: null over no rows, where a count is 0
    const nullable = someOf(random, aggregate.options).map((fn) => measure.parse({ column, fn }));
    const nulls = nullable.map((item) => ({ ...item, value: null }));
    const totals = (measures: MeasureValue[]): SummaryResult['rows'][number] => ({ ref: null, values: {}, measures });
    const summary = (grouped: boolean) => summaryOf(source, source.kept, metadata, grouped);
    // A summary with these measures and rows; totalRows counts the rows, as the data service's does
    const withRows = (base: SummaryResult, measures: Measure[], rows: SummaryResult['rows']): SummaryResult =>
      summaryResult.parse({ ...base, query: { ...base.query, measures }, rows, totalRows: rows.length });
    const noRows = summary(true);
    const measureless = summary(true);
    const cases: readonly { readonly label: string; readonly result: ToolResult; readonly empty: boolean }[] = [
      { label: 'rows, none matched', result: rowsResult.parse({ ...rowsOf(source, source.kept, metadata), rows: [], totalRows: 0 }), empty: true },
      { label: 'a grouped summary with no rows', result: withRows(noRows, noRows.query.measures, []), empty: true },
      { label: 'an ungrouped summary whose every measure is null', result: withRows(summary(false), nullable, [totals(nulls)]), empty: true },
      { label: 'an ungrouped summary with a count of 0 beside null measures', result: withRows(summary(false), [count, ...nullable], [totals([{ ...count, value: 0 }, ...nulls])]), empty: false },
      { label: 'a summary naming no measures, with rows', result: withRows(measureless, [], measureless.rows.map((row) => ({ ...row, measures: [] }))), empty: false },
      { label: 'rows that matched', result: rowsResult.parse({ ...RESULT, resultId: source.freshId(), totalRows: RESULT.rows.length }), empty: false },
    ];
    const callEach: ClientResponse ={ content: '', toolCalls: cases.map(() => ({ id: fresh(), name: tool, arguments: { dataset: source.kept } })) };
    const model = scripted([callEach, done, planOf({ outcome: 'refused', title: random.word(), refusalReason: random.word() })]);
    await turn(model, { tools: answering(cases.map((item) => item.result)) }).outcome;

    const listed = model.requests.at(-1)?.messages.find((message) => message.content.startsWith(RESULTS_LISTED));
    if (listed === undefined) throw new Error('the plan step lists no results');
    const marked = z.array(z.object({ resultId: z.string(), empty: z.boolean() })).parse(JSON.parse(listed.content.slice(RESULTS_LISTED.length)));
    const labels = new Map(cases.map((item) => [item.result.resultId, item.label]));
    expect(marked.map((item) => [labels.get(item.resultId), item.empty])).toEqual(cases.map((item) => [item.label, item.empty]));
  });

  it('retries an invalid plan once with its issues, then answers', async () => {
    const model = scripted([callTool(), done, planOf({ outcome: 'answered', title: '', components: [] }), table]);
    const result = await turn(model).outcome;
    expect([result.status, result.reason]).toEqual(['answered', null]);
    expect(result.steps.slice(2).map((step) => step.validationOutcome)).toEqual(['invalid', 'valid']);
    expect(model.requests[3]?.messages.at(-1)?.content).toContain('That plan is invalid');
  });

  it('fails a turn whose plan is invalid twice', async () => {
    const bad = planOf({ outcome: 'answered', title: random.word(), components: [{ component: shower, resultId: fresh() }] });
    const result = await turn(scripted([callTool(), done, bad, bad])).outcome;
    expect([result.status, result.reason]).toEqual(['failed', 'invalid_plan']);
  });

  it('keeps a refusal and its reason', async () => {
    const reason = `${random.word()} ${random.word()}`;
    const result = await turn(scripted([done, planOf({ outcome: 'refused', title: random.word(), refusalReason: reason })])).outcome;
    expect([result.status, result.reason]).toEqual(['refused', reason]);
  });

  it('fails with no_data when the steps run out and no tool call answered', async () => {
    const refusing = tools({ outcome: 'refused', content: random.word() });
    const result = await turn(scripted([callTool(), callTool(), callTool()]), { tools: refusing }).outcome;
    expect([result.status, result.reason]).toEqual(['failed', 'no_data']);
    expect(result.steps).toHaveLength(3);
  });

  it('plans when the steps run out after a call that answered with no result, whatever the tool is named (#227)', async () => {
    const describing = tools({ outcome: 'ok', content: JSON.stringify({ [source.kept]: random.word() }), result: undefined });
    const result = await turn(scripted([callTool(), callTool(), callTool(), actionPlan(published.action.name)]), { tools: describing }).outcome;
    expect([result.status, result.reason]).toEqual(['answered', null]);
  });

  it('refuses a tool the service does not offer, without calling it', async () => {
    const offered = tools();
    const unknown = fresh();
    const result = await turn(scripted([callTool(unknown), done, planOf({ outcome: 'refused', title: random.word(), refusalReason: random.word() })]), { tools: offered }).outcome;
    expect(offered.calls).toEqual([]);
    expect(result.toolCalls).toEqual([expect.objectContaining({ toolName: unknown, outcome: 'refused' })]);
  });

  it('records the status the caller names when its signal aborts', async () => {
    const stop = new AbortController();
    const model = scripted([
      async () => {
        stop.abort();
        throw new Error('aborted');
      },
    ]);
    const result = await turn(model, { signal: stop.signal, stopped: () => 'aborted' }).outcome;
    expect(result.status).toBe('aborted');
    expect(result.steps.map((step) => step.validationOutcome)).toEqual(['timeout']);
  });

  it('answers with a component showing a published action, which Phase 2 lists by name, its fields by their registered text', async () => {
    const model = scripted([done, actionPlan(published.action.name)]);
    const result = await turn(model).outcome;
    expect([result.status, result.reason]).toEqual(['answered', null]);
    const listed = model.requests[1]?.messages.find((message) => message.content.startsWith('The actions the user can take'));
    for (const name of options.actions.keys()) expect(listed?.content).toContain(name);
    for (const { columns } of options.actions.values()) {
      const fields = columns.map((column) => options.messages[column.messageKey]);
      expect(listed?.content).toContain(`"fields":${JSON.stringify(fields)}`);
    }
  });

  it('retries a component naming an action the datasets do not publish, naming it, then fails', async () => {
    const unpublished = fresh();
    const result = await turn(scripted([done, actionPlan(unpublished), actionPlan(unpublished)])).outcome;
    expect([result.status, result.reason]).toEqual(['failed', 'invalid_plan']);
    const issues = result.steps[1]?.validationErrors ?? [];
    expect(issues).toHaveLength(1);
    expect(issues[0]?.startsWith('components[0]: ')).toBe(true);
    expect(issues[0]).toContain(unpublished);
  });

  it("gives the model a tool reply's text only, never its result's rows (threat-model.md 9)", async () => {
    const model = scripted([callTool(), done, table]);
    await turn(model).outcome;
    const toolMessages = model.requests.flatMap((request) => request.messages).filter((message) => message.role === 'tool');
    expect(toolMessages.length).toBeGreaterThan(0);
    for (const message of toolMessages) {
      expect(message.content).toBe(JSON.stringify(resultShape(RESULT)));
      for (const value of RESULT.rows.flatMap((row) => Object.values(row.values))) expect(message.content).not.toContain(String(value));
    }
  });

  it("fails as model_unavailable when the model can't be reached", async () => {
    const result = await turn(scripted([new ServiceProviderUnavailableError(random.word())])).outcome;
    expect([result.status, result.reason]).toEqual(['failed', 'model_unavailable']);
  });
});
