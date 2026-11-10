import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Prompt } from './prompt.ts';
import { errorFields } from './with-run-folder.ts';

// Each plan reviewer is a model from another family than the author's, reached through its provider's API
// with every file inline (ADR 0047). grok's CLI cut large prompts (#53) and often answered from the file names
// without reading them (#70, #106, #116).
export type Reviewer = {
  name: string;
  // How the record names the reviewer and its provider.
  label: string;
  url: string;
  keyVariable: string;
  keyFileName: string;
  // The header the key goes in: OpenAI-style APIs take `Authorization: Bearer <key>`, Google's own APIs take
  // `x-goog-api-key: <key>`.
  keyHeader: 'Authorization' | 'x-goog-api-key';
  defaultModel: string;
  // The effort sent when critique-run gets no --effort; undefined leaves the model's own default.
  defaultEffort: string | undefined;
  // The effort levels the API's documentation lists for the default model; any other is refused before a request
  // (#134, failure seam 32).
  efforts: readonly string[];
  // The API the request goes to; both stream server-sent events. responses: the Responses API, which streams
  // reasoning summaries while the model thinks; Grok's chat completions send nothing for about 15 minutes, and a
  // network hop drops the quiet connection (#116).
  // interactions: Google's Interactions API, which streams thought summaries every few seconds at high effort
  // (#130: one spec 011 brief, 236 s of thinking, no gap over 5 s), where the chat endpoint sent nothing for 32 minutes.
  api: 'responses' | 'interactions';
  // Fields this provider needs besides the shared ones.
  extra: Record<string, unknown>;
};

// The output cap of one streamed Interactions call, thinking included: "`background: false`, `max_output_tokens`
// not set | 65,536 tokens" (https://aistudio.google.com/docs/long-decode.md, Output limits; #134). It is sent
// anyway so the request names it. The 32,768 that `gemini-api models get` reports is a non-streamed call's cap.
// There is no separate thinking budget: `thinking_budget` in generation_config is refused (400, #132).
const GEMINI_OUTPUT_LIMIT = 65536;

// Fixed decoding seed sent on every Gemini Interactions request for reproducibility (#134, failure seam 31).
const GEMINI_SEED = 42;

// The visible-answer cap on the Responses API: "`max_output_tokens` caps only the visible answer; reasoning and
// function call tokens do not count toward it. When unset, it defaults to 128,000 tokens"
// (https://docs.x.ai/developers/model-capabilities/text/best-practices.md L263; responses.md L36; #134).
const GROK_OUTPUT_LIMIT = 128000;

// The problem every parser reports for an answer that ran into the output limit.
export const CUT_AT_LIMIT = 'the answer was cut at the output limit';

export const GROK: Reviewer = {
  name: 'Grok',
  label: 'Grok (xAI API)',
  url: 'https://api.x.ai/v1/responses',
  keyVariable: 'XAI_API_KEY_FILE',
  keyFileName: 'xai-api-key',
  keyHeader: 'Authorization',
  defaultModel: 'grok-4.7',
  // "`grok-4.7` defaults to `"high"` … Set the effort explicitly on every request so a default never decides your
  // result" (https://docs.x.ai/developers/model-capabilities/text/best-practices.md L253; reasoning.md L28, L38; #134).
  defaultEffort: 'high',
  // "`grok-4.7` | `reasoning.effort`: `"low"` / `"medium"` / `"high"` (default) / `"xhigh"`"
  // (https://docs.x.ai/developers/model-capabilities/text/reasoning.md, L145).
  efforts: ['low', 'medium', 'high', 'xhigh'],
  api: 'responses',
  extra: {},
};

// The Gemini seat for critique-run and consult-run (#130, #134).
export const GEMINI_INTERACTIONS: Reviewer = {
  name: 'Gemini',
  label: 'Gemini (Google Interactions API)',
  url: 'https://generativelanguage.googleapis.com/v1beta/interactions',
  keyVariable: 'GEMINI_API_KEY_FILE',
  keyFileName: 'gemini-api-key',
  keyHeader: 'x-goog-api-key',
  defaultModel: 'gemini-4-argon',
  // High: "Complex reasoning, hard math and science, and the most difficult code or agent tasks"
  // (https://aistudio.google.com/docs/latest-model.md, thinking levels; #134). The T059 run cut at high was
  // under a 32,768 cap, half the documented one (#132).
  defaultEffort: 'high',
  // "gemini-4-argon | On (medium) | low, medium, high" (https://aistudio.google.com/docs/thinking.md, L644).
  efforts: ['low', 'medium', 'high'],
  api: 'interactions',
  extra: {},
};

