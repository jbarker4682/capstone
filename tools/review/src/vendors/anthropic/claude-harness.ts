import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { ATTEMPTS, failedFields, failedSummary, metaJson, OK_FIELDS, okSummary, retryDecision, tokens, type AttemptSummary, type Failure, type Parsed } from '../api-attempt.ts';
import type { Io } from '../../types.ts';
import type { RunResult } from '../../exec.ts';
import type { Prompt } from '../../prompt-files.ts';
import type { AnswerFormat, Billed, Usage } from '../api-adapter.ts';
import { openAttempt, sha256, type AttemptFolder } from '../../run-folder.ts';

// The consult's Claude seat (#130): a fresh `claude -p` on the owner's subscription, blind to the session that
// runs the consult. Checked live on claude 2.1.317 (2026-11-05): with these flags the first event lists no tools
// but StructuredOutput, no MCP servers and API key source none, and the model gets no CLAUDE.md, AGENTS.md,
// memory or skills list. --bare would be stricter but reads only ANTHROPIC_API_KEY, which bills separately.

// The levels claude's --effort takes, a setting of this harness rather than of the model: "Opus 5.5, Sonnet 5.5,
// Haiku 5.5, Opus 5, Sonnet 5, Opus 4.8, and Opus 4.7 | `low`, `medium`, `high`, `xhigh`, `max`"
// (https://code.claude.com/docs/en/model-config.md L607-612; --effort in cli-reference.md L88; C6-1).
export const CLAUDE_EFFORTS: readonly string[] = ['low', 'medium', 'high', 'xhigh', 'max'];

export type ClaudeAsk<T> = {
  model: string;
  effort: string;
  prompt: Prompt;
  format: AnswerFormat;
  parse: (content: string) => Parsed<T>;
  // The seat's folder for the round: each attempt keeps all of its data in attempt-<n>/ there (#134).
  folder: string;
};

export type ClaudeAnswer<T> = { attempts: AttemptSummary[] } & ({ ok: true; model: string; result: T; usage: Usage } | { ok: false; problem: string });

// `meta` is the attempt's meta.json before the retry decision is added to it.
type Attempt<T> = ({ ok: true; model: string; result: T; usage: Usage; seconds: number } | ({ ok: false } & Failure)) & { meta: Record<string, unknown> };

// `seen` is what the run said beyond the answer, for meta.json: the whole modelUsage map (which model really
// answered, failure seam 22), the usage and cost as claude reported them, and the retry, rate-limit and refusal
// events. A run that reached its result event is never retried (`allowance` 0): claude has already retried
// transient failures itself before it reports one (errors.md L481; owner decision D4).
type Run = (
  | { ok: true; content: string; model: string; usage: Usage; outcome: 'ok'; billed: 'yes' }
  | { ok: false; problem: string; outcome: string; code?: string | undefined; allowance: number; billed: Billed }
) & { seen: Record<string, unknown> };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function numberAt(record: Record<string, unknown>, key: string): number {
  const value = record[key];
  return typeof value === 'number' ? value : 0;
}

function args<T>(ask: ClaudeAsk<T>): string[] {
  return [
    '-p',
    // No CLAUDE.md, skills, hooks, installed plugins or MCP servers; the login still works.
    '--safe-mode',
    // No user, project or local settings files, so no effortLevel, fallbackModel or env in the owner's settings
    // changes the seat, and no tool that runs commands (cli-reference.md L125; owner decision D6).
    '--restricted',
    // MCP servers from the user's config or claude.ai connectors would add tools --tools does not remove.
    '--strict-mcp-config',
    '--tools',
    '',
    '--no-session-persistence',
    // stream-json, so the first event shows what the session can reach (checked below on every run).
    '--output-format',
    'stream-json',
    '--verbose',
    '--json-schema',
    JSON.stringify(ask.format.schema),
    '--system-prompt',
    ask.prompt.system,
    '--model',
    ask.model,
    '--effort',
    ask.effort,
  ];
}

// The seat's whole environment: HOME (for the login) and PATH, so an ANTHROPIC_API_KEY can never move it to paid API
// billing. Preflight runs claude --version with the same one, so it finds the claude the seat will run. A startup
// failure then ends in a result event that names its reason (env-vars.md L399), and a refusal is reported as one
// instead of being answered by another model (env-vars.md L270; owner decision D6).
export function claudeEnv(parent: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {
    CLAUDE_CODE_STARTUP_FAILURE_RESULTS: '1',
    CLAUDE_CODE_DISABLE_REFUSAL_FALLBACK: '1',
  };
  for (const name of ['HOME', 'PATH']) {
    const value = parent[name];
    if (value !== undefined) {env[name] = value;}
  }
  return env;
}

