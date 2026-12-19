import type { IncomingHttpHeaders } from 'node:http';
import { relative } from 'node:path';
import type { Io } from '../types.ts';
import type { Sink } from '../exec.ts';
import type { Prompt } from '../prompt-files.ts';
import { classifyHttpFailure, IDLE_MS, readApiKey, type AnswerFormat, type ApiReviewAdapter, type Billed, type Usage } from './api-adapter.ts';
import { errorFields, openAttempt, sha256, type AttemptFolder } from '../run-folder.ts';

// Shared by critique-run and consult-run: one API reviewer's answer, with retries.

export type Parsed<T> = { ok: true; result: T } | { ok: false; problem: string };

export type Ask<T> = {
  adapter: ApiReviewAdapter;
  model: string;
  effort: string | undefined;
  prompt: Prompt;
  format: AnswerFormat;
  parse: (content: string) => Parsed<T>;
  // This reviewer's folder for the round: each attempt keeps all of its data in attempt-<n>/ there (#134).
  folder: string;
  // Sent as xAI's prompt_cache_key, so every attempt and round of one seat in a run reaches the same cache (#134).
  cacheKey?: string | undefined;
};

// One attempt as a record lists it; everything it sent and received is in `folder` (relative to the repository
// root). `outcome` names how it ended, `code` is the provider's error code, `retry` whether that outcome is sent
// again, and `wait_ms` the wait before the next attempt when there is one (#134).
export type AttemptSummary = {
  attempt: number;
  folder: string;
  seconds: number;
  outcome?: string;
  code?: string;
  billed?: Billed;
  problem?: string;
  retry?: boolean;
  wait_ms?: number;
};

export type Answer<T> = { adapter: ApiReviewAdapter; attempts: AttemptSummary[] } & ({ ok: true; model: string; result: T; usage: Usage } | { ok: false; problem: string });

// A failed attempt: how it ended and how many retries that outcome allows (0, 1 or 4).
export type Failure = { problem: string; outcome: string; code?: string | undefined; allowance: number; billed: Billed; seconds: number };

// `meta` is the attempt's meta.json before the retry decision is added to it.
type Attempt<T> = ({ ok: true; model: string; result: T; usage: Usage; seconds: number } | ({ ok: false } & Failure)) & { meta: Record<string, unknown> };

// A failed attempt is sent again up to MAX_RETRIES times, as far as its outcome allows, after waits of
// BACKOFF_SECONDS plus up to a second of random jitter: Google's SDK (python-genai _api_client.py L670-686) and
// xAI's example (rate-limits.md L80-91: max_retries=5, wait = 2 ** attempt) (#134).
export const MAX_RETRIES = 4;
export const ATTEMPTS = MAX_RETRIES + 1;
export const BACKOFF_SECONDS: readonly number[] = [1, 2, 4, 8];

// The wait before the retry that follows attempt `attemptNumber`.
export function retryWaitMs(attemptNumber: number, random: () => number): number {
  const base = (BACKOFF_SECONDS[attemptNumber - 1] ?? 8) * 1000;
  return base + Math.floor(random() * 1000);
}

export type RetryDecision = { retry: boolean; willRetry: boolean; waitMs: number | undefined };

// `retry`: the outcome is one that is sent again. `willRetry`: this attempt is, because the outcome allows another
// retry.
export function retryDecision(io: Io, attemptNumber: number, allowance: number): RetryDecision {
  const willRetry = attemptNumber <= allowance;
  const waitMs = willRetry ? retryWaitMs(attemptNumber, io.random) : undefined;
  return { retry: allowance > 0, willRetry, waitMs };
}

// What meta.json adds for an answer, and for a failure with its retry decision.
export const OK_FIELDS = { ok: true, outcome: 'ok', code: null, billed: 'yes', wait_ms: null };

export function failedFields(failure: Failure, decision: RetryDecision): Record<string, unknown> {
  return { ok: false, problem: failure.problem, outcome: failure.outcome, code: failure.code ?? null, billed: failure.billed, retry: decision.retry, wait_ms: decision.willRetry ? (decision.waitMs ?? null) : null };
}