// A streamed answer with no data this long was dropped on the way (#116). Google: "Set HTTP read timeouts to 15 to
// 20 minutes per stream" (long-decode.md L358); xAI: "Set the client timeout to at least 900 seconds"
// (https://docs.x.ai/developers/model-capabilities/text/best-practices.md L259; #134).
export const IDLE_MS = 15 * 60 * 1000;


export function keyFileHint(reviewer: Reviewer): string {
  return `set ${reviewer.keyVariable} (default ~/.config/capstone/${reviewer.keyFileName})`;
}

export type KeyRead = { ok: true; key: string } | { ok: false; problem: string };

// The key comes from a file (ADR 0043), never from the environment itself, and is only ever sent as a header.
// A problem names the file as checked, with ~ for HOME so the owner's home path stays out of committed run logs,
// and why it could not be used: missing (ENOENT), unreadable (EACCES, which is also how a sandbox can hide a file),
// a folder (EISDIR), or empty (#134, failure seam 31).
export function readApiKey(reviewer: Reviewer, env: NodeJS.ProcessEnv): KeyRead {
  const named = env[reviewer.keyVariable];
  const home = env['HOME'];
  const hint = keyFileHint(reviewer);
  const file = named !== undefined && named !== '' ? named : home === undefined ? undefined : join(home, '.config/capstone', reviewer.keyFileName);
  if (file === undefined) return { ok: false, problem: `API key not found: HOME is not set; ${hint}` };
  const shown = home !== undefined && home !== '' && file.startsWith(`${home}/`) ? `~${file.slice(home.length)}` : file;
  let key: string;
  try {
    key = readFileSync(file, 'utf8').trim();
  } catch (error) {
    const code = errorFields(error)['code'];
    const reason = typeof code === 'string' ? code : error instanceof Error ? error.message : String(error);
    return { ok: false, problem: `API key ${code === 'ENOENT' ? 'not found' : 'not readable'}: ${shown} (${reason}); ${hint}` };
  }
  return key === '' ? { ok: false, problem: `API key not found: ${shown} is empty; ${hint}` } : { ok: true, key };
}

// The JSON Schema an answer must match, and the name the APIs give it.
export type AnswerFormat = { name: string; schema: Readonly<Record<string, unknown>> };

export function requestBody(reviewer: Reviewer, model: string, effort: string | undefined, prompt: Prompt, format: AnswerFormat, cacheKey?: string): string {
  const messages = [
    { role: 'system', content: prompt.system },
    { role: 'user', content: prompt.user },
  ];
  if (reviewer.api === 'interactions') {
    // store false: opts out of Interactions storage and Google AI Studio logs; the interaction then has no id to
    // fetch later (#130). Paid Services retain prompts and outputs 55 days solely for abuse monitoring
    // (https://ai.google.dev/gemini-api/docs/usage-policies.md L31-41; logs-datasets.md L67). The effort is
    // Gemini's thinking level, one of the reviewer's `efforts`.
    return JSON.stringify({
      model,
      system_instruction: prompt.system,
      input: prompt.user,
      response_format: { type: 'text', mime_type: 'application/json', schema: format.schema },
      generation_config: { ...(effort === undefined ? {} : { thinking_level: effort }), thinking_summaries: 'auto', max_output_tokens: GEMINI_OUTPUT_LIMIT, seed: GEMINI_SEED },
      ...reviewer.extra,
      stream: true,
      store: false,
    });
  }
  // store false: opts out of response retrieval storage; xAI retains API requests and responses 30 days for audit
  // and abuse prevention (https://docs.x.ai/developers/enterprise/security.md L11; responses.md L13, L89).
  return JSON.stringify({
    model,
    input: messages,
    text: { format: { type: 'json_schema', name: format.name, strict: true, schema: format.schema } },
    ...(effort === undefined ? {} : { reasoning: { effort } }),
    temperature: 0.7,
    top_p: 0.95,
    max_output_tokens: GROK_OUTPUT_LIMIT,
    ...(cacheKey === undefined ? {} : { prompt_cache_key: cacheKey }),
    ...reviewer.extra,
    stream: true,
    store: false,
  });
}

