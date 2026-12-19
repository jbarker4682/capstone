import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { askClaude } from '../claude-harness.ts';
import type { Parsed } from '../../api-attempt.ts';
import type { Io } from '../../../review-cli.ts';
import type { RunResult } from '../../../exec.ts';

type Call = { command: string; args: readonly string[]; cwd: string; env: NodeJS.ProcessEnv; input: string | undefined; cwdExisted: boolean };

const START = Date.UTC(2026, 10, 6);
// The seat's folder for the round, relative to the repository root.
const SEAT = 'raw/round-1/claude';

// The stream-json events claude -p wrote in the #130 probe: init first, the result last.
function init(change: Record<string, unknown> = {}): Record<string, unknown> {
  return { type: 'system', subtype: 'init', tools: ['StructuredOutput'], mcp_servers: [], apiKeySource: 'none', model: 'claude-opus-5-5', ...change };
}

function result(change: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    type: 'result',
    subtype: 'success',
    is_error: false,
    structured_output: { answer: 'yes' },
    modelUsage: { 'claude-opus-5-5': { outputTokens: 500 } },
    usage: { input_tokens: 2, cache_creation_input_tokens: 1000, cache_read_input_tokens: 10, output_tokens: 500, output_tokens_details: { thinking_tokens: 80 } },
    ...change,
  };
}

function ran(events: Record<string, unknown>[], code = 0): RunResult {
  return { code, stdout: `${events.map((event) => JSON.stringify(event)).join('\n')}\n`, stderr: '' };
}

const parse = (content: string): Parsed<unknown> => ({ ok: true, result: JSON.parse(content) });

// The type of each event in an events.jsonl.
function eventTypes(text: string): unknown[] {
  return text.trim().split('\n').map((line): unknown => JSON.parse(line)).map((event) => (typeof event === 'object' && event !== null && 'type' in event ? event.type : undefined));
}

function setup(replies: RunResult[]) {
  const root = mkdtempSync(join(tmpdir(), 'ask-claude-repo-'));
  const calls: Call[] = [];
  const out: string[] = [];
  const err: string[] = [];
  // Each wait before a retry, in ms.
  const slept: number[] = [];
  const io: Io = {
    cwd: root,
    env: { HOME: '/home/owner', PATH: '/usr/bin', ANTHROPIC_API_KEY: 'sk-ant-secret', CAPSTONE_TOOLING_BWS_TOKEN: 'tooling-token' },
    bws: () => Promise.reject(new Error('the Claude seat reads no key')),
    now: () => new Date(START),
    sleep: (ms) => {
      slept.push(ms);
      return Promise.resolve();
    },
    random: () => 0,
    run: async (command, args, options) => {
      calls.push({ command, args, cwd: options.cwd, env: options.env, input: options.input, cwdExisted: existsSync(options.cwd) });
      const reply = replies[calls.length - 1] ?? { code: 1, stdout: '', stderr: 'no reply' };
      // The output arrives as the process writes it, as runProcess passes it on.
      if (reply.stdout !== '') {options.onOutput?.('stdout', reply.stdout);}
      if (reply.stderr !== '') {options.onOutput?.('stderr', reply.stderr);}
      return reply;
    },
    post: () => Promise.reject(new Error('no request should be sent')),
    out: (line) => out.push(line),
    err: (line) => err.push(line),
  };
  const ask = {
    model: 'claude-opus-5-5',
    effort: 'high',
    prompt: { system: 'Rules.', user: 'Bundle.' },
    format: { name: 'consult', schema: { type: 'object' } },
    parse,
    folder: join(root, SEAT),
  };
  const attemptFile = (number: number, name: string) => readFileSync(join(root, SEAT, `attempt-${number}`, name), 'utf8');
  const meta = (number: number): Record<string, unknown> => JSON.parse(attemptFile(number, 'meta.json'));
  return { root, io, calls, out, err, slept, ask, attemptFile, meta };
}