export function okSummary(attempt: number, folder: string, seconds: number): AttemptSummary {
  return { attempt, folder, seconds, outcome: 'ok', billed: 'yes' };
}

export function failedSummary(attempt: number, folder: string, failure: Failure, decision: RetryDecision): AttemptSummary {
  return {
    attempt,
    folder,
    seconds: failure.seconds,
    outcome: failure.outcome,
    ...(failure.code === undefined ? {} : { code: failure.code }),
    billed: failure.billed,
    problem: failure.problem,
    retry: decision.retry,
    ...(decision.willRetry && decision.waitMs !== undefined ? { wait_ms: decision.waitMs } : {}),
  };
}

export function metaJson(meta: Record<string, unknown>): string {
  return `${JSON.stringify(meta, null, 2)}\n`;
}

function count(value: number | undefined): string {
  return value === undefined ? '?' : String(value);
}

export function tokens(usage: Usage): string {
  return `tokens ${count(usage.input)} in / ${count(usage.output)} out / ${count(usage.reasoning)} reasoning`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// Where in the reply a failure came: what arrived says whether the server answered at all (failure seam 8).
function phase(status: number | undefined, bytes: number): string {
  if (status === undefined) {return 'before the response';}
  return bytes === 0 ? 'after the headers' : `after ${bytes} bytes`;
}

// Send one attempt and record all of it: the request, the status and headers, every chunk as it arrives, how it
// ended, and what was made of it for meta.json. The reply is parsed from exactly the bytes recorded.
async function attempt<T>(io: Io, ask: Ask<T>, request: { key: string; body: string }, files: AttemptFolder, number: number): Promise<Attempt<T>> {
  const { adapter } = ask;
  const label = `${adapter.name} attempt ${number}`;
  const started = io.now().getTime();
  const seconds = () => Math.round((io.now().getTime() - started) / 1000);
  const requestSha = sha256(request.body);
  // Filled by the sink while the reply arrives.
  const got: { status: number | undefined; headers: IncomingHttpHeaders | undefined; chunks: Buffer[] } = { status: undefined, headers: undefined, chunks: [] };
  const received = () => got.chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const meta = (elapsed: number, more: Record<string, unknown>): Record<string, unknown> => ({ seat: adapter.name, attempt: number, url: adapter.url, model: ask.model, effort: ask.effort ?? null, request_sha256: requestSha, status: got.status ?? null, headers: got.headers ?? null, seconds: elapsed, bytes: received(), ...more });
  const fail = (failure: Failure, more: Record<string, unknown> = {}): Attempt<T> => ({ ok: false, ...failure, meta: meta(failure.seconds, more) });

  const sent = { [adapter.keyHeader]: adapter.keyHeader === 'Authorization' ? `Bearer ${request.key}` : request.key, 'Content-Type': 'application/json' };
  files.write('request.json', request.body);
  // The key is never written: its header is named, its value redacted.
  files.event('request', { url: adapter.url, headers: { ...sent, [adapter.keyHeader]: '(redacted)' }, bytes: Buffer.byteLength(request.body), sha256: requestSha });
  const sink: Sink = {
    response: (code, values) => {
      got.status = code;
      got.headers = values;
      files.event('response', { status: code, headers: values });
    },
    data: (chunk) => {
      got.chunks.push(chunk);
      files.append('reply.sse', chunk);
      files.event('data', { bytes: chunk.length });
    },
  };
  try {
    await io.post(adapter.url, { headers: sent, body: request.body, idleMs: IDLE_MS, sink });
  } catch (error) {
    const failure = { ...errorFields(error), phase: phase(got.status, received()) };
    files.event('error', failure);
    const elapsed = seconds();
    io.out(`${label}: ${elapsed} s, no answer`);
    // A drop after the 200 may have been billed for what the model generated before it.
    const billed: Billed = got.status === 200 ? 'maybe' : 'no';
    return fail({ problem: `the request failed: ${error instanceof Error ? error.message : String(error)}`, outcome: 'network', code: failure.code, allowance: 4, billed, seconds: elapsed }, { error: failure });
  }
  files.event('end', { bytes: received() });
  const elapsed = seconds();
  const status = got.status;
  const text = Buffer.concat(got.chunks).toString('utf8');
  if (status !== 200) {
    io.out(`${label}: ${elapsed} s, answered ${status ?? '?'}`);
    const http = classifyHttpFailure(adapter, status, text);
    return fail({ ...http, seconds: elapsed });
  }
  const parsed = adapter.parseReply(text);
  const reply = {
    usage: parsed.usage,
    raw_usage: parsed.rawUsage ?? null,
    response_id: parsed.id ?? null,
    // xAI's charge for the request, which may be null (cost-tracking.md L5).
    ...(isRecord(parsed.rawUsage) && 'cost_in_usd_ticks' in parsed.rawUsage ? { cost_in_usd_ticks: parsed.rawUsage['cost_in_usd_ticks'] } : {}),
    ...(!parsed.ok && parsed.refusal !== undefined ? { refusal: parsed.refusal } : {}),
    ...(parsed.errors === undefined ? {} : { interaction_errors: parsed.errors }),
  };
  io.out(`${label}: ${elapsed} s, ${tokens(parsed.usage)}`);
  if (!parsed.ok) {return fail({ problem: parsed.problem, outcome: parsed.outcome, code: parsed.code, allowance: parsed.allowance, billed: parsed.billed, seconds: elapsed }, reply);}
  const answer = ask.parse(parsed.content);
  const returned = { ...reply, returned_model: parsed.model ?? null };
  // The same request would get an answer of the same kind: an answer that fails the schema is not sent again.
  if (!answer.ok) {return fail({ problem: answer.problem, outcome: 'bad-answer', allowance: 0, billed: 'yes', seconds: elapsed }, returned);}
  const model = parsed.model;
  // An API reviewer is always another family than the author's (ADR 0022); the Claude seat runs through
  // anthropic/claude-harness.ts.
  if (model === undefined || model.toLowerCase().startsWith('claude')) {
    return fail({ problem: `model ${model ?? '(none)'} is missing or not another family`, outcome: 'wrong-model', allowance: 0, billed: 'yes', seconds: elapsed }, returned);
  }
  return { ok: true, model, result: answer.result, usage: parsed.usage, seconds: elapsed, meta: meta(elapsed, returned) };
}

// One reviewer's answer, tried again as each failure's outcome allows, up to ATTEMPTS times, waiting before each
// retry. Every attempt sends the same request.
export async function askReviewer<T>(io: Io, root: string, ask: Ask<T>): Promise<Answer<T>> {
  const { adapter } = ask;
  const read = await readApiKey(adapter, io);
  if (!read.ok) {
    io.err(`${adapter.name}: ${read.problem}`);
    return { adapter, attempts: [], ok: false, problem: read.problem };
  }
  const body = adapter.requestBody({
    model: ask.model,
    effort: ask.effort,
    prompt: ask.prompt,
    format: ask.format,
    cacheKey: ask.cacheKey,
  });
  const attempts: AttemptSummary[] = [];
  for (let number = 1; ; number += 1) {
    const files = openAttempt(ask.folder, number);
    const result = await attempt(io, ask, { key: read.key, body }, files, number);
    const folder = relative(root, files.folder);
    if (result.ok) {
      files.write('meta.json', metaJson({ ...result.meta, ...OK_FIELDS }));
      attempts.push(okSummary(number, folder, result.seconds));
      return { adapter, attempts, ok: true, model: result.model, result: result.result, usage: result.usage };
    }
    const decision = retryDecision(io, number, result.allowance);
    files.write('meta.json', metaJson({ ...result.meta, ...failedFields(result, decision) }));
    attempts.push(failedSummary(number, folder, result, decision));
    io.err(`${adapter.name} attempt ${number} of ${ATTEMPTS} failed: ${result.problem}; data in ${folder}`);
    if (!decision.willRetry) {return { adapter, attempts, ok: false, problem: result.problem };}
    await io.sleep(decision.waitMs ?? 0);
  }
}
