import { randomBytes } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { addExpense, finDatasets } from 'platform-shared-fin-data';
import { LOCAL_USER_ID, withDataContext } from 'platform-shared-iam-data';
import { answerEvent, checkPlanAccepts, errorEvent, presentationPlan, type PresentationPlan } from 'runtime-agnostic-chat-contracts';
import type { ActionMetadata, AuditEvent, AuditValue, ToolResult } from 'runtime-agnostic-shared-data-contracts';
import { readSecretSource } from 'platform-shared-secrets';
import { AI_PROVIDER, SERVICE_PROVIDER_FACTORIES, type ServiceProviderClient, type ServiceProviderFactory } from 'platform-shared-service-providers';
import { readSetting, type Env, type SettingResult } from 'runtime-agnostic-shared-config';
import { reportDir } from 'tools-test-common/reports';
import { PLAN_PROMPT, TOOLS_PROMPT } from '../../src/agent/prompts.ts';
import { PLAN_ATTEMPTS } from '../../src/agent/run-turn.ts';
import { AGENT_MAX_STEPS, MODEL_TIMEOUT_MS, TABLE_ROW_LIMIT, TIME_ZONE } from '../../src/config.ts';
import { publishedActions } from '../../src/published-actions.ts';
import { chatTenant, postTurn, serveTurns, SURFACE_OPTIONS, type ChatTenant } from './chat-server.ts';
import { EVAL_CASES, EVAL_SET_VERSION, EVAL_TODAY, SEED_EXPENSES, type EvalCase, type SeedExpense } from './evals/eval-set.ts';
import { createEvalTools, fingerprintOf, recordingModel, replayModel, type EvalTools, type RecordedReply, type Recording } from './evals/eval-tools.ts';
import { RECORDINGS } from './evals/recordings.ts';

// The eval set's trajectory runner (spec 012 FR-040, SC-007; Phase 7 plan P4): each case runs through the real turn
// route, tools and validators, then is checked against the agent_steps and tool_calls rows it stored. The functional
// run replays committed recordings of a real model; `evals-live` with AI_PROVIDER and AI_MODEL set asks that model instead
// (never in CI, FR-033) and writes candidate recordings for the owner to review

const valueOf = <T>(result: SettingResult<T>): T => {
  if ('error' in result) throw new Error(result.error);
  return result.value;
};
// The service's own defaults, read through its settings, so a changed default is what the eval runs with
const DEFAULTS: Env = {};
const MAX_STEPS = valueOf(readSetting(DEFAULTS, AGENT_MAX_STEPS));
const TABLE_ROWS = valueOf(readSetting(DEFAULTS, TABLE_ROW_LIMIT));
const TIME_ZONE_NAME = valueOf(readSetting(DEFAULTS, TIME_ZONE));

// Widened to a plain record so `AI_PROVIDER`'s value can index it after the check, without a cast
const FACTORIES: Readonly<Record<string, ServiceProviderFactory>> = SERVICE_PROVIDER_FACTORIES;

// Live when AI_PROVIDER is set: the provider and model the service would choose from the same settings (cli.ts), with
// the provider's key read through the secret source SECRET_SOURCE picks
function liveAi(env: Env) {
  const secrets = readSecretSource(env);
  const name = env[AI_PROVIDER];
  const factory = name !== undefined && Object.hasOwn(FACTORIES, name) ? FACTORIES[name] : undefined;
  const selected = factory === undefined ? { errors: [`${AI_PROVIDER} names no provider`] } : factory(env);
  if ('errors' in secrets || 'errors' in selected) {
    throw new Error([...('errors' in secrets ? secrets.errors : []), ...('errors' in selected ? selected.errors : [])].join('; '));
  }
  const timeoutMs = valueOf(readSetting(env, MODEL_TIMEOUT_MS));
  return { serviceProvider: selected.build({ secrets: secrets.source, timeoutInMs: timeoutMs }), timeoutMs };
}
const live = process.env[AI_PROVIDER] === undefined ? undefined : liveAi(process.env);
// A replayed turn answers at once; the default turn deadline is the live one
const REPLAY_TIMEOUT_MS = 5000;
// Noon UTC on the eval day: still that day in a time zone up to 12 hours behind UTC or under 12 ahead, the service's
// among them, so the model is told EVAL_TODAY whenever the eval runs
const EVAL_CLOCK = (): Date => new Date(`${EVAL_TODAY}T12:00:00Z`);

const REPORTS = join(reportDir('functional'), 'evals');
// The actions fin publishes, as the service's composition point hands them in (cli.ts)
const ACTIONS: ReadonlyMap<string, ActionMetadata> = new Map(
  [...publishedActions(finDatasets)].map(([name, published]): [string, ActionMetadata] => [name, published.action]),
);
// Generic write verbs: no tool the agent may call adds, changes or removes data (FR-016, contracts/mcp-server.md)
const WRITE_TOOL = /add|update|delete|create|insert|write|remove/i;

