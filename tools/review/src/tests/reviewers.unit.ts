import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CONSULT_SCHEMA } from '../consult-schema.ts';
import { CONSULT_SEATS } from '../consult-seats.ts';
import { OUTPUT_SCHEMA } from '../prompt.ts';
import { classifyHttpFailure, GEMINI_INTERACTIONS, GROK, parseReply, readApiKey, requestBody } from '../reviewers.ts';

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

const usage = { total_input_tokens: 14654, total_output_tokens: 5070, total_thought_tokens: 20835 };

describe('the Interactions API (consult Gemini seat)', () => {
  it('asks for a streamed, high-effort answer in the schema that Google does not store', () => {
    const schema = { type: 'object' };
    const body: unknown = JSON.parse(requestBody(GEMINI_INTERACTIONS, 'gemini-4-argon', 'high', { system: 'Rules.', user: 'Files.' }, { name: 'consult', schema }));
    expect(body).toEqual({
      model: 'gemini-4-argon',
      system_instruction: 'Rules.',
      input: 'Files.',
      response_format: { type: 'text', mime_type: 'application/json', schema },
      generation_config: { thinking_level: 'high', thinking_summaries: 'auto', max_output_tokens: 65536, seed: 42 },
      stream: true,
      store: false,
    });
    expect(GEMINI_INTERACTIONS.keyHeader).toBe('x-goog-api-key');
  });

  it('reads the answer from the text deltas, with the model, the usage, and the usage as Google sent it', () => {
    const reply = parseReply(GEMINI_INTERACTIONS, stream('{"summary":"ok"}', { status: 'completed', model: 'gemini-4-argon', usage }));
    expect(reply).toEqual({ ok: true, content: '{"summary":"ok"}', model: 'gemini-4-argon', outcome: 'ok', billed: 'yes', usage: { input: 14654, output: 5070, reasoning: 20835 }, rawUsage: usage, id: undefined });
  });

  it.each([
    ['cut at the output limit', { status: 'incomplete', usage }, 'the answer was cut at the output limit', 'cut', 0],
    ['failed', { status: 'failed', usage }, 'the interaction ended failed', 'failed', 1],
    ['cancelled', { status: 'cancelled', usage }, 'the interaction ended cancelled', 'cancelled', 0],
    ['never completed', null, 'the stream ended before the answer was finished', 'dropped', 4],
  ])('reports an answer that was %s, and how often it is sent again', (_case, completed, problem, outcome, allowance) => {
    const reply = parseReply(GEMINI_INTERACTIONS, stream('{"summary":', completed));
    expect(reply).toMatchObject({ ok: false, problem, outcome, allowance });
  });

  it('reads the first text from the model_output step.start, and the model from interaction.created', () => {
    const events = [
      { event_type: 'interaction.created', interaction: { id: 'int_1', model: 'gemini-4-argon' } },
      { event_type: 'step.start', index: 1, step: { type: 'model_output', content: [{ type: 'text', text: '{"summary":' }] } },
      { event_type: 'step.delta', index: 1, delta: { type: 'text', text: '"ok"}' } },
      { event_type: 'interaction.completed', interaction: { status: 'completed', usage } },
    ];
    const reply = parseReply(GEMINI_INTERACTIONS, events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join(''));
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
    const reply = parseReply(GEMINI_INTERACTIONS, events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join(''));
    expect(reply).toMatchObject({ ok: false, outcome: 'dropped', allowance: 4, rawUsage: later, usage: { input: 100, output: 40, reasoning: 30 }, errors: faults });
  });

  it.each([
    ['failed', 'failed', 1],
    ['cancelled', 'cancelled', 0],
  ])('ends a stream that stopped after a %s status update as that status said', (status, outcome, allowance) => {
    const reply = parseReply(GEMINI_INTERACTIONS, `data: ${JSON.stringify({ event_type: 'interaction.status_update', status })}\n\n`);
    expect(reply).toMatchObject({ ok: false, outcome, allowance });
  });

  it('does not send the request again after a stream error event with no code', () => {
    const reply = parseReply(GEMINI_INTERACTIONS, `data: ${JSON.stringify({ event_type: 'error', error: { message: 'quota exceeded' } })}\n\n`);
    expect(reply).toEqual({ ok: false, problem: 'the stream reported an error: quota exceeded', outcome: 'stream-error', allowance: 0, billed: 'maybe', usage: { input: undefined, output: undefined, reasoning: undefined } });
  });

  it.each([
    ['rate_limit_exceeded', 'rate-limited', 4],
    ['gateway_timeout', 'timeout', 1],
    ['not_found', 'server-error', 1],
    ['quota_exceeded', 'quota', 0],
  ])('decides a stream error event by its code: %s', (code, outcome, allowance) => {
    const reply = parseReply(GEMINI_INTERACTIONS, `data: ${JSON.stringify({ event_type: 'error', error: { code, message: 'x' } })}\n\n`);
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

describe('readApiKey', () => {
  const hint = 'set XAI_API_KEY_FILE (default ~/.config/capstone/xai-api-key)';
  const folder = () => mkdtempSync(join(tmpdir(), 'review-keys-'));

  it('reads the key from the file the setting names, without its line break', () => {
    const file = join(folder(), 'xai');
    writeFileSync(file, 'xai-key\n');
    expect(readApiKey(GROK, { XAI_API_KEY_FILE: file })).toEqual({ ok: true, key: 'xai-key' });
  });

  it('names the file it checked and why it could not use it', () => {
    const dir = folder();
    const empty = join(dir, 'empty');
    writeFileSync(empty, '\n');
    expect(readApiKey(GROK, { XAI_API_KEY_FILE: join(dir, 'none') })).toEqual({ ok: false, problem: `API key not found: ${join(dir, 'none')} (ENOENT); ${hint}` });
    expect(readApiKey(GROK, { XAI_API_KEY_FILE: dir })).toEqual({ ok: false, problem: `API key not readable: ${dir} (EISDIR); ${hint}` });
    expect(readApiKey(GROK, { XAI_API_KEY_FILE: empty })).toEqual({ ok: false, problem: `API key not found: ${empty} is empty; ${hint}` });
  });

  it('shows a file under HOME with ~, and says when HOME is not set', () => {
    const home = folder();
    mkdirSync(join(home, '.config/capstone'), { recursive: true });
    expect(readApiKey(GROK, { HOME: home })).toEqual({ ok: false, problem: `API key not found: ~/.config/capstone/xai-api-key (ENOENT); ${hint}` });
    expect(readApiKey(GROK, {})).toEqual({ ok: false, problem: `API key not found: HOME is not set; ${hint}` });
  });
});

describe('effort levels', () => {
  it('sends each reviewer and each seat an effort its API documents', () => {
    const sent = [
      ...[GROK, GEMINI_INTERACTIONS].flatMap((reviewer) => (reviewer.defaultEffort === undefined ? [] : [{ name: reviewer.label, effort: reviewer.defaultEffort, levels: reviewer.efforts }])),
      ...CONSULT_SEATS.flatMap((seat) => (seat.effort === undefined ? [] : [{ name: seat.label, effort: seat.effort, levels: seat.efforts }])),
    ];
    expect(sent.map((one) => one.name)).toEqual(['Grok (xAI API)', 'Gemini (Google Interactions API)', 'Grok (xAI API)', 'Gemini (Google Interactions API)', 'Claude (claude -p, subscription)']);
    expect(sent.filter((one) => !one.levels.includes(one.effort))).toEqual([]);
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

describe('the Responses API (Grok)', () => {
  it('asks for a streamed, high-effort answer with the 128,000-token output cap that xAI does not store', () => {
    const schema = { type: 'object' };
    const body: unknown = JSON.parse(requestBody(GROK, GROK.defaultModel, GROK.defaultEffort, { system: 'Rules.', user: 'Files.' }, { name: 'critique', schema }, 'run-grok'));
    expect(body).toEqual({
      model: 'grok-4.7',
      input: [
        { role: 'system', content: 'Rules.' },
        { role: 'user', content: 'Files.' },
      ],
      text: { format: { type: 'json_schema', name: 'critique', strict: true, schema } },
      reasoning: { effort: 'high' },
      temperature: 0.7,
      top_p: 0.95,
      max_output_tokens: 128000,
      prompt_cache_key: 'run-grok',
      stream: true,
      store: false,
    });
  });

  it('keeps the response id and the usage as xAI sent it, cached tokens and cost included', () => {
    const raw = { input_tokens: 900, input_tokens_details: { cached_tokens: 600 }, output_tokens: 300, output_tokens_details: { reasoning_tokens: 200 }, cost_in_usd_ticks: 12345 };
    const events = [
      { type: 'response.created', response: { id: 'resp_1', model: 'grok-4.7', status: 'in_progress' } },
      { type: 'response.output_text.delta', delta: '{"summary":"ok"}' },
      { type: 'response.completed', response: { id: 'resp_1', model: 'grok-4.7', status: 'completed', usage: raw } },
    ];
    const reply = parseReply(GROK, events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join(''));
    expect(reply).toEqual({ ok: true, content: '{"summary":"ok"}', model: 'grok-4.7', outcome: 'ok', billed: 'yes', usage: { input: 900, output: 300, reasoning: 200, cached: 600 }, rawUsage: raw, id: 'resp_1' });
  });

  it('parses SSE events with CRLF line endings, comment keepalives, data: without a space, and multi-line data blocks', () => {
    const raw = [
      ': keepalive comment',
      'event: response.created',
      'data:{"type":"response.created","response":{"id":"resp_crlf","model":"grok-4.7","status":"in_progress"}}',
      '',
      'event: response.output_text.delta',
      'data: {"type":"response.output_text.delta",',
      'data: "delta":"{\\"summary\\":\\"ok\\"}"}',
      '',
      'data: {"type":"response.completed","response":{"id":"resp_crlf","model":"grok-4.7","status":"completed","usage":{"input_tokens":10,"output_tokens":4}}}',
      '',
      'data:[DONE]',
    ].join('\r\n');
    expect(parseReply(GROK, raw)).toMatchObject({
      ok: true,
      content: '{"summary":"ok"}',
      model: 'grok-4.7',
      id: 'resp_crlf',
      usage: { input: 10, output: 4, reasoning: undefined },
    });
  });

  const grok = (events: unknown[]) => parseReply(GROK, events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join(''));

  it('reports a refusal and its reason, and does not send the request again', () => {
    const refusal = { type: 'message', content: [{ type: 'refusal', refusal: 'I cannot help with that.' }] };
    const reply = grok([{ type: 'response.completed', response: { model: 'grok-4.7', status: 'completed', output: [refusal], usage: { input_tokens: 9, output_tokens: 3 } } }]);
    expect(reply).toMatchObject({ ok: false, problem: 'the model refused: I cannot help with that.', outcome: 'refused', refusal: 'I cannot help with that.', allowance: 0, billed: 'yes' });
  });

  it.each([
    ['max_output_tokens', 'cut'],
    ['content_filter', 'blocked'],
    ['max_prompt_tokens', 'incomplete'],
    ['max_time_limit', 'incomplete'],
  ])('does not send an answer incomplete for %s again', (reason, outcome) => {
    const reply = grok([{ type: 'response.incomplete', response: { status: 'incomplete', incomplete_details: { reason } } }]);
    expect(reply).toMatchObject({ ok: false, outcome, code: reason, allowance: 0 });
  });

  it.each([
    ['an error event', { type: 'error', code: 'internal_error', message: 'overloaded' }, 'the stream reported an error: overloaded'],
    ['a failed response', { type: 'response.failed', response: { error: { code: 'server_error', message: 'server error' } } }, 'the stream reported an error: server error'],
  ])('sends the request again after %s, as after a 5xx', (_case, event, problem) => {
    expect(grok([event])).toMatchObject({ ok: false, problem, outcome: 'server-error', allowance: 4 });
  });

  it.each([
    [429, 'rate-limited', 4],
    [408, 'timeout', 4],
    [500, 'server-error', 4],
    [401, 'client-error', 0],
  ])('decides an HTTP %s', (status, outcome, allowance) => {
    expect(classifyHttpFailure(GROK, status, '{"error":"x"}')).toEqual({ problem: `the API answered ${status}`, outcome, code: undefined, allowance, billed: 'no' });
  });
});
