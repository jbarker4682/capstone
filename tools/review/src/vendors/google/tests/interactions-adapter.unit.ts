import { GEMINI_4_ARGON } from '@jrb-capstone/ai-models';
import { CONSULT_SCHEMA } from '../../../consult/constants.ts';
import { OUTPUT_SCHEMA } from '../../../critique/constants.ts';
import { classifyHttpFailure } from '../../functions/classify-http-failure.ts';
import { GEMINI_INTERACTIONS } from '../interactions-adapter.ts';

// The streamed Interactions API reply as Google sent it to the #130 probe: thought summaries, the answer in text
// deltas, then interaction.completed with the model, status and usage.
function stream(answer: string, completed: Record<string, unknown> | null): string {
  const half = Math.ceil(answer.length / 2);
  const events: Record<string, unknown>[] = [
    { event_type: 'interaction.created', interaction: { object: 'interaction', model: 'gemini-4-argon' } },
    { event_type: 'step.start', index: 0, step: { type: 'thought' } },
    { event_type: 'step.delta', index: 0, delta: { type: 'thought_summary', content: { type: 'text', text: 'Reading the brief' } } },
    { event_type: 'step.stop', index: 0 },
    { event_type: 'step.start', index: 1, step: { type: 'model_output' } },
    ...[answer.slice(0, half), answer.slice(half)].filter((part) => part !== '').map((text) => ({ event_type: 'step.delta', index: 1, delta: { type: 'text', text } })),
    { event_type: 'step.stop', index: 1 },
    ...(completed === null ? [] : [{ event_type: 'interaction.completed', interaction: completed }]),
  ];
  return `${events.map((event) => `event: ${String(event['event_type'])}\ndata: ${JSON.stringify(event)}\n\n`).join('')}event: done\ndata: [DONE]\n\n`;
}

const USAGE = { total_input_tokens: 14654, total_output_tokens: 5070, total_thought_tokens: 20835 };