export type Usage = { input: number | undefined; output: number | undefined; reasoning: number | undefined; cached?: number | undefined };
// Whether an attempt was billed, as far as the client can tell: `yes` when usage came back on a finished turn, `no`
// when the request failed before a 200 ("If your request fails with a 400 or 500 error, you won't be charged",
// https://aistudio.google.com/docs/billing.md L575-576), `maybe` when a 200 stream ended without its final usage.
export type Billed = 'yes' | 'no' | 'maybe';

// A non-200 reply: its outcome, the provider's error code, and how many retries that outcome allows (#134).
export type HttpFailure = { problem: string; outcome: string; code: string | undefined; allowance: number; billed: Billed };

// `rawUsage` is the provider's usage object as sent (xAI's cached_tokens and cost_in_usd_ticks, Google's other
// counts; failure seam 13), `id` the response's id for provider support, `errors` the interaction's own
// diagnostic faults. A failure names its `outcome` and the retries it allows (`allowance`: 0, 1 or 4; #134).
export type Reply = (
  | { ok: true; content: string; model: string | undefined; outcome: 'ok'; billed: 'yes' }
  | { ok: false; problem: string; outcome: string; code?: string | undefined; allowance: number; billed: Billed; refusal?: string | undefined }
) & { usage: Usage; rawUsage: unknown; id: string | undefined; errors?: unknown };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function numberAt(record: Record<string, unknown>, key: string): number | undefined {
  const value = record[key];
  return typeof value === 'number' ? value : undefined;
}

const NO_USAGE: Usage = { input: undefined, output: undefined, reasoning: undefined };

// What a reply showed besides its answer, kept with a failure as with an answer.
type Seen = { usage: Usage; rawUsage: unknown; id: string | undefined; errors?: unknown };

function nothingSeen(id: string | undefined): Seen {
  return { usage: NO_USAGE, rawUsage: undefined, id };
}

function failed(seen: Seen, problem: string, outcome: string, allowance: number, billed: Billed, code?: string | undefined): Reply {
  return { ok: false, problem, outcome, ...(code === undefined ? {} : { code }), allowance, billed, ...seen };
}

function textAt(record: Record<string, unknown>, key: string): string | undefined {
  const value = record[key];
  return typeof value === 'string' ? value : undefined;
}

function errorText(value: unknown): string {
  if (isRecord(value) && typeof value['message'] === 'string') return value['message'];
  return typeof value === 'string' ? value : JSON.stringify(value);
}

type Decision = { outcome: string; allowance: number };

const GEMINI_SERVER_CODES = new Set(['api_error', 'internal_server_error', 'service_unavailable', 'unavailable', 'bad_gateway']);
const GEMINI_BLOCKED_CODES = new Set(['safety', 'recitation', 'blocklist', 'prohibited_content', 'spii', 'language', 'language_unsupported', 'image_safety', 'jailbreak', 'content_filter', 'content_blocked']);

// Google's action for each error code, the same for an HTTP reply and a stream's error event, which carries "the
// same `code` and `message` structure" (https://aistudio.google.com/docs/api-errors.md L111). A code it does not
// list "falls back to the `snake_case` version of the HTTP status" (L39). The owner settled `deadline_exceeded`
// (one retry, D2) and `aborted` (four, D3) (#134, commit-3-plan.md).
function geminiErrorDecision(code: string | undefined, status: number | undefined, midStream: boolean): Decision {
  if (code === 'rate_limit_exceeded' || code === 'too_many_requests' || code === 'resource_exhausted') return { outcome: 'rate-limited', allowance: 4 };
  // "Wait until the quota resets": no retry inside a run can pass.
  if (code === 'quota_exceeded' || code === 'payment_required' || status === 402) return { outcome: 'quota', allowance: 0 };
  if (code === 'aborted') return { outcome: 'aborted', allowance: 4 };
  if (code === 'deadline_exceeded' || code === 'gateway_timeout' || (code === undefined && status === 504)) return { outcome: 'timeout', allowance: 1 };
  if (code === 'request_timeout' || (code === undefined && status === 408)) return { outcome: 'timeout', allowance: 4 };
  if (code !== undefined && GEMINI_SERVER_CODES.has(code)) return { outcome: 'server-error', allowance: 4 };
  // A model that is not found in the middle of a stream (L117).
  if (midStream && code === 'not_found') return { outcome: 'server-error', allowance: 1 };
  if (code === 'unimplemented' || code === 'not_implemented' || status === 501) return { outcome: 'client-error', allowance: 0 };
  if (code === 'cancelled' || status === 499) return { outcome: 'cancelled', allowance: 0 };
  // "Modify your input and retry": the same request would be blocked again.
  if (code !== undefined && GEMINI_BLOCKED_CODES.has(code)) return { outcome: 'blocked', allowance: 0 };
  if (code === undefined) {
    if (status === 429) return { outcome: 'rate-limited', allowance: 4 };
    if (status !== undefined && status >= 500) return { outcome: 'server-error', allowance: 4 };
    return { outcome: midStream ? 'stream-error' : 'client-error', allowance: 0 };
  }
  return { outcome: 'client-error', allowance: 0 };
}

