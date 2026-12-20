import { GROK_4_7 } from '@jrb-capstone/ai-models';
import { classifyHttpFailure } from '../../functions/classify-http-failure.ts';
import { GROK_RESPONSES } from '../responses-adapter.ts';

describe('the Responses API (Grok)', () => {
  it('defaults to Grok 4.7 at an effort that model documents', () => {
    expect(GROK_RESPONSES.defaultModel).toBe(GROK_4_7);
    expect(GROK_4_7.efforts).toContain(GROK_RESPONSES.defaultEffort);
  });

  it('asks for a streamed, high-effort answer with the 128,000-token output cap that xAI does not store', () => {
    const schema = { type: 'object' };
    const body: unknown = JSON.parse(
      GROK_RESPONSES.requestBody({
        model: GROK_RESPONSES.defaultModel.name,
        effort: GROK_RESPONSES.defaultEffort,
        prompt: { system: 'Rules.', user: 'Files.' },
        format: { name: 'critique', schema },
        cacheKey: 'run-grok',
      }),
    );
    expect(body).toEqual({
      model: GROK_4_7.name,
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

  it('sends the key as a bearer token in Authorization, as xAI documents', () => {
    expect(GROK_RESPONSES.keyHeader).toBe('Authorization');
    expect(GROK_RESPONSES.keyHeaderValue('xai-key')).toBe('Bearer xai-key');
  });

  it('keeps the response id and the usage as xAI sent it, cached tokens and cost included', () => {
    const raw = { input_tokens: 900, input_tokens_details: { cached_tokens: 600 }, output_tokens: 300, output_tokens_details: { reasoning_tokens: 200 }, cost_in_usd_ticks: 12345 };
    const events = [
      { type: 'response.created', response: { id: 'resp_1', model: 'grok-4.7', status: 'in_progress' } },
      { type: 'response.output_text.delta', delta: '{"summary":"ok"}' },
      { type: 'response.completed', response: { id: 'resp_1', model: 'grok-4.7', status: 'completed', usage: raw } },
    ];
    const reply = GROK_RESPONSES.parseReply(events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join(''));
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
    expect(GROK_RESPONSES.parseReply(raw)).toMatchObject({
      ok: true,
      content: '{"summary":"ok"}',
      model: 'grok-4.7',
      id: 'resp_crlf',
      usage: { input: 10, output: 4, reasoning: undefined },
    });
  });

  const grok = (events: unknown[]) => GROK_RESPONSES.parseReply(events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join(''));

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
    expect(classifyHttpFailure(GROK_RESPONSES, status, '{"error":"x"}')).toEqual({ problem: `the API answered ${status}`, outcome, code: undefined, allowance, billed: 'no' });
  });
});