describe('the Interactions API (Gemini seat)', () => {
  it('defaults to Gemini 4 Argon at an effort that model documents', () => {
    expect(GEMINI_INTERACTIONS.defaultModel).toBe(GEMINI_4_ARGON);
    expect(GEMINI_4_ARGON.efforts).toContain(GEMINI_INTERACTIONS.defaultEffort);
  });

  it('asks for a streamed, high-effort answer in the schema that Google does not store', () => {
    const schema = { type: 'object' };
    const body: unknown = JSON.parse(
      GEMINI_INTERACTIONS.requestBody({
        model: GEMINI_INTERACTIONS.defaultModel.name,
        effort: 'high',
        prompt: { system: 'Rules.', user: 'Files.' },
        format: { name: 'consult', schema },
      }),
    );
    expect(body).toEqual({
      model: GEMINI_4_ARGON.name,
      system_instruction: 'Rules.',
      input: 'Files.',
      response_format: { type: 'text', mime_type: 'application/json', schema },
      generation_config: { thinking_level: 'high', thinking_summaries: 'auto', max_output_tokens: 65536, seed: 42 },
      stream: true,
      store: false,
    });
  });

  it('sends the bare key in x-goog-api-key, as Google documents', () => {
    expect(GEMINI_INTERACTIONS.keyHeader).toBe('x-goog-api-key');
    expect(GEMINI_INTERACTIONS.keyHeaderValue('gemini-key')).toBe('gemini-key');
  });

  it('reads the answer from the text deltas, with the model, the usage, and the usage as Google sent it', () => {
    const reply = GEMINI_INTERACTIONS.parseReply(stream('{"summary":"ok"}', { status: 'completed', model: 'gemini-4-argon', usage: USAGE }));
    expect(reply).toEqual({ ok: true, content: '{"summary":"ok"}', model: 'gemini-4-argon', outcome: 'ok', billed: 'yes', usage: { input: 14654, output: 5070, reasoning: 20835 }, rawUsage: USAGE, id: undefined });
  });

  it.each([
    ['cut at the output limit', { status: 'incomplete', usage: USAGE }, 'the answer was cut at the output limit', 'cut', 0],
    ['failed', { status: 'failed', usage: USAGE }, 'the interaction ended failed', 'failed', 1],
    ['cancelled', { status: 'cancelled', usage: USAGE }, 'the interaction ended cancelled', 'cancelled', 0],
    ['never completed', null, 'the stream ended before the answer was finished', 'dropped', 4],
  ])('reports an answer that was %s, and how often it is sent again', (_case, completed, problem, outcome, allowance) => {
    const reply = GEMINI_INTERACTIONS.parseReply(stream('{"summary":', completed));
    expect(reply).toMatchObject({ ok: false, problem, outcome, allowance });
  });

  it('reads the first text from the model_output step.start, and the model from interaction.created', () => {
    const events = [
      { event_type: 'interaction.created', interaction: { id: 'int_1', model: 'gemini-4-argon' } },
      { event_type: 'step.start', index: 1, step: { type: 'model_output', content: [{ type: 'text', text: '{"summary":' }] } },
      { event_type: 'step.delta', index: 1, delta: { type: 'text', text: '"ok"}' } },
      { event_type: 'interaction.completed', interaction: { status: 'completed', usage: USAGE } },
    ];
    const reply = GEMINI_INTERACTIONS.parseReply(events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join(''));
    expect(reply).toMatchObject({ ok: true, content: '{"summary":"ok"}', model: 'gemini-4-argon', id: 'int_1' });
  });

  it('keeps the latest usage reported before a stream stopped, and the faults recorded on the interaction', () => {
    const early = { total_input_tokens: 100, total_output_tokens: 10, total_thought_tokens: 5 };
    const later = { total_input_tokens: 100, total_output_tokens: 40, total_thought_tokens: 30 };
    const faults = [{ code: 'tool_failed', message: 'platform fault' }];
    const events = [
      { event_type: 'interaction.status_update', status: 'in_progress', interaction: { usage: early } },
      { event_type: 'step.stop', index: 0, usage: later },
      { event_type: 'interaction.status_update', status: 'in_progress', interaction: { errors: faults } },
    ];
    const reply = GEMINI_INTERACTIONS.parseReply(events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join(''));
    expect(reply).toMatchObject({ ok: false, outcome: 'dropped', allowance: 4, rawUsage: later, usage: { input: 100, output: 40, reasoning: 30 }, errors: faults });
  });

  it.each([
    ['failed', 'failed', 1],
    ['cancelled', 'cancelled', 0],
  ])('ends a stream that stopped after a %s status update as that status said', (status, outcome, allowance) => {
    const reply = GEMINI_INTERACTIONS.parseReply(`data: ${JSON.stringify({ event_type: 'interaction.status_update', status })}\n\n`);
    expect(reply).toMatchObject({ ok: false, outcome, allowance });
  });

  it('does not send the request again after a stream error event with no code', () => {
    const reply = GEMINI_INTERACTIONS.parseReply(`data: ${JSON.stringify({ event_type: 'error', error: { message: 'quota exceeded' } })}\n\n`);
    expect(reply).toEqual({ ok: false, problem: 'the stream reported an error: quota exceeded', outcome: 'stream-error', allowance: 0, billed: 'maybe', usage: { input: undefined, output: undefined, reasoning: undefined } });
  });

  it.each([
    ['rate_limit_exceeded', 'rate-limited', 4],
    ['gateway_timeout', 'timeout', 1],
    ['not_found', 'server-error', 1],
    ['quota_exceeded', 'quota', 0],
  ])('decides a stream error event by its code: %s', (code, outcome, allowance) => {
    const reply = GEMINI_INTERACTIONS.parseReply(`data: ${JSON.stringify({ event_type: 'error', error: { code, message: 'x' } })}\n\n`);
    expect(reply).toMatchObject({ ok: false, outcome, code, allowance, billed: 'maybe' });
  });

  it.each([
    [409, 'aborted', 'aborted', 4],
    [504, 'deadline_exceeded', 'timeout', 1],
    [504, undefined, 'timeout', 1],
    [501, 'unimplemented', 'client-error', 0],
    [429, 'quota_exceeded', 'quota', 0],
    [402, 'payment_required', 'quota', 0],
    [429, 'rate_limit_exceeded', 'rate-limited', 4],
    [503, 'service_unavailable', 'server-error', 4],
    [500, undefined, 'server-error', 4],
    [400, 'invalid_request', 'client-error', 0],
  ])("decides an HTTP %s with code %s by Google's action for it", (status, code, outcome, allowance) => {
    const body = code === undefined ? 'busy' : JSON.stringify({ error: { code, message: 'x' } });
    expect(classifyHttpFailure(GEMINI_INTERACTIONS, status, body)).toEqual({ problem: code === undefined ? `the API answered ${status}` : `the API answered ${status} (${code})`, outcome, code, allowance, billed: 'no' });
  });

  it('reads the code of an error that Google gives as a status name', () => {
    const body = JSON.stringify({ error: { code: 429, message: 'x', status: 'RESOURCE_EXHAUSTED' } });
    expect(classifyHttpFailure(GEMINI_INTERACTIONS, 429, body)).toMatchObject({ outcome: 'rate-limited', code: 'resource_exhausted', allowance: 4 });
  });
});

// Google's Interactions API may refuse `$schema` and `minLength`, so neither schema it is sent has them (#134,
// failure seam 18).
describe('schemas sent to the Interactions API', () => {
  it('leaves $schema and minLength out of both OUTPUT_SCHEMA and CONSULT_SCHEMA', () => {
    for (const schema of [OUTPUT_SCHEMA, CONSULT_SCHEMA]) {
      const serialized = JSON.stringify(schema);
      expect(serialized).not.toContain('"$schema"');
      expect(serialized).not.toContain('"minLength"');
    }
  });
});