// xAI: "Retry `429` and `5xx` responses with exponential backoff" (https://docs.x.ai/developers/model-capabilities/
// text/best-practices.md L277); a 408 is a timeout. Another 4xx would fail again.
function httpDecision(status: number | undefined): Decision {
  if (status === 429) return { outcome: 'rate-limited', allowance: 4 };
  if (status === 408) return { outcome: 'timeout', allowance: 4 };
  if (status !== undefined && status >= 500) return { outcome: 'server-error', allowance: 4 };
  return { outcome: 'client-error', allowance: 0 };
}

// The error code in an HTTP error body: the Interactions API sends a string `error.code`; Google's other APIs send
// a numeric `code` beside a `status` such as RESOURCE_EXHAUSTED, which is used lower-cased.
function errorCode(body: string): string | undefined {
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    return undefined;
  }
  const error = isRecord(parsed) && isRecord(parsed['error']) ? parsed['error'] : undefined;
  if (error === undefined) return undefined;
  const code = error['code'];
  if (typeof code === 'string') return code;
  const status = error['status'];
  return typeof code === 'number' && typeof status === 'string' ? status.toLowerCase() : undefined;
}

// A reply other than 200, before any stream: nothing was generated, so nothing was billed.
export function classifyHttpFailure(reviewer: Reviewer, status: number | undefined, body: string): HttpFailure {
  const code = errorCode(body);
  const problem = code === undefined ? `the API answered ${status ?? '?'}` : `the API answered ${status ?? '?'} (${code})`;
  const decision = reviewer.api === 'interactions' ? geminiErrorDecision(code, status, false) : httpDecision(status);
  return { problem, ...decision, code, billed: 'no' };
}

export function parseReply(reviewer: Reviewer, body: string): Reply {
  return reviewer.api === 'interactions' ? parseInteractions(body) : parseResponses(body);
}

type Events = { ok: true; events: Record<string, unknown>[] } | { ok: false; problem: string };

// Server-sent events per WHATWG HTML §9.2.5: lines end at CRLF, LF or CR; blank lines dispatch an event; colon
// lines are comments; multiple `data` lines in one event join with LF before JSON.parse, without the closing
// `[DONE]`.
function streamEvents(body: string): Events {
  const blocks: string[] = [];
  let dataLines: string[] = [];
  for (const line of body.split(/\r\n|\r|\n/)) {
    if (line === '') {
      if (dataLines.length > 0) {
        blocks.push(dataLines.join('\n').trim());
        dataLines = [];
      }
    } else if (line.startsWith(':')) {
      // Comment line; ignore.
    } else if (line === 'data' || line.startsWith('data:')) {
      const raw = line === 'data' ? '' : line.slice(5);
      dataLines.push(raw.startsWith(' ') ? raw.slice(1) : raw);
    }
  }
  if (dataLines.length > 0) blocks.push(dataLines.join('\n').trim());
  if (blocks.length === 0) return { ok: false, problem: 'the reply is not a stream' };
  const events: Record<string, unknown>[] = [];
  for (const block of blocks) {
    if (block === '[DONE]') continue;
    let event: unknown;
    try {
      event = JSON.parse(block);
    } catch {
      return { ok: false, problem: 'the stream has an event that is not JSON' };
    }
    if (isRecord(event)) events.push(event);
  }
  return { ok: true, events };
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
      if (!isRecord(piece)) continue;
      if (piece['type'] === 'refusal' && typeof piece['refusal'] === 'string') parts.refusal += piece['refusal'];
      if (piece['type'] === 'output_text' && typeof piece['text'] === 'string') parts.text += piece['text'];
    }
  }
  return parts;
}

