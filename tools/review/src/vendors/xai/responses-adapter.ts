import { GROK_4_7 } from '@jrb-capstone/ai-models';
import { CUT_AT_LIMIT, errorText, failedReply, isRecord, nothingSeen, numberAt, streamEvents, textAt, type ApiReviewAdapter, type Billed, type ErrorDecision, type Reply, type Usage } from '../api-adapter.ts';

// xAI's Responses API, the Grok seat's API for critique-run and consult-run. It streams reasoning summaries while the
// model thinks; Grok's chat completions sent nothing for about 15 minutes, and a network hop dropped the quiet
// connection (#116).

// The visible-answer cap on the Responses API: "`max_output_tokens` caps only the visible answer; reasoning and
// function call tokens do not count toward it. When unset, it defaults to 128,000 tokens"
// (https://docs.x.ai/developers/model-capabilities/text/best-practices.md L263; responses.md L36; #134).
const GROK_OUTPUT_LIMIT = 128000;

// xAI: "Retry `429` and `5xx` responses with exponential backoff" (https://docs.x.ai/developers/model-capabilities/
// text/best-practices.md L277); a 408 is a timeout. Another 4xx would fail again. xAI's errors are decided by the
// HTTP status alone, so the error code is not read.
function httpDecision(_code: string | undefined, status: number | undefined): ErrorDecision {
  if (status === 429) {return { outcome: 'rate-limited', allowance: 4 };}
  if (status === 408) {return { outcome: 'timeout', allowance: 4 };}
  if (status !== undefined && status >= 500) {return { outcome: 'server-error', allowance: 4 };}
  return { outcome: 'client-error', allowance: 0 };
}

function responsesUsage(value: unknown): Usage {
  const usage = isRecord(value) ? value : {};
  const details = isRecord(usage['output_tokens_details']) ? usage['output_tokens_details'] : {};
  const inputDetails = isRecord(usage['input_tokens_details']) ? usage['input_tokens_details'] : {};
  const cached = numberAt(inputDetails, 'cached_tokens');
  return {
    input: numberAt(usage, 'input_tokens'),
    output: numberAt(usage, 'output_tokens'),
    reasoning: numberAt(details, 'reasoning_tokens'),
    ...(cached === undefined ? {} : { cached }),
  };
}

// The text and refusal parts of a completed response's output messages: `output_text`, or `{"type": "refusal",
// "refusal": "The reason for the refusal."}` (https://docs.x.ai/openapi.json,
// #/components/schemas/OutputMessageContent/oneOf/1).
function completedParts(output: unknown): { text: string; refusal: string } {
  const parts = { text: '', refusal: '' };
  const items: unknown[] = Array.isArray(output) ? output : [];
  for (const item of items) {
    const content: unknown = isRecord(item) ? item['content'] : undefined;
    const pieces: unknown[] = Array.isArray(content) ? content : [];
    for (const piece of pieces) {
      if (!isRecord(piece)) {continue;}
      if (piece['type'] === 'refusal' && typeof piece['refusal'] === 'string') {parts.refusal += piece['refusal'];}
      if (piece['type'] === 'output_text' && typeof piece['text'] === 'string') {parts.text += piece['text'];}
    }
  }
  return parts;
}