// The seat is blind only when the session reaches nothing but the structured-answer tool, and runs on the
// subscription only when no API key is in use.
function blindProblem(init: Record<string, unknown>): string | undefined {
  const tools = init['tools'];
  const servers = init['mcp_servers'];
  if (!Array.isArray(tools) || tools.some((tool) => tool !== 'StructuredOutput')) {return `the Claude seat is not blind: tools ${JSON.stringify(tools)}`;}
  if (!Array.isArray(servers) || servers.length > 0) {return `the Claude seat is not blind: MCP servers ${JSON.stringify(servers)}`;}
  if (init['apiKeySource'] !== 'none') {return `the Claude seat is not on the subscription: API key source ${JSON.stringify(init['apiKeySource'])}`;}
  return undefined;
}

function claudeUsage(value: unknown): Usage {
  const usage = isRecord(value) ? value : {};
  const details = isRecord(usage['output_tokens_details']) ? usage['output_tokens_details'] : {};
  const input = numberAt(usage, 'input_tokens') + numberAt(usage, 'cache_creation_input_tokens') + numberAt(usage, 'cache_read_input_tokens');
  // numberAt gives 0 for a missing count, so cached is read directly and left out when absent.
  const cached = typeof usage['cache_read_input_tokens'] === 'number' ? usage['cache_read_input_tokens'] : undefined;
  return { input, output: numberAt(usage, 'output_tokens'), reasoning: numberAt(details, 'thinking_tokens'), ...(cached === undefined ? {} : { cached }) };
}