// The answer from a streamed Responses API reply: the text in response.output_text.delta events, then
// response.completed with the model and usage ("the final `response.completed` event carries the full response",
// best-practices.md L257); response.incomplete, response.failed, or error end it early.
function parseResponses(body: string): Reply {
  const parsed = streamEvents(body);
  if (!parsed.ok) return failed(nothingSeen(undefined), parsed.problem, 'bad-answer', 0, 'maybe');
  let content = '';
  let refusal = '';
  let id: string | undefined;
  for (const event of parsed.events) {
    const type = event['type'];
    const response = isRecord(event['response']) ? event['response'] : {};
    id = textAt(response, 'id') ?? id;
    const seen = { usage: responsesUsage(response['usage']), rawUsage: response['usage'], id };
    const billed: Billed = seen.rawUsage !== undefined ? 'yes' : 'maybe';
    if (type === 'response.output_text.delta' && typeof event['delta'] === 'string') content += event['delta'];
    if (type === 'response.refusal.delta' && typeof event['delta'] === 'string') refusal += event['delta'];
    // A failure after the 200 is an infrastructure failure, retried like a 5xx (owner decision D1, C-K10).
    if (type === 'error') {
      const code = textAt(isRecord(event['error']) ? event['error'] : event, 'code');
      return failed(seen, `the stream reported an error: ${errorText(event['message'] ?? event['error'])}`, 'server-error', 4, billed, code);
    }
    if (type === 'response.failed') {
      const code = textAt(isRecord(response['error']) ? response['error'] : {}, 'code');
      return failed(seen, `the stream reported an error: ${errorText(response['error'])}`, 'server-error', 4, billed, code);
    }
    // "treat responses with `status: "incomplete"` as truncated" (best-practices.md L263): never sent again.
    if (type === 'response.incomplete') {
      const details = isRecord(response['incomplete_details']) ? response['incomplete_details'] : {};
      const reason = textAt(details, 'reason');
      const cut = reason === 'max_output_tokens';
      return failed(seen, cut ? CUT_AT_LIMIT : `the answer is incomplete: ${errorText(details['reason'])}`, cut ? 'cut' : reason === 'content_filter' ? 'blocked' : 'incomplete', 0, billed, reason);
    }
    if (type === 'response.completed') {
      const parts = completedParts(response['output']);
      // The final response repeats what the deltas streamed; it is read only when they sent nothing.
      if (refusal === '') refusal = parts.refusal;
      if (content === '') content = parts.text;
      if (refusal !== '') return { ok: false, problem: `the model refused: ${refusal}`, outcome: 'refused', code: 'refusal', allowance: 0, billed: 'yes', refusal, ...seen };
      if (content === '') return failed(seen, 'the reply has no answer', 'no-answer', 0, 'yes');
      return { ok: true, content, model: textAt(response, 'model'), outcome: 'ok', billed: 'yes', ...seen };
    }
  }
  return failed(nothingSeen(id), 'the stream ended before the answer was finished', 'dropped', 4, 'maybe');
}

function interactionsUsage(value: unknown): Usage {
  const usage = isRecord(value) ? value : {};
  const cached = numberAt(usage, 'total_cached_tokens');
  return {
    input: numberAt(usage, 'total_input_tokens'),
    output: numberAt(usage, 'total_output_tokens'),
    reasoning: numberAt(usage, 'total_thought_tokens'),
    ...(cached === undefined ? {} : { cached }),
  };
}

// The text of a model_output step.start, where the answer's first text can come (interactions-breaking-changes-
// may-2026.md L653-654): `text`, or `content` as one text part or a list of them.
function stepText(step: Record<string, unknown>): string {
  if (typeof step['text'] === 'string') return step['text'];
  const content = step['content'];
  if (isRecord(content)) return typeof content['text'] === 'string' ? content['text'] : '';
  const parts: unknown[] = Array.isArray(content) ? content : [];
  return parts.map((part) => (isRecord(part) && part['type'] === 'text' && typeof part['text'] === 'string' ? part['text'] : '')).join('');
}