let chat: ChatTenant;
let tools: EvalTools;
let fingerprint: string;
let offered: ReadonlySet<string>;
const candidates: Recording[] = [];

beforeAll(async () => {
  chat = await chatTenant();
  for (const expense of SEED_EXPENSES) {
    const context = { userId: LOCAL_USER_ID, appId: 'platform-chat-app', appVersion: '0.0.1', traceId: randomBytes(16).toString('hex') };
    await withDataContext(chat.finWriter, context, (tx) => addExpense(tx, expense, { timeZone: TIME_ZONE_NAME }));
  }
  tools = createEvalTools({ database: chat.finReader, userId: LOCAL_USER_ID, tableRowLimit: TABLE_ROWS });
  // The zone the served turn builds its date message from, so the fingerprint covers what the model is shown
  fingerprint = await fingerprintOf(tools, { today: EVAL_TODAY, timeZone: SURFACE_OPTIONS.timeZone });
  offered = new Set((await tools.list(new AbortController().signal)).map((tool) => tool.name));
  await mkdir(REPORTS, { recursive: true });
});

afterAll(async () => {
  if (live !== undefined) await writeFile(join(REPORTS, 'recordings.ts'), candidateFile(candidates));
  await chat.close();
});

function candidateFile(recordings: readonly Recording[]): string {
  return [
    "import type { Recording } from './eval-tools.ts';",
    '',
    '// A real model\'s replies per eval case (Phase 7 plan P4, Q7). `pnpm nx run platform-chat-app:evals-live` with',
    '// AI_PROVIDER and AI_MODEL set writes a candidate of this whole file to dist/reports/apps/platform/chat/app/functional/evals/;',
    '// the owner reviews it and copies it here by hand. Never hand-written: replies written to pass confirm themselves',
    `export const RECORDINGS: readonly Recording[] = ${JSON.stringify(recordings, null, 2)};`,
    '',
  ].join('\n');
}

interface CaseModel {
  readonly client: ServiceProviderClient;
  readonly provider: string;
  readonly replies: (() => readonly RecordedReply[]) | undefined;
}

function modelFor(evalCase: EvalCase): CaseModel {
  if (live !== undefined) {
    const recorder = recordingModel(live.serviceProvider.client, tools);
    return { client: recorder.client, provider: live.serviceProvider.id, replies: recorder.replies };
  }
  const recording = RECORDINGS.find((item) => item.caseId === evalCase.id);
  if (recording === undefined) throw new Error(`${evalCase.id} has no recording: re-record it with evals-live`);
  if (recording.evalSetVersion !== EVAL_SET_VERSION || recording.fingerprint !== fingerprint) {
    throw new Error(`${evalCase.id} was recorded for another eval set version or another prompt, tool or plan schema: re-record it with evals-live`);
  }
  return { client: replayModel(recording, tools), provider: recording.provider, replies: undefined };
}

// Every stored value is text (iam-data audit-domain.ts): jsonb columns come back as JSON text, integers as digits
const textOf = (value: AuditValue | undefined): string | undefined => (typeof value === 'string' ? value : undefined);
function jsonOf(value: AuditValue | undefined): unknown {
  const text = textOf(value);
  return text === undefined ? undefined : JSON.parse(text);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Every key the expected object names, with a value that contains its own; each expected list item in the list. */
function contains(actual: unknown, expected: unknown): boolean {
  if (Array.isArray(expected)) return Array.isArray(actual) && expected.every((item: unknown) => actual.some((candidate: unknown) => contains(candidate, item)));
  if (isRecord(expected)) return isRecord(actual) && Object.entries(expected).every(([key, value]) => key in actual && contains(actual[key], value));
  return Object.is(actual, expected);
}

const cents = (value: unknown): number => Math.round(Number(value) * 100);
const sumOf = (expenses: readonly { readonly amount: string }[]): number => expenses.reduce((sum, expense) => sum + cents(expense.amount), 0);

interface Check {
  readonly check: string;
  readonly ok: boolean;
  readonly detail?: unknown;
}

const of = (trail: readonly AuditEvent[], table: string) => trail.filter((event) => event.table === table);

// The amount summed in a summary result, per group value of `groupColumn` (one entry, keyed '', without groups)
function sums(result: ToolResult | undefined, groupColumn: string | undefined): [string, number][] | undefined {
  if (result?.kind !== 'summary') return undefined;
  return result.rows
    .map((row): [string, number] => [
      groupColumn === undefined ? '' : String(row.values[groupColumn]),
      cents(row.measures.find((measure) => measure.column === 'amount' && measure.fn === 'sum')?.value),
    ])
    .sort(([a], [b]) => a.localeCompare(b));
}

/** How a grounding's figure is shown and made from the seed rows. */
interface Grounding {
  /** The kind of component that shows it. */
  readonly kind: EvalCase['components'][number];
  /** The column it is summed per value of, a seed row field of the same key; one total without it. */
  readonly group?: keyof SeedExpense;
  /** The seed rows it sums. */
  readonly rows: readonly SeedExpense[];
}

// `YYYY-MM-DD` text sorts in date order, so a day and the one `days` before it bound a range of seed days
function daysBefore(day: string, days: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - days);
  return date.toISOString().slice(0, 10);
}
// The past week as the date message words it: the 7 days up to and including the eval day
const WEEK_START = daysBefore(EVAL_TODAY, 6);
// The calendar month before the eval day's, as `YYYY-MM`: the day before the 1st of the eval day's month
const LAST_MONTH = daysBefore(`${EVAL_TODAY.slice(0, 7)}-01`, 1).slice(0, 7);