// The answer from a streamed Responses API reply: the text in response.output_text.delta events, then
// response.completed with the model and usage ("the final `response.completed` event carries the full response",
// best-practices.md L257); response.incomplete, response.failed, or error end it early.
function parseResponses(body: string): Reply {
  const parsed = streamEvents(body);
  if (!parsed.ok) {
    return failedReply({
      seen: nothingSeen(undefined),
      problem: parsed.problem,
      outcome: 'bad-answer',
      allowance: 0,
      billed: 'maybe',
    });
  }
  let content = '';
  let refusal = '';
  let id: string | undefined;
  for (const event of parsed.events) {
    const type = event['type'];
    const response = isRecord(event['response']) ? event['response'] : {};
    id = textAt(response, 'id') ?? id;
    const seen = { usage: responsesUsage(response['usage']), rawUsage: response['usage'], id };
    const billed: Billed = seen.rawUsage !== undefined ? 'yes' : 'maybe';
    if (type === 'response.output_text.delta' && typeof event['delta'] === 'string') {content += event['delta'];}
    if (type === 'response.refusal.delta' && typeof event['delta'] === 'string') {refusal += event['delta'];}
    // A failure after the 200 is an infrastructure failure, retried like a 5xx (owner decision D1, C-K10).
    if (type === 'error') {
      return failedReply({
        seen,
        problem: `the stream reported an error: ${errorText(event['message'] ?? event['error'])}`,
        outcome: 'server-error',
        allowance: 4,
        billed,
        code: textAt(isRecord(event['error']) ? event['error'] : event, 'code'),
      });
    }
    if (type === 'response.failed') {
      return failedReply({
        seen,
        problem: `the stream reported an error: ${errorText(response['error'])}`,
        outcome: 'server-error',
        allowance: 4,
        billed,
        code: textAt(isRecord(response['error']) ? response['error'] : {}, 'code'),
      });
    }
    // "treat responses with `status: "incomplete"` as truncated" (best-practices.md L263): never sent again.
    if (type === 'response.incomplete') {
      const details = isRecord(response['incomplete_details']) ? response['incomplete_details'] : {};
      const reason = textAt(details, 'reason');
      const cut = reason === 'max_output_tokens';
      return failedReply({
        seen,
        problem: cut ? CUT_AT_LIMIT : `the answer is incomplete: ${errorText(details['reason'])}`,
        outcome: cut ? 'cut' : reason === 'content_filter' ? 'blocked' : 'incomplete',
        allowance: 0,
        billed,
        code: reason,
      });
    }
    if (type === 'response.completed') {
      const parts = completedParts(response['output']);
      // The final response repeats what the deltas streamed; it is read only when they sent nothing.
      if (refusal === '') {refusal = parts.refusal;}
      if (content === '') {content = parts.text;}
      if (refusal !== '') {return { ok: false, problem: `the model refused: ${refusal}`, outcome: 'refused', code: 'refusal', allowance: 0, billed: 'yes', refusal, ...seen };}
      if (content === '') {
        return failedReply({
          seen,
          problem: 'the reply has no answer',
          outcome: 'no-answer',
          allowance: 0,
          billed: 'yes',
        });
      }
      return { ok: true, content, model: textAt(response, 'model'), outcome: 'ok', billed: 'yes', ...seen };
    }
  }
  return failedReply({
    seen: nothingSeen(id),
    problem: 'the stream ended before the answer was finished',
    outcome: 'dropped',
    allowance: 4,
    billed: 'maybe',
  });
}

export const GROK_RESPONSES: ApiReviewAdapter = {
  name: 'Grok',
  label: 'Grok (xAI API)',
  url: 'https://api.x.ai/v1/responses',
  keyName: 'XAI_API_KEY',
  // OpenAI-style APIs take the key as `Authorization: Bearer <key>`.
  keyHeader: 'Authorization',
  keyHeaderValue: (key) => `Bearer ${key}`,
  defaultModel: GROK_4_7,
  // "`grok-4.7` defaults to `"high"` … Set the effort explicitly on every request so a default never decides your
  // result" (https://docs.x.ai/developers/model-capabilities/text/best-practices.md L253; reasoning.md L28, L38; #134).
  defaultEffort: 'high',
  // store false: opts out of response retrieval storage; xAI retains API requests and responses 30 days for audit
  // and abuse prevention (https://docs.x.ai/developers/enterprise/security.md L11; responses.md L13, L89).
  requestBody({ model, effort, prompt, format, cacheKey }) {
    return JSON.stringify({
      model,
      input: [
        { role: 'system', content: prompt.system },
        { role: 'user', content: prompt.user },
      ],
      text: { format: { type: 'json_schema', name: format.name, strict: true, schema: format.schema } },
      ...(effort === undefined ? {} : { reasoning: { effort } }),
      temperature: 0.7,
      top_p: 0.95,
      max_output_tokens: GROK_OUTPUT_LIMIT,
      ...(cacheKey === undefined ? {} : { prompt_cache_key: cacheKey }),
      stream: true,
      store: false,
    });
  },
  errorDecision: httpDecision,
  parseReply: parseResponses,
};