describe('askClaude', () => {
  it('runs a blind, restricted claude -p on the subscription, with the bundle on stdin, in an empty folder outside the repository', async () => {
    const { root, io, calls, ask } = setup([ran([init(), result()])]);
    const answer = await askClaude(io, root, ask);
    expect(answer).toEqual({ attempts: [{ attempt: 1, folder: `${SEAT}/attempt-1`, seconds: 0, outcome: 'ok', billed: 'yes' }], ok: true, model: 'claude-opus-5-5', result: { answer: 'yes' }, usage: { input: 1012, output: 500, reasoning: 80, cached: 10 } });
    const [call] = calls;
    expect(call?.command).toBe('claude');
    expect(call?.args).toEqual([
      '-p', '--safe-mode', '--restricted', '--strict-mcp-config', '--tools', '', '--no-session-persistence', '--output-format', 'stream-json', '--verbose',
      '--json-schema', '{"type":"object"}', '--system-prompt', 'Rules.', '--model', 'claude-opus-5-5', '--effort', 'high',
    ]);
    expect(call?.input).toBe('Bundle.');
    expect(call?.env).toEqual({ CLAUDE_CODE_STARTUP_FAILURE_RESULTS: '1', CLAUDE_CODE_DISABLE_REFUSAL_FALLBACK: '1', HOME: '/home/owner', PATH: '/usr/bin' });
    expect(call?.cwdExisted).toBe(true);
    expect(relative(root, call?.cwd ?? root).startsWith('..')).toBe(true);
    expect(existsSync(call?.cwd ?? root)).toBe(false);
  });

  it('records the run in full: the request, stdout as it arrived, the exit, and every model that answered', async () => {
    const reply = ran([init(), result()]);
    const { root, io, calls, ask, attemptFile, meta } = setup([reply]);
    await askClaude(io, root, ask);
    const request: unknown = JSON.parse(attemptFile(1, 'request.json'));
    expect(request).toEqual({ command: 'claude', args: calls[0]?.args, cwd: calls[0]?.cwd, env_names: ['CLAUDE_CODE_STARTUP_FAILURE_RESULTS', 'CLAUDE_CODE_DISABLE_REFUSAL_FALLBACK', 'HOME', 'PATH'], input: 'Bundle.' });
    expect(attemptFile(1, 'stdout.jsonl')).toBe(reply.stdout);
    expect(eventTypes(attemptFile(1, 'events.jsonl'))).toEqual(['start', 'stdout', 'exit']);
    expect(meta(1)).toMatchObject({ ok: true, outcome: 'ok', billed: 'yes', exit_code: 0, returned_model: 'claude-opus-5-5', model_usage: { 'claude-opus-5-5': { outputTokens: 500 } } });
    // The values of the variables passed are the owner's paths; only their names are written.
    expect(attemptFile(1, 'request.json')).not.toContain('/home/owner');
  });

  it.each([
    ['reaches a tool besides the structured answer', [init({ tools: ['StructuredOutput', 'Bash'] }), result()], 'the Claude seat is not blind: tools ["StructuredOutput","Bash"]', 'client-error', 'no'],
    ['has an MCP server', [init({ mcp_servers: [{ name: 'nx-mcp', status: 'connected' }] }), result()], 'the Claude seat is not blind: MCP servers [{"name":"nx-mcp","status":"connected"}]', 'client-error', 'no'],
    ['runs on an API key', [init({ apiKeySource: 'ANTHROPIC_API_KEY' }), result()], 'the Claude seat is not on the subscription: API key source "ANTHROPIC_API_KEY"', 'client-error', 'no'],
    ['answers as another model', [init(), result({ modelUsage: { 'gpt-5': {} } })], 'model gpt-5 is missing or not a Claude model', 'wrong-model', 'yes'],
  ])('refuses a run that %s, without trying again', async (_case, events, problem, outcome, billed) => {
    const { root, io, calls, ask } = setup([ran(events), ran([init(), result()])]);
    expect(await askClaude(io, root, ask)).toEqual({ attempts: [{ attempt: 1, folder: `${SEAT}/attempt-1`, seconds: 0, outcome, billed, problem, retry: false }], ok: false, problem });
    expect(calls).toHaveLength(1);
  });

  it('tries again after a run that ended without its result, and keeps its output for the owner', async () => {
    const { root, io, err, slept, ask, attemptFile, meta } = setup([{ code: 1, stdout: 'partial', stderr: 'boom' }, ran([init(), result()])]);
    const answer = await askClaude(io, root, ask);
    expect(answer.attempts).toHaveLength(2);
    expect(answer.ok).toBe(true);
    expect(err[0]).toBe(`Claude attempt 1 of 5 failed: claude exited 1; data in ${SEAT}/attempt-1`);
    expect(meta(1)).toMatchObject({ ok: false, outcome: 'crashed', billed: 'maybe', retry: true, wait_ms: 1000 });
    expect(slept).toEqual([1000]);
    expect(attemptFile(1, 'stdout.jsonl')).toBe('partial');
    expect(attemptFile(1, 'stderr.txt')).toBe('boom');
  });

  it('tries a run that ends without its result four more times, waiting 1, 2, 4 and 8 seconds', async () => {
    const partial: RunResult = { code: 1, stdout: 'partial', stderr: '' };
    const { root, io, calls, err, slept, ask } = setup([partial, partial, partial, partial, partial]);
    const answer = await askClaude(io, root, ask);
    expect(calls).toHaveLength(5);
    expect(slept).toEqual([1000, 2000, 4000, 8000]);
    expect(answer.ok).toBe(false);
    expect(answer.attempts.map((one) => [one.outcome, one.wait_ms])).toEqual([['crashed', 1000], ['crashed', 2000], ['crashed', 4000], ['crashed', 8000], ['crashed', undefined]]);
    expect(err).toHaveLength(5);
  });

  it('says why claude could not start, without trying again', async () => {
    const spawnError = { code: 'ENOENT', errno: -2, syscall: 'spawn claude', path: 'claude', message: 'spawn claude ENOENT' };
    const { root, io, calls, err, ask, meta } = setup([{ code: 1, stdout: '', stderr: '', spawnError }, ran([init(), result()])]);
    expect(await askClaude(io, root, ask)).toMatchObject({ ok: false, problem: 'claude could not start: spawn claude ENOENT' });
    expect(calls).toHaveLength(1);
    expect(err[0]).toBe(`Claude attempt 1 of 5 failed: claude could not start: spawn claude ENOENT; data in ${SEAT}/attempt-1`);
    expect(meta(1)).toMatchObject({ ok: false, outcome: 'startup-failed', code: 'ENOENT', billed: 'no', retry: false, spawn_error: spawnError });
  });

  it('records a startup failure that claude reports in its result, without trying again', async () => {
    const { root, io, calls, ask } = setup([ran([result({ subtype: 'error_during_execution', is_error: true, startup_failure_reason: 'settings_invalid' })], 1), ran([init(), result()])]);
    const answer = await askClaude(io, root, ask);
    expect(answer).toMatchObject({ ok: false, problem: 'claude startup failed: settings_invalid' });
    expect(answer.attempts).toEqual([expect.objectContaining({ outcome: 'startup-failed', code: 'settings_invalid', billed: 'no', retry: false })]);
    expect(calls).toHaveLength(1);
  });

  it.each([
    [
      'an error, after claude retried it',
      [init(), { type: 'system', subtype: 'api_retry', error: 'overloaded' }, result({ subtype: 'error_during_execution', is_error: true, total_cost_usd: 0.25, terminal_reason: 'api_error' })],
      { outcome: 'error', code: 'overloaded', billed: 'yes' },
      { total_cost_usd: 0.25, terminal_reason: 'api_error', api_retries: [{ type: 'system', subtype: 'api_retry', error: 'overloaded' }] },
    ],
    [
      'a refusal',
      [init(), { type: 'system', subtype: 'model_refusal_no_fallback' }, result({ stop_reason: 'refusal' })],
      { outcome: 'refused', code: 'refusal', billed: 'yes' },
      { refusal_events: [{ type: 'system', subtype: 'model_refusal_no_fallback' }] },
    ],
    [
      'a usage limit',
      [init(), { type: 'rate_limit_event', rate_limit_info: { status: 'rejected', errorCode: 'five_hour' } }, result({ subtype: 'error_during_execution', is_error: true })],
      { outcome: 'quota', code: 'five_hour', billed: 'no' },
      { rate_limit_events: [{ type: 'rate_limit_event', rate_limit_info: { status: 'rejected', errorCode: 'five_hour' } }] },
    ],
  ])('never sends a run again whose result reports %s, though claude exited 1', async (_case, events, summary, recorded) => {
    const { root, io, calls, ask, meta } = setup([ran(events, 1), ran([init(), result()])]);
    const answer = await askClaude(io, root, ask);
    expect(answer.ok).toBe(false);
    expect(answer.attempts).toEqual([expect.objectContaining({ ...summary, retry: false })]);
    expect(meta(1)).toMatchObject({ ...recorded, retry: false, wait_ms: null });
    expect(calls).toHaveLength(1);
  });

  it('records which model answered when it is not the one asked for', async () => {
    const { root, io, ask, meta } = setup([ran([init(), result({ modelUsage: { 'claude-sonnet-5-5': { outputTokens: 400 } } })])]);
    const answer = await askClaude(io, root, ask);
    expect(answer).toMatchObject({ ok: true, model: 'claude-sonnet-5-5' });
    expect(meta(1)).toMatchObject({ model: 'claude-opus-5-5', returned_model: 'claude-sonnet-5-5', model_usage: { 'claude-sonnet-5-5': { outputTokens: 400 } } });
  });

  it('stops when claude is killed with SIGTERM (exit 143) before its result, without trying again', async () => {
    const { root, io, calls, ask } = setup([{ code: 143, stdout: '', stderr: '' }, ran([init(), result()])]);
    const problem = 'claude was stopped before its result';
    expect(await askClaude(io, root, ask)).toEqual({ attempts: [{ attempt: 1, folder: `${SEAT}/attempt-1`, seconds: 0, outcome: 'cancelled', billed: 'no', problem, retry: false }], ok: false, problem });
    expect(calls).toHaveLength(1);
  });
});