// The answer from a streamed Interactions API reply (#130): thought summaries, then the answer in step.start and
// step.delta events of type text, then interaction.completed with the model, the final status and the usage.
// Every event is read to the end, so usage reported after an error event is kept.
function parseInteractions(body: string): Reply {
  const parsed = streamEvents(body);
  if (!parsed.ok) return failed(nothingSeen(undefined), parsed.problem, 'bad-answer', 0, 'maybe');
  let content = '';
  let id: string | undefined;
  let createdModel: string | undefined;
  let usage = NO_USAGE;
  let rawUsage: unknown;
  let lastStatus: string | undefined;
  let errors: unknown;
  let streamError: unknown;
  let completed: Record<string, unknown> | undefined;
  for (const event of parsed.events) {
    const type = event['event_type'];
    const delta = isRecord(event['delta']) ? event['delta'] : {};
    const interaction = isRecord(event['interaction']) ? event['interaction'] : {};
    const step = isRecord(event['step']) ? event['step'] : {};
    id = textAt(interaction, 'id') ?? textAt(event, 'interaction_id') ?? id;
    // interaction.completed can come without `model` (interactions-breaking-changes-may-2026.md L663);
    // interaction.created "Contains the interaction ID, model, and initial status" (streaming.md L215).
    if (type === 'interaction.created') createdModel = textAt(interaction, 'model') ?? createdModel;
    // Usage is cumulative: the latest report is the whole, never a part to add (long-decode.md L414).
    const reported = isRecord(interaction['usage']) ? interaction['usage'] : isRecord(event['usage']) ? event['usage'] : undefined;
    if (reported !== undefined) {
      rawUsage = reported;
      usage = interactionsUsage(reported);
    }
    if (type === 'interaction.status_update') lastStatus = textAt(event, 'status') ?? textAt(interaction, 'status') ?? lastStatus;
    const faults = interaction['errors'];
    if (Array.isArray(faults) && faults.length > 0) errors = faults;
    if (type === 'step.start' && step['type'] === 'model_output') content += stepText(step);
    if (type === 'step.delta' && delta['type'] === 'text' && typeof delta['text'] === 'string') content += delta['text'];
    if ((type === 'error' || event['error'] !== undefined) && streamError === undefined) streamError = event['error'];
    if (type === 'interaction.completed') completed = interaction;
  }
  const seen: Seen = { usage, rawUsage, id, ...(errors === undefined ? {} : { errors }) };
  if (streamError !== undefined) {
    const code = isRecord(streamError) ? textAt(streamError, 'code') : undefined;
    const decision = geminiErrorDecision(code, undefined, true);
    return failed(seen, `the stream reported an error: ${errorText(streamError)}`, decision.outcome, decision.allowance, 'maybe', code);
  }
  if (completed !== undefined) {
    const status = textAt(completed, 'status');
    if (status === 'incomplete') return failed(seen, CUT_AT_LIMIT, 'cut', 0, 'yes', 'incomplete');
    // "Retry the request. If it fails again, share the interaction `id` with support" (long-decode.md L376); the
    // work done is billed (L421).
    if (status === 'failed') return failed(seen, 'the interaction ended failed', 'failed', 1, 'yes', 'failed');
    if (status === 'cancelled') return failed(seen, 'the interaction ended cancelled', 'cancelled', 0, 'yes', 'cancelled');
    if (status !== 'completed') return failed(seen, `the interaction ended ${errorText(completed['status'])}`, 'incomplete', 0, 'yes', status);
    if (content === '') return failed(seen, 'the reply has no answer', 'no-answer', 0, 'yes');
    return { ok: true, content, model: textAt(completed, 'model') ?? createdModel, outcome: 'ok', billed: 'yes', ...seen };
  }
  // A stream that stopped after a terminal status_update ends as that status said.
  const partBilled: Billed = rawUsage !== undefined ? 'yes' : 'maybe';
  if (lastStatus === 'failed') return failed(seen, 'the interaction ended failed', 'failed', 1, partBilled, 'failed');
  if (lastStatus === 'incomplete') return failed(seen, CUT_AT_LIMIT, 'cut', 0, partBilled, 'incomplete');
  if (lastStatus === 'cancelled') return failed(seen, 'the interaction ended cancelled', 'cancelled', 0, partBilled, 'cancelled');
  return failed(seen, 'the stream ended before the answer was finished', 'dropped', 4, 'maybe');
}