function textOf(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

// The answer in a stream-json run: the init event first, then the result event with structured_output. A run
// without a result event ended early and is tried again.
function parseRun(stdout: string, model: string): Run {
  const events: Record<string, unknown>[] = [];
  let nonJsonLine = false;
  for (const line of stdout.split('\n')) {
    if (line.trim() === '') {continue;}
    let event: unknown;
    try {
      event = JSON.parse(line);
    } catch {
      nonJsonLine = true;
      continue;
    }
    if (isRecord(event)) {events.push(event);}
  }
  const init = events.find((event) => event['type'] === 'system' && event['subtype'] === 'init');
  const result = events.find((event) => event['type'] === 'result');
  // headless.md L247-258: system/api_retry events; rate_limit_event; the refusal fallback events.
  const apiRetries = events.filter((event) => event['type'] === 'system' && event['subtype'] === 'api_retry');
  const rateLimitEvents = events.filter((event) => event['type'] === 'rate_limit_event');
  const refusalEvents = events.filter((event) => event['type'] === 'system' && (event['subtype'] === 'model_refusal_fallback' || event['subtype'] === 'model_refusal_no_fallback'));
  const assistantErrors = events.filter((event) => event['type'] === 'assistant' && typeof event['error'] === 'string').map((event) => String(event['error']));
  if (init !== undefined) {
    const blind = blindProblem(init);
    if (blind !== undefined) {return { ok: false, problem: blind, outcome: 'client-error', allowance: 0, billed: 'no', seen: {} };}
  }
  if (result === undefined) {
    if (nonJsonLine) {return { ok: false, problem: 'the output has a line that is not JSON', outcome: 'crashed', allowance: 4, billed: 'maybe', seen: {} };}
    if (init === undefined) {return { ok: false, problem: 'the output has no init event', outcome: 'crashed', allowance: 4, billed: stdout.trim() === '' ? 'no' : 'maybe', seen: {} };}
    return { ok: false, problem: 'the run ended before its result', outcome: 'crashed', allowance: 4, billed: 'maybe', seen: {} };
  }
  const seen: Record<string, unknown> = {
    model_usage: result['modelUsage'] ?? null,
    raw_usage: result['usage'] ?? null,
    total_cost_usd: result['total_cost_usd'] ?? null,
    ...(result['api_error_status'] === undefined ? {} : { api_error_status: result['api_error_status'] }),
    ...(result['terminal_reason'] === undefined ? {} : { terminal_reason: result['terminal_reason'] }),
    ...(apiRetries.length === 0 ? {} : { api_retries: apiRetries }),
    ...(rateLimitEvents.length === 0 ? {} : { rate_limit_events: rateLimitEvents }),
    ...(refusalEvents.length === 0 ? {} : { refusal_events: refusalEvents }),
  };
  const startup = textOf(result['startup_failure_reason']);
  if (startup !== undefined) {return { ok: false, problem: `claude startup failed: ${startup}`, outcome: 'startup-failed', code: startup, allowance: 0, billed: 'no', seen };}
  if (result['stop_reason'] === 'refusal' || refusalEvents.length > 0) {return { ok: false, problem: 'the model refused the request', outcome: 'refused', code: 'refusal', allowance: 0, billed: 'yes', seen };}
  // A usage limit lasts its window: no retry inside a run can pass.
  const rejected = rateLimitEvents.map((event) => (isRecord(event['rate_limit_info']) ? event['rate_limit_info'] : {})).find((info) => info['status'] === 'rejected');
  if (rejected !== undefined || assistantErrors.includes('rate_limit') || assistantErrors.includes('billing_error')) {
    const code = textOf(rejected?.['errorCode']) ?? assistantErrors.at(-1) ?? 'rate_limit';
    return { ok: false, problem: `the run failed: ${JSON.stringify(code)}`, outcome: 'quota', code, allowance: 0, billed: 'no', seen };
  }
  if (result['is_error'] === true || result['subtype'] !== 'success') {
    const retryError = apiRetries.map((event) => textOf(event['error'])).find((error) => error !== undefined);
    const code = assistantErrors.at(-1) ?? retryError ?? textOf(result['terminal_reason']) ?? textOf(result['subtype']);
    const cost = result['total_cost_usd'];
    const billed: Billed = (claudeUsage(result['usage']).output ?? 0) > 0 || (typeof cost === 'number' && cost > 0) ? 'yes' : 'no';
    return { ok: false, problem: `the run failed: ${JSON.stringify(result['subtype'])}`, outcome: 'error', code, allowance: 0, billed, seen };
  }
  if (init === undefined) {return { ok: false, problem: 'the output has no init event', outcome: 'crashed', allowance: 0, billed: 'maybe', seen };}
  const models = Object.keys(isRecord(result['modelUsage']) ? result['modelUsage'] : {});
  if (models.length === 0 || models.some((name) => !name.toLowerCase().startsWith('claude'))) {
    return { ok: false, problem: `model ${models.join(', ') || '(none)'} is missing or not a Claude model`, outcome: 'wrong-model', allowance: 0, billed: 'yes', seen };
  }
  const answer = result['structured_output'];
  // A success with no structured_output is a failure (structured-outputs.md L393).
  if (!isRecord(answer)) {return { ok: false, problem: 'the result has no structured answer', outcome: 'no-answer', allowance: 0, billed: 'yes', seen };}
  return { ok: true, content: JSON.stringify(answer), model: models.includes(model) ? model : (models[0] ?? model), usage: claudeUsage(result['usage']), outcome: 'ok', billed: 'yes', seen };
}

// One run of claude -p, recorded in full: request.json (arguments, the variable names passed, stdin), stdout and
// stderr appended as they arrive, the exit, and what was made of it for meta.json. The answer is parsed from
// exactly the stdout recorded.
async function attempt<T>(io: Io, ask: ClaudeAsk<T>, files: AttemptFolder, number: number): Promise<Attempt<T>> {
  const label = `Claude attempt ${number}`;
  const output = { stdout: '', stderr: '' };
  const meta = (seconds: number, more: Record<string, unknown>): Record<string, unknown> => ({ seat: 'Claude', attempt: number, model: ask.model, effort: ask.effort, seconds, stdout_bytes: Buffer.byteLength(output.stdout), stderr_bytes: Buffer.byteLength(output.stderr), ...more });
  const fail = (failure: Failure, more: Record<string, unknown> = {}): Attempt<T> => ({ ok: false, ...failure, meta: meta(failure.seconds, more) });
  // An empty folder outside the repository, so no project CLAUDE.md, AGENTS.md or memory applies.
  const cwd = mkdtempSync(join(tmpdir(), 'consult-claude-'));
  const env = claudeEnv(io.env);
  const commandArgs = args(ask);
  // Variable names only: their values are the owner's paths (failure seam 24).
  const request = `${JSON.stringify({ command: 'claude', args: commandArgs, cwd, env_names: Object.keys(env), input: ask.prompt.user }, null, 2)}\n`;
  files.write('request.json', request);
  files.event('start', { cwd, env_names: Object.keys(env), sha256: sha256(request) });
  const started = io.now().getTime();
  let run: RunResult;
  try {
    run = await io.run('claude', commandArgs, {
      cwd,
      env,
      input: ask.prompt.user,
      onOutput: (stream, chunk) => {
        output[stream] += chunk;
        files.append(stream === 'stdout' ? 'stdout.jsonl' : 'stderr.txt', chunk);
        files.event(stream, { bytes: Buffer.byteLength(chunk) });
      },
    });
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
  const seconds = Math.round((io.now().getTime() - started) / 1000);
  const exit = { exit_code: run.code, signal: run.signal ?? null, spawn_error: run.spawnError ?? null };
  files.event('exit', exit);
  // Output that arrived before the end may have been billed.
  const outputBilled: Billed = output.stdout === '' ? 'no' : 'maybe';
  // A command that could not start says why (ENOENT: not on PATH), not just "exited 1" (failure seam 19); it would
  // not start on a retry either.
  if (run.spawnError !== undefined) {
    io.out(`${label}: ${seconds} s, exited ${run.code}`);
    return fail({ problem: `claude could not start: ${run.spawnError.message}`, outcome: 'startup-failed', code: run.spawnError.code, allowance: 0, billed: 'no', seconds }, exit);
  }
  // stdout is read before the exit code: claude exits 1 after a result event that reports an error (headless.md L33).
  const parsed = parseRun(output.stdout, ask.model);
  const more = { ...exit, ...parsed.seen };
  if (!parsed.ok) {
    // No result event: the process ended early. SIGTERM (from kill or a supervisor) gives exit 143 and records no
    // result (headless.md L103); a stopped process is not started again.
    if (parsed.allowance > 0 && (run.code === 143 || run.signal !== undefined)) {
      io.out(`${label}: ${seconds} s, no answer`);
      return fail({ problem: 'claude was stopped before its result', outcome: 'cancelled', allowance: 0, billed: outputBilled, seconds }, more);
    }
    if (parsed.allowance > 0 && run.code !== 0) {
      io.out(`${label}: ${seconds} s, exited ${run.code}`);
      return fail({ problem: `claude exited ${run.code}`, outcome: 'crashed', allowance: 4, billed: outputBilled, seconds }, more);
    }
    io.out(`${label}: ${seconds} s, no usable answer`);
    return fail({ problem: parsed.problem, outcome: parsed.outcome, code: parsed.code, allowance: parsed.allowance, billed: parsed.billed, seconds }, more);
  }
  io.out(`${label}: ${seconds} s, ${tokens(parsed.usage)}`);
  const answer = ask.parse(parsed.content);
  if (!answer.ok) {return fail({ problem: answer.problem, outcome: 'bad-answer', allowance: 0, billed: 'yes', seconds }, more);}
  return { ok: true, model: parsed.model, result: answer.result, usage: parsed.usage, seconds, meta: meta(seconds, { ...more, returned_model: parsed.model }) };
}

// Claude's answer, tried again as each failure's outcome allows, up to ATTEMPTS times, waiting before each retry.
export async function askClaude<T>(io: Io, root: string, ask: ClaudeAsk<T>): Promise<ClaudeAnswer<T>> {
  const attempts: AttemptSummary[] = [];
  for (let number = 1; ; number += 1) {
    const files = openAttempt(ask.folder, number);
    const result = await attempt(io, ask, files, number);
    const folder = relative(root, files.folder);
    if (result.ok) {
      files.write('meta.json', metaJson({ ...result.meta, ...OK_FIELDS }));
      attempts.push(okSummary(number, folder, result.seconds));
      return { attempts, ok: true, model: result.model, result: result.result, usage: result.usage };
    }
    const decision = retryDecision(io, number, result.allowance);
    files.write('meta.json', metaJson({ ...result.meta, ...failedFields(result, decision) }));
    attempts.push(failedSummary(number, folder, result, decision));
    io.err(`Claude attempt ${number} of ${ATTEMPTS} failed: ${result.problem}; data in ${folder}`);
    if (!decision.willRetry) {return { attempts, ok: false, problem: result.problem };}
    await io.sleep(decision.waitMs ?? 0);
  }
}