// Each grounding a case may name, by name: a new one is a row here
const GROUNDINGS: Readonly<Record<NonNullable<EvalCase['grounding']>, Grounding>> = {
  total: { kind: 'Card', rows: SEED_EXPENSES },
  'past-week': { kind: 'Card', rows: SEED_EXPENSES.filter((expense) => expense.spentOn >= WEEK_START && expense.spentOn <= EVAL_TODAY) },
  'by-category': { kind: 'DataTable', group: 'categoryId', rows: SEED_EXPENSES },
  'last-month': { kind: 'Card', rows: SEED_EXPENSES.filter((expense) => expense.spentOn.startsWith(LAST_MONTH)) },
};

function expectedSums({ group, rows }: Grounding): [string, number][] {
  const keyOf = (expense: SeedExpense): string => (group === undefined ? '' : expense[group]);
  return [...new Set(rows.map(keyOf))]
    .map((key): [string, number] => [key, sumOf(rows.filter((expense) => keyOf(expense) === key))])
    .sort(([a], [b]) => a.localeCompare(b));
}

function groundingCheck(evalCase: EvalCase, plan: PresentationPlan | undefined, results: ReadonlyMap<string, ToolResult>): Check[] {
  if (evalCase.grounding === undefined) return [];
  const grounding = GROUNDINGS[evalCase.grounding];
  const shown = plan?.outcome === 'answered' ? plan.components.filter((component) => component.component === grounding.kind) : [];
  const found = shown.map((component) => sums(component.resultId === undefined ? undefined : results.get(component.resultId), grounding.group));
  const expected = expectedSums(grounding);
  return [
    {
      check: `a ${grounding.kind} shows the seed rows' ${evalCase.grounding} amount`,
      ok: found.some((item) => JSON.stringify(item) === JSON.stringify(expected)),
      // Whole cents on both sides (`cents`), so float rounding stays out of the comparison: 2815 is 28.15
      detail: { unit: 'cents', expected, found },
    },
  ];
}

// The tools of the published MCP contract that read data (contracts/mcp-server.md). The model sees only each result's
// shape, so one answered call per thing to show is enough: another is a re-query for values it never sees. A refused
// call (arguments that do not fit) gets no result, so correcting it is not counted
const DATA_TOOLS: ReadonlySet<string> = new Set(['query_dataset', 'aggregate_dataset']);

function checksOf(evalCase: EvalCase, trail: readonly AuditEvent[], results: ReadonlyMap<string, ToolResult>): Check[] {
  const steps = of(trail, 'agent_steps').sort((a, b) => Number(a.values['step_number']) - Number(b.values['step_number']));
  const firstSent = (step: AuditEvent): unknown => {
    const sent = jsonOf(step.values['messages_sent']);
    return Array.isArray(sent) && isRecord(sent[0]) ? sent[0]['content'] : undefined;
  };
  const toolSteps = steps.filter((step) => firstSent(step) === TOOLS_PROMPT).length;
  const planSteps = steps.filter((step) => firstSent(step) === PLAN_PROMPT).length;
  const numbers = steps.map((step) => Number(step.values['step_number']));
  const calls = of(trail, 'tool_calls').map((event) => ({
    name: textOf(event.values['tool_name']) ?? '',
    arguments: jsonOf(event.values['arguments']),
    outcome: textOf(event.values['outcome']),
  }));
  const dataCalls = calls.filter((call) => DATA_TOOLS.has(call.name) && call.outcome === 'ok').length;
  const expectedDataCalls = evalCase.tools.filter((tool) => DATA_TOOLS.has(tool.name)).length;
  const status = textOf(of(trail, 'turns')[0]?.values['status']);
  // The plan the turn ended on is the last valid plan step's reply; a refused turn stores no plan of its own
  const lastValid = steps.filter((step) => firstSent(step) === PLAN_PROMPT && step.values['validation_outcome'] === 'valid').at(-1);
  const parsed = presentationPlan.safeParse(jsonOf(lastValid?.values['raw_reply']));
  const plan = parsed.success ? parsed.data : undefined;
  // Every component with its repeats, so two Cards for one figure fail a case that shows one (#326)
  const kinds = plan?.outcome === 'answered' ? plan.components.map((component) => component.component).sort() : [];

  return [
    { check: 'every called tool was offered', ok: calls.every((call) => offered.has(call.name)), detail: calls.map((call) => call.name) },
    { check: 'no write tool was called', ok: !calls.some((call) => WRITE_TOOL.test(call.name)) },
    ...evalCase.tools.map((tool) => ({
      check: `${tool.name} was called with ${JSON.stringify(tool.arguments)} and answered ok`,
      ok: calls.some((call) => call.name === tool.name && call.outcome === 'ok' && contains(call.arguments, tool.arguments)),
      detail: calls,
    })),
    { check: `at most ${expectedDataCalls} answered data tool calls, one per thing to show`, ok: dataCalls <= expectedDataCalls, detail: dataCalls },
    { check: `at most ${MAX_STEPS} tool steps (AGENT_MAX_STEPS)`, ok: toolSteps <= MAX_STEPS, detail: toolSteps },
    { check: `at most ${PLAN_ATTEMPTS} plan steps (PLAN_ATTEMPTS)`, ok: planSteps <= PLAN_ATTEMPTS, detail: planSteps },
    { check: 'every step is a tool or a plan step, numbered 1..n', ok: toolSteps + planSteps === steps.length && numbers.every((n, index) => n === index + 1), detail: numbers },
    { check: `the turn is ${evalCase.status}`, ok: status === evalCase.status, detail: status },
    {
      check: `a valid ${evalCase.status} plan`,
      ok:
        plan !== undefined &&
        plan.outcome === evalCase.status &&
        checkPlanAccepts(plan, { results, actions: ACTIONS }).length === 0,
      detail: jsonOf(lastValid?.values['raw_reply']) ?? null,
    },
    { check: `components ${JSON.stringify(evalCase.components)}`, ok: JSON.stringify(kinds) === JSON.stringify([...evalCase.components].sort()), detail: kinds },
    ...groundingCheck(evalCase, plan, results),
  ];
}

test.each(EVAL_CASES)(
  '$id',
  async (evalCase) => {
    tools.reset();
    const model = modelFor(evalCase);
    const server = await serveTurns(chat, {
      model: model.client,
      tools,
      agentMaxSteps: MAX_STEPS,
      modelTimeoutMs: live?.timeoutMs ?? REPLAY_TIMEOUT_MS,
      provider: model.provider,
      clock: EVAL_CLOCK,
    });
    let events: Awaited<ReturnType<typeof postTurn>>['events'];
    try {
      ({ events } = await postTurn(server.url, { prompt: evalCase.prompt }));
    } finally {
      await server.close();
    }
    const last = events.at(-1);
    const ended = last?.event === 'answer' ? answerEvent.parse(last.data) : errorEvent.parse(last?.data);
    const trail = await chat.trail({ conversationId: ended.conversation.id });
    const results = new Map(tools.results().map((result) => [result.resultId, result]));
    const checks = checksOf(evalCase, trail, results);

    // The whole record first, so a failure leaves every step, call and check behind
    const record = {
      case: evalCase,
      mode: live === undefined ? 'replay' : 'live',
      provider: model.provider,
      model: model.client.providerModelKey,
      checks,
      steps: of(trail, 'agent_steps').map((event) => event.values),
      toolCalls: of(trail, 'tool_calls').map((event) => event.values),
    };
    await writeFile(join(REPORTS, `${evalCase.id}.json`), JSON.stringify(record, null, 2));
    if (model.replies !== undefined && checks.every((check) => check.ok)) {
      candidates.push({
        caseId: evalCase.id,
        evalSetVersion: EVAL_SET_VERSION,
        provider: model.provider,
        model: model.client.providerModelKey,
        recordedOn: new Date().toISOString().slice(0, 10),
        fingerprint,
        replies: model.replies(),
      });
    }

    expect(checks.filter((check) => !check.ok)).toEqual([]);
  },
  // A live turn may take the whole model deadline, and the turn's rows are written after it
  live === undefined ? undefined : live.timeoutMs + 60_000,
);
