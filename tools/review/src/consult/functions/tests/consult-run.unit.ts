import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Io, RunResult } from '../../../types.ts';
import type { RoundRecord, ConsultAnswer, ConsultFinding, ConsultResponse } from '../../types.ts';
import { consultRun } from '../consult-run.ts';
import { labelledSeats } from '../labelled-seats.ts';
import { fakeVault, TOOLING_ENV } from '../../../tests/mocks/fake-vault.mock.ts';

const GROK_URL = 'https://api.x.ai/v1/responses';
const GEMINI_URL = 'https://generativelanguage.googleapis.com/v1beta/interactions';
const KEYS = { Grok: 'xai-test-key-0123456789', Gemini: 'gemini-test-key-9876543210' };
// The consult folder and its brief, by their paths in the governance root.
const FOLDER = 'specs/900-sample/consults/sample';
const BRIEF = `${FOLDER}/brief.md`;
// What git rev-parse HEAD gives in each repository: a record names capstone's commit.
const CAPSTONE_HEAD = 'b'.repeat(40);
const GOVERNANCE_HEAD = 'c'.repeat(40);
const LABEL: Record<string, string> = Object.fromEntries(labelledSeats('sample').map(({ label, seat }) => [seat.name, label]));

function label(seat: string): string {
  return LABEL[seat] ?? '?';
}

function finding(title: string, change: Partial<ConsultFinding> = {}): ConsultFinding {
  return {
    finding_kind: 'conflict',
    severity: 'high',
    title,
    body: `${title}: the plan deletes what the brief keeps.`,
    file: 'docs/plan.md',
    line_start: 3,
    line_end: 3,
    quote: 'delete old readings',
    secondary_anchor: null,
    searched_files: [],
    confidence: 0.8,
    recommendation: 'Keep them.',
    ...change,
  };
}

function answer(change: Partial<ConsultAnswer> = {}): ConsultAnswer {
  return {
    summary: 'Summary.',
    findings: [],
    positions: [{ question_id: 'Q1', position: 'Keep.', reasons: 'Retention.', confidence: 0.7, citations: [], changed_by: [] }],
    responses: [],
    missing_context: [],
    needs_experiment: [],
    ...change,
  };
}

function agree(itemId: string, stance: ConsultResponse['stance'] = 'agree'): ConsultResponse {
  return { item_id: itemId, stance, reason: `${stance} with ${itemId}.`, anchor: null };
}

// A reply as the server sends it; `drop` is the error the connection fails with after the body arrived.
type Reply = { readonly status: number; readonly body: string; readonly drop?: Error };

// What each seat answers in each round, unless a test says otherwise.
type Script = Record<string, (round: number) => ConsultAnswer | Reply>;

function defaultScript(disagree = true): Script {
  return {
    Grok: (round) => (round === 1 ? answer({ findings: [finding('Grok sees a conflict')] }) : answer({ responses: [agree(`${label('Gemini')}1`)] })),
    Gemini: (round) => (round === 1 ? answer({ findings: [finding('Gemini sees a conflict')] }) : answer({ responses: disagree && round === 2 ? [agree(`${label('Claude')}1`, 'disagree')] : [agree(`${label('Claude')}1`)] })),
    Claude: (round) => (round === 1
      ? answer({ findings: [finding('Claude sees a conflict'), finding('Made-up quote', { quote: 'never written' })] })
      : answer({ responses: [agree(`${label('Grok')}1`)] })),
  };
}

function sse(events: unknown[]): string {
  return events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join('');
}

function grokReply(content: string): Reply {
  return { status: 200, body: sse([{ type: 'response.output_text.delta', delta: content }, { type: 'response.completed', response: { model: 'grok-4.7', status: 'completed', usage: { input_tokens: 9, output_tokens: 3 } } }]) };
}

function geminiReply(content: string): Reply {
  return { status: 200, body: `${sse([{ event_type: 'step.delta', index: 1, delta: { type: 'text', text: content } }, { event_type: 'interaction.completed', interaction: { status: 'completed', model: 'gemini-4-argon', usage: { total_input_tokens: 9, total_output_tokens: 3, total_thought_tokens: 5 } } }])}data: [DONE]\n\n` };
}

// A Gemini reply whose thinking used the whole output cap.
function geminiCut(): Reply {
  return { status: 200, body: `${sse([{ event_type: 'interaction.completed', interaction: { status: 'incomplete', model: 'gemini-4-argon', usage: { total_input_tokens: 9, total_output_tokens: 1, total_thought_tokens: 8 } } }])}data: [DONE]\n\n` };
}

function thinkingLevel(body: string): unknown {
  const parsed: unknown = JSON.parse(body);
  const config = typeof parsed === 'object' && parsed !== null && 'generation_config' in parsed ? parsed.generation_config : undefined;
  return typeof config === 'object' && config !== null && 'thinking_level' in config ? config.thinking_level : undefined;
}

function claudeReply(content: ConsultAnswer): string {
  return [
    { type: 'system', subtype: 'init', tools: ['StructuredOutput'], mcp_servers: [], apiKeySource: 'none' },
    { type: 'result', subtype: 'success', is_error: false, structured_output: content, modelUsage: { 'claude-opus-5-5': {} }, usage: { input_tokens: 9, output_tokens: 3 } },
  ].map((event) => JSON.stringify(event)).join('\n');
}

// The type of each event in an events.jsonl.
function eventTypes(text: string): unknown[] {
  return text.trim().split('\n').map((line): unknown => JSON.parse(line)).map((event) => (typeof event === 'object' && event !== null && 'type' in event ? event.type : undefined));
}

// Every file under a folder.
function filesUnder(folder: string): string[] {
  return readdirSync(folder, { recursive: true, encoding: 'utf8' }).map((name) => join(folder, name)).filter((path) => statSync(path).isFile());
}

type Sent = { readonly seat: string; readonly system: string; readonly user: string; readonly headers: Record<string, string>; readonly body: string };

function setup(script: Script = defaultScript()) {
  const root = mkdtempSync(join(tmpdir(), 'consult-repo-'));
  // The governance root: the checkout of the governance repository inside capstone, where consult folders live.
  const governance = join(root, '.governance');
  const dir = join(governance, FOLDER);
  mkdirSync(dir, { recursive: true });
  mkdirSync(join(root, 'docs'));
  writeFileSync(join(dir, 'brief.md'), '# Brief\nShould readings be deleted nightly?\nThe brief keeps readings for a year.\n');
  writeFileSync(join(root, 'docs/plan.md'), '# Plan\nStep 1: store every reading.\nStep 2: delete old readings.\n');
  writeFileSync(join(dir, 'consult.json'), JSON.stringify({ title: 'Sample consult', questions: [{ id: 'Q1', text: 'Delete or keep?' }], scope: ['docs/plan.md'] }));
  // The seats' keys in the developer's Bitwarden tooling project, read through a fake bws (ADR 0089)
  const vault = fakeVault({ XAI_API_KEY: KEYS.Grok, GEMINI_API_KEY: KEYS.Gemini });

  const sent: Sent[] = [];
  const out: string[] = [];
  const err: string[] = [];
  // Each wait before a retry, in ms.
  const slept: number[] = [];
  // Paths git reports as changed (by the path asked for, or by the file's full path, which also says which
  // repository was asked), and what claude --version gives.
  const state: { dirty: Set<string>; claudeVersion: RunResult } = { dirty: new Set(), claudeVersion: { code: 0, stdout: '2.1.317 (Claude Code)\n', stderr: '' } };
  const reply = (seat: string): ConsultAnswer | Reply => {
    const round = sent.filter((one) => one.seat === seat).length;
    const scripted = script[seat];
    if (scripted === undefined) {throw new Error(`no script for ${seat}`);}
    return scripted(round);
  };
  const io: Io = {
    cwd: root,
    env: { PATH: '/usr/bin', HOME: '/home/owner', ...TOOLING_ENV },
    bws: vault.bws,
    now: () => new Date('2026-11-06T12:00:00Z'),
    sleep: (ms) => {
      slept.push(ms);
      return Promise.resolve();
    },
    random: () => 0,
    out: (line) => out.push(line),
    err: (line) => err.push(line),
    run: async (command, args, options) => {
      if (command === 'git' && args[0] === 'status') {
        const path = args[args.length - 1] ?? '';
        // Capstone ignores .governance/, so there --ignored reports any path under it.
        if (options.cwd === root && path.startsWith('.governance/')) {return { code: 0, stdout: '!! .governance/\n', stderr: '' };}
        const dirty = state.dirty.has(path) || state.dirty.has(join(options.cwd, path));
        return { code: 0, stdout: dirty ? ` M ${path}\n` : '', stderr: '' };
      }
      if (command === 'git' && args[1] === '--show-toplevel') {return { code: 0, stdout: `${root}\n`, stderr: '' };}
      if (command === 'git') {return { code: 0, stdout: `${options.cwd.startsWith(governance) ? GOVERNANCE_HEAD : CAPSTONE_HEAD}\n`, stderr: '' };}
      if (command !== 'claude') {throw new Error(`unexpected ${command}`);}
      if (args[0] === '--version') {return state.claudeVersion;}
      const system = args[args.indexOf('--system-prompt') + 1] ?? '';
      sent.push({ seat: 'Claude', system, user: options.input ?? '', headers: {}, body: '' });
      const next = reply('Claude');
      const result = 'status' in next ? { code: 1, stdout: next.body, stderr: '' } : { code: 0, stdout: claudeReply(next), stderr: '' };
      options.onOutput?.('stdout', result.stdout);
      return result;
    },
    post: async (url, request) => {
      const seat = url === GROK_URL ? 'Grok' : url === GEMINI_URL ? 'Gemini' : 'unknown';
      const body: unknown = JSON.parse(request.body);
      const fields = typeof body === 'object' && body !== null ? Object.fromEntries(Object.entries(body)) : {};
      const input: unknown = fields['input'];
      const messages = Array.isArray(input) ? input.map((message: unknown) => (typeof message === 'object' && message !== null ? Object.fromEntries(Object.entries(message)) : {})) : [];
      const system = seat === 'Grok' ? String(messages[0]?.['content'] ?? '') : String(fields['system_instruction'] ?? '');
      const user = seat === 'Grok' ? String(messages[1]?.['content'] ?? '') : String(input ?? '');
      sent.push({ seat, system, user, headers: request.headers, body: request.body });
      const next = reply(seat);
      const delivered = 'status' in next ? next : seat === 'Grok' ? grokReply(JSON.stringify(next)) : geminiReply(JSON.stringify(next));
      request.sink.response(delivered.status, { 'x-request-id': `${seat}-reply` });
      request.sink.data(Buffer.from(delivered.body));
      if (delivered.drop !== undefined) {throw delivered.drop;}
    },
  };
  const record = (round: number): RoundRecord => JSON.parse(readFileSync(join(dir, `round-${round}.json`), 'utf8'));
  // A file of one attempt: raw/round-<n>/<seat>/attempt-<k>/<name> in the consult folder.
  const attemptFile = (round: number, seat: string, attempt: number, name: string) => readFileSync(join(dir, 'raw', `round-${round}`, seat, `attempt-${attempt}`, name), 'utf8');
  const meta = (round: number, seat: string, attempt: number): Record<string, unknown> => JSON.parse(attemptFile(round, seat, attempt, 'meta.json'));
  // A consult.json asking Q1 about these scope paths.
  const scope = (paths: string[]) => writeFileSync(join(dir, 'consult.json'), JSON.stringify({ title: 'T', questions: [{ id: 'Q1', text: 'Q' }], scope: paths }));
  return { root, governance, dir, io, sent, out, err, slept, state, vault, record, attemptFile, meta, scope };
}

function inRound(sent: Sent[], seat: string, round: number): Sent | undefined {
  return sent.filter((one) => one.seat === seat)[round - 1];
}

describe('consult-run', () => {
  it('asks the three seats the same blind question in round 1, brief first', async () => {
    const { io, sent } = setup();
    expect(await consultRun(FOLDER, io, { maxRounds: 2 })).toBe(0);
    const first = ['Grok', 'Gemini', 'Claude'].map((seat) => inRound(sent, seat, 1));
    expect(new Set(first.map((one) => one?.system)).size).toBe(1);
    expect(new Set(first.map((one) => one?.user)).size).toBe(1);
    const user = first[0]?.user ?? '';
    expect(user).toContain('Manifest: 2 files, 6 lines');
    expect(user.indexOf(`=== ${BRIEF} (3 lines) ===`)).toBeLessThan(user.indexOf('=== docs/plan.md (3 lines) ==='));
    expect(user).toContain('Q1: Delete or keep?');
    expect(user).not.toContain('=== Round');
  });

  it('shows round 2 only the checked items, by label, with no model names', async () => {
    const { io, sent } = setup();
    await consultRun(FOLDER, io, { maxRounds: 2 });
    const user = inRound(sent, 'Grok', 2)?.user ?? '';
    const debate = user.slice(user.indexOf('=== Round 2'));
    expect(debate).toContain(`You are Reviewer ${label('Grok')}.`);
    expect(debate).toContain(`"id":"${label('Gemini')}1"`);
    expect(debate).not.toContain('Made-up quote');
    for (const name of ['Grok (', 'Gemini (', 'Claude (', 'grok-4.7', 'gemini-4-argon', 'claude-opus']) {expect(debate).not.toContain(name);}
  });

  it('records each round, rejects the quote that is not on its lines with what it cited, and writes the synthesis', async () => {
    const { dir, io, record } = setup();
    expect(await consultRun(FOLDER, io, { maxRounds: 2 })).toBe(0);
    const first = record(1);
    expect(first.mode).toBe('consult');
    expect(first.commit).toBe('b'.repeat(40));
    expect(Object.keys(first.files)).toEqual([BRIEF, 'docs/plan.md']);
    expect(first.labels).toEqual({ [label('Grok')]: 'Grok', [label('Gemini')]: 'Gemini', [label('Claude')]: 'Claude' });
    expect(first.seats.map((seat) => [seat.seat, seat.ok, seat.requested_model, seat.model, seat.effort])).toEqual(expect.arrayContaining([['Grok', true, 'grok-4.7', 'grok-4.7', 'high'], ['Gemini', true, 'gemini-4-argon', 'gemini-4-argon', 'high'], ['Claude', true, 'claude-opus-5-5', 'claude-opus-5-5', 'high']]));
    expect(first.findings.map((one) => one.id).sort()).toEqual([`${label('Grok')}1`, `${label('Gemini')}1`, `${label('Claude')}1`].sort());
    const madeUp = finding('Made-up quote', { quote: 'never written' });
    expect(first.rejected).toEqual([{
      label: label('Claude'),
      kind: 'finding',
      title: 'Made-up quote',
      reason: 'the quote is not on docs/plan.md:3-3',
      item: madeUp,
      anchor: { file: 'docs/plan.md', line_start: 3, line_end: 3, quote: 'never written' },
      cited: ['Step 2: delete old readings.'],
    }]);
    expect(first.notes).toEqual([]);
    expect(record(2).responses).toHaveLength(3);
    expect(existsSync(join(dir, 'round-3.json'))).toBe(false);
    const synthesis = readFileSync(join(dir, 'synthesis.md'), 'utf8');
    expect(synthesis).toContain('### Open disagreement (1)');
    expect(synthesis).toContain(`#### ${label('Claude')}1 · high · conflict · Claude sees a conflict`);
    expect(existsSync(join(dir, 'consult.lock'))).toBe(false);
  });

  it('keeps every attempt in full: the request as sent, the reply as received, its events, and what was made of it', async () => {
    const { dir, io, sent, out, record, attemptFile, meta } = setup();
    expect(await consultRun(FOLDER, io, { maxRounds: 2 })).toBe(0);
    const grok = inRound(sent, 'Grok', 1)?.body ?? '';
    expect(attemptFile(1, 'grok', 1, 'request.json')).toBe(grok);
    expect(attemptFile(1, 'grok', 1, 'reply.sse')).toBe(grokReply(JSON.stringify(defaultScript()['Grok']?.(1))).body);
    expect(eventTypes(attemptFile(1, 'grok', 1, 'events.jsonl'))).toEqual(['request', 'response', 'data', 'end']);
    expect(meta(1, 'grok', 1)).toMatchObject({
      ok: true,
      status: 200,
      headers: { 'x-request-id': 'Grok-reply' },
      request_sha256: createHash('sha256').update(grok).digest('hex'),
      returned_model: 'grok-4.7',
      raw_usage: { input_tokens: 9, output_tokens: 3 },
    });
    expect(attemptFile(1, 'claude', 1, 'stdout.jsonl')).toContain('"subtype":"init"');
    expect(record(1).seats.find((seat) => seat.seat === 'Gemini')?.attempts).toEqual([{ attempt: 1, folder: `${FOLDER}/raw/round-1/gemini/attempt-1`, seconds: 0, outcome: 'ok', billed: 'yes' }]);
    expect(existsSync(join(dir, 'raw/round-2/claude/attempt-1/meta.json'))).toBe(true);

    const run: unknown = JSON.parse(readFileSync(join(dir, 'run.json'), 'utf8'));
    expect(run).toMatchObject({
      command: 'consult-run',
      mode: 'consult',
      arguments: { consult_dir: FOLDER, max_rounds: 2, seats: null },
      commit: 'b'.repeat(40),
      claude_version: '2.1.317 (Claude Code)',
      outcome: 'finished',
      exit_code: 0,
      env_names: [...Object.keys(TOOLING_ENV), 'HOME', 'PATH'].sort(),
      bundle: { total: { files: 2, lines: 6 } },
    });
    const log = readFileSync(join(dir, 'run.log'), 'utf8');
    for (const line of out) {expect(log).toContain(` out ${line}\n`);}
  });

  it('never writes a key, or a variable value, into the consult folder', async () => {
    const { dir, io } = setup();
    expect(await consultRun(FOLDER, io, { maxRounds: 2 })).toBe(0);
    const everything = filesUnder(dir).map((file) => readFileSync(file, 'utf8')).join('\n');
    for (const secret of [KEYS.Grok, KEYS.Gemini, '/home/owner']) {expect(everything).not.toContain(secret);}
    expect(everything).toContain('(redacted)');
  });

  it('keeps the part of a reply that arrived before the connection dropped, with the error and where it came', async () => {
    const script = defaultScript();
    const partial = sse([{ type: 'response.output_text.delta', delta: '{"summ' }]);
    const reset = Object.assign(new Error('socket hang up'), { code: 'ECONNRESET' });
    // Call 1 drops halfway, call 2 is round 1's retry, call 3 is round 2.
    const { io, record, attemptFile, meta } = setup({ ...script, Grok: (call) => (call === 1 ? { status: 200, body: partial, drop: reset } : (script['Grok']?.(call - 1) ?? answer())) });
    expect(await consultRun(FOLDER, io, { maxRounds: 2 })).toBe(0);
    expect(attemptFile(1, 'grok', 1, 'reply.sse')).toBe(partial);
    // A drop after the 200 may have been billed for what was generated before it.
    expect(meta(1, 'grok', 1)).toMatchObject({ ok: false, outcome: 'network', code: 'ECONNRESET', billed: 'maybe', retry: true, wait_ms: 1000, problem: 'the request failed: socket hang up', error: { code: 'ECONNRESET', message: 'socket hang up', phase: `after ${Buffer.byteLength(partial)} bytes` } });
    expect(eventTypes(attemptFile(1, 'grok', 1, 'events.jsonl'))).toEqual(['request', 'response', 'data', 'error']);
    expect(record(1).seats.find((seat) => seat.seat === 'Grok')?.attempts.map((one) => one.problem)).toEqual(['the request failed: socket hang up', undefined]);
  });

  it('records a second position on a question as rejected, and a seat that gave no position as a note', async () => {
    const script = defaultScript();
    const twice = answer({ positions: [...answer().positions, { question_id: 'Q1', position: 'Delete.', reasons: 'Space.', confidence: 0.5, citations: [], changed_by: [] }] });
    const { io, record } = setup({ ...script, Grok: (round) => (round === 1 ? twice : (script['Grok']?.(round) ?? answer())), Gemini: (round) => (round === 1 ? answer({ positions: [] }) : (script['Gemini']?.(round) ?? answer())) });
    expect(await consultRun(FOLDER, io, { maxRounds: 2 })).toBe(0);
    expect(record(1).rejected).toEqual(expect.arrayContaining([expect.objectContaining({ label: label('Grok'), kind: 'position', reason: 'a second position on Q1; the first is kept' })]));
    expect(record(1).notes).toEqual([{ label: label('Gemini'), title: 'position on Q1', problem: 'no position on Q1' }]);
  });

  it('runs a third round with --max-rounds 3 only while a disagreement is open', async () => {
    const open = setup();
    expect(await consultRun(FOLDER, open.io, { maxRounds: 3 })).toBe(0);
    expect(existsSync(join(open.dir, 'round-3.json'))).toBe(true);

    const settled = setup(defaultScript(false));
    expect(await consultRun(FOLDER, settled.io, { maxRounds: 3 })).toBe(0);
    expect(existsSync(join(settled.dir, 'round-3.json'))).toBe(false);
    expect(settled.out).toContain('no open disagreement after round 2; no round 3');
  });

  it('records a seat that fails, keeps its reply, and goes on with the others', async () => {
    const script = defaultScript();
    const { io, err, record, attemptFile } = setup({ ...script, Grok: (round) => (round === 1 ? { status: 401, body: 'bad key' } : (script['Grok']?.(round) ?? answer())) });
    expect(await consultRun(FOLDER, io, { maxRounds: 2 })).toBe(0);
    expect(record(1).seats.find((seat) => seat.seat === 'Grok')).toMatchObject({ ok: false, problem: 'the API answered 401', attempts: [{ attempt: 1, problem: 'the API answered 401', retry: false }] });
    expect(attemptFile(1, 'grok', 1, 'reply.sse')).toBe('bad key');
    expect(err).toContain(`Grok attempt 1 of 5 failed: the API answered 401; data in ${FOLDER}/raw/round-1/grok/attempt-1`);
  });

  it('sends a Gemini request that fails with a retryable code four more times, waiting 1, 2, 4 and 8 seconds', async () => {
    const unavailable = (): Reply => ({ status: 503, body: JSON.stringify({ error: { code: 'service_unavailable', message: 'busy' } }) });
    const { io, sent, slept, err } = setup({ ...defaultScript(), Gemini: unavailable });
    expect(await consultRun(FOLDER, io, { maxRounds: 2, seats: ['gemini'] })).toBe(1);
    expect(sent.filter((one) => one.seat === 'Gemini')).toHaveLength(5);
    expect(slept).toEqual([1000, 2000, 4000, 8000]);
    expect(err).toContain('Gemini attempt 5 of 5 failed: the API answered 503 (service_unavailable); data in dist/reports/tools/review/consult/sample/2026-11-06T12-00-00-000Z/raw/round-1/gemini/attempt-5');
  });

  it('does not send a Gemini answer cut at the output limit again, and keeps its reply', async () => {
    const script = defaultScript();
    // The script counts calls from 1: call 1 is round 1, cut; call 2 is round 2.
    const { io, sent, record, attemptFile } = setup({ ...script, Gemini: (call) => (call === 1 ? geminiCut() : (script['Gemini']?.(call) ?? answer())) });
    expect(await consultRun(FOLDER, io, { maxRounds: 2 })).toBe(0);
    expect(sent.filter((one) => one.seat === 'Gemini')).toHaveLength(2);
    expect(record(1).seats.find((seat) => seat.seat === 'Gemini')).toMatchObject({ ok: false, attempts: [{ attempt: 1, retry: false }], effort: 'high', problem: 'the answer was cut at the output limit' });
    expect(attemptFile(1, 'gemini', 1, 'reply.sse')).toBe(geminiCut().body);
  });

  it('sends the same Gemini request again, at thinking level high, after a server error', async () => {
    const script = defaultScript();
    // Call 1 fails, call 2 is round 1's retry, call 3 is round 2.
    const { io, sent } = setup({ ...script, Gemini: (call) => (call === 1 ? { status: 500, body: 'busy' } : (script['Gemini']?.(call - 1) ?? answer())) });
    expect(await consultRun(FOLDER, io, { maxRounds: 2 })).toBe(0);
    const gemini = sent.filter((one) => one.seat === 'Gemini');
    expect(gemini.map((one) => thinkingLevel(one.body))).toEqual(['high', 'high', 'high']);
    expect(gemini[1]?.body).toBe(gemini[0]?.body);
  });

  it('runs a calibration: only the named seats, round 1 only, recorded under dist/reports beside a finished consult', async () => {
    const { root, dir, io, sent, out } = setup();
    writeFileSync(join(dir, 'round-1.json'), '{}');
    expect(await consultRun(FOLDER, io, { maxRounds: 2, seats: ['gemini'] })).toBe(0);
    expect(sent.map((one) => one.seat)).toEqual(['Gemini']);
    expect(readFileSync(join(dir, 'round-1.json'), 'utf8')).toBe('{}');
    const folder = join(root, 'dist/reports/tools/review/consult/sample/2026-11-06T12-00-00-000Z');
    const calibration: RoundRecord = JSON.parse(readFileSync(join(folder, 'round-1.json'), 'utf8'));
    expect(calibration.mode).toBe('calibration');
    expect(calibration.labels).toEqual({ [label('Gemini')]: 'Gemini' });
    expect(calibration.seats).toEqual([expect.objectContaining({ seat: 'Gemini', ok: true, effort: 'high', attempts: [expect.objectContaining({ attempt: 1 })] })]);
    expect(existsSync(join(folder, 'round-2.json'))).toBe(false);
    expect(existsSync(join(folder, 'raw/round-1/gemini/attempt-1/reply.sse'))).toBe(true);
    const run: unknown = JSON.parse(readFileSync(join(folder, 'run.json'), 'utf8'));
    expect(run).toMatchObject({ mode: 'calibration', arguments: { seats: ['gemini'] }, outcome: 'finished' });
    expect(existsSync(join(dir, 'run.json'))).toBe(false);
    expect(existsSync(join(dir, 'raw'))).toBe(false);
    expect(out).toContain('synthesis written to dist/reports/tools/review/consult/sample/2026-11-06T12-00-00-000Z/synthesis.md (untrusted reviewer text)');
  });

  it('fails a calibration whose one seat gives no answer', async () => {
    const { io, err } = setup({ ...defaultScript(), Gemini: () => geminiCut() });
    expect(await consultRun(FOLDER, io, { maxRounds: 2, seats: ['gemini'] })).toBe(1);
    expect(err).toContain('only 0 seats answered round 1: no cross-examination is possible; the record so far is in dist/reports/tools/review/consult/sample/2026-11-06T12-00-00-000Z');
  });

  it('stops after writing the record when fewer than two seats answer', async () => {
    const failed = (): Reply => ({ status: 401, body: 'bad key' });
    const { dir, io, err } = setup({ ...defaultScript(), Grok: failed, Gemini: failed });
    expect(await consultRun(FOLDER, io, { maxRounds: 2 })).toBe(1);
    expect(existsSync(join(dir, 'round-1.json'))).toBe(true);
    expect(existsSync(join(dir, 'synthesis.md'))).toBe(true);
    expect(existsSync(join(dir, 'round-2.json'))).toBe(false);
    expect(err).toContain(`only 1 seat answered round 1: no cross-examination is possible; the record so far is in ${FOLDER}`);
    const run: unknown = JSON.parse(readFileSync(join(dir, 'run.json'), 'utf8'));
    expect(run).toMatchObject({ outcome: 'finished', exit_code: 1 });
  });

  it('sends each key only in its own header, and asks Google not to store the request', async () => {
    const { dir, io, sent } = setup();
    await consultRun(FOLDER, io, { maxRounds: 2 });
    const grok = inRound(sent, 'Grok', 1);
    const grok2 = inRound(sent, 'Grok', 2);
    const gemini = inRound(sent, 'Gemini', 1);
    expect(grok?.headers['Authorization']).toBe(`Bearer ${KEYS.Grok}`);
    expect(gemini?.headers['x-goog-api-key']).toBe(KEYS.Gemini);
    expect(gemini?.headers['Authorization']).toBeUndefined();
    for (const one of [grok, gemini]) {expect(one?.body).not.toContain('test-key');}
    expect(gemini?.body).toContain('"store":false');
    const expectedCacheKey = createHash('sha256').update(`${dir}:Grok`).digest('hex');
    expect(JSON.parse(grok?.body ?? '{}')).toMatchObject({
      reasoning: { effort: 'high' },
      temperature: 0.7,
      top_p: 0.95,
      max_output_tokens: 128000,
      prompt_cache_key: expectedCacheKey,
      store: false,
    });
    expect(JSON.parse(grok2?.body ?? '{}')).toMatchObject({ prompt_cache_key: expectedCacheKey });
    expect(JSON.parse(gemini?.body ?? '{}')).toMatchObject({
      generation_config: { thinking_level: 'high', seed: 42 },
    });
  });

  type Setup = ReturnType<typeof setup>;
  const refusals: [string, (t: Setup) => void, (t: Setup) => string][] = [
    ['a folder that already holds a consult', (t) => writeFileSync(join(t.dir, 'round-1.json'), '{}'), () => `${FOLDER} already holds a consult (round-1.json); a new question goes in a new folder`],
    ['a folder an earlier run was stopped in', (t) => writeFileSync(join(t.dir, 'run.json'), '{}'), () => `${FOLDER} already holds a consult (run.json); a new question goes in a new folder`],
    ['a scope path outside the repository', (t) => t.scope(['../outside.md']), () => 'scope path ../outside.md is outside the repository'],
    ['a scope file that does not exist', (t) => t.scope(['docs/none.md']), () => 'scope path docs/none.md is not a file'],
    ['a question id given twice', (t) => writeFileSync(join(t.dir, 'consult.json'), JSON.stringify({ title: 'T', questions: [{ id: 'Q1', text: 'Q' }, { id: 'Q1', text: 'R' }], scope: [] })), () => 'question id Q1 appears more than once'],
    ['a scope path listed twice', (t) => t.scope(['docs/plan.md', 'docs/plan.md']), () => 'scope path docs/plan.md is listed more than once'],
    ['a scope file that links outside the repository', (t) => {
      const outside = join(mkdtempSync(join(tmpdir(), 'consult-outside-')), 'secret.md');
      writeFileSync(outside, '# Not in the repository\n');
      symlinkSync(outside, join(t.root, 'docs/link.md'));
      t.scope(['docs/link.md']);
    }, () => 'scope path docs/link.md links outside the repository'],
    ['a brief that links outside the governance root', (t) => {
      const outside = join(mkdtempSync(join(tmpdir(), 'consult-outside-')), 'brief.md');
      writeFileSync(outside, '# Not in the repository\n');
      rmSync(join(t.dir, 'brief.md'));
      symlinkSync(outside, join(t.dir, 'brief.md'));
    }, () => `${BRIEF} links outside the governance root`],
    ['a brief that links to a capstone file', (t) => {
      rmSync(join(t.dir, 'brief.md'));
      symlinkSync(join(t.root, 'docs/plan.md'), join(t.dir, 'brief.md'));
    }, () => `${BRIEF} links outside the governance root`],
    ['a scope file in the governance root, which capstone ignores', (t) => t.scope([`.governance/${BRIEF}`]), () => `commit the bundle first: .governance/${BRIEF}`],
    ['a scope link whose file is not committed', (t) => {
      writeFileSync(join(t.root, 'docs/target.md'), '# Target\n');
      symlinkSync(join(t.root, 'docs/target.md'), join(t.root, 'docs/alias.md'));
      t.scope(['docs/alias.md']);
      t.state.dirty.add('docs/target.md');
    }, () => 'commit the bundle first: docs/target.md'],
    ['a binary scope file', (t) => {
      writeFileSync(join(t.root, 'docs/data.bin'), Buffer.from([0x41, 0x00, 0x42]));
      t.scope(['docs/data.bin']);
    }, () => 'scope path docs/data.bin is binary (it has a NUL byte)'],
    ['a scope file that is not UTF-8', (t) => {
      // "café" in Latin-1: the é byte alone is not UTF-8.
      writeFileSync(join(t.root, 'docs/latin.md'), Buffer.from([0x63, 0x61, 0x66, 0xe9, 0x0a]));
      t.scope(['docs/latin.md']);
    }, () => 'scope path docs/latin.md is not valid UTF-8'],
    ['a brief that is not committed in the governance repository', (t) => t.state.dirty.add(join(t.dir, 'brief.md')), () => `commit the bundle first: ${BRIEF}`],
    ['a key the tooling project does not hold', (t) => t.vault.secrets.delete('XAI_API_KEY'), () => 'Grok: API key not readable: the Bitwarden project in CAPSTONE_TOOLING_BWS_PROJECT_ID has no secret XAI_API_KEY'],
    ['a claude that cannot start', (t) => {
      t.state.claudeVersion = { code: 1, stdout: '', stderr: '', spawnError: { code: 'ENOENT', message: 'spawn claude ENOENT' } };
    }, () => 'Claude: claude could not start: spawn claude ENOENT'],
  ];

  it.each(refusals)('refuses %s, asks no one, and starts no run', async (_case, change, problem) => {
    const t = setup();
    change(t);
    expect(await consultRun(FOLDER, t.io, { maxRounds: 2 })).toBe(1);
    expect(t.err).toContain(problem(t));
    expect(t.sent).toHaveLength(0);
    expect(existsSync(join(t.dir, 'raw'))).toBe(false);
    expect(existsSync(join(t.dir, 'consult.lock'))).toBe(false);
  });

  const foldersOutside: [string, (t: Setup) => string][] = [
    ['an absolute path in capstone', (t) => join(t.root, 'docs')],
    ['a relative path that leaves the governance root', () => '../docs'],
  ];

  it.each(foldersOutside)('refuses a consult folder outside the governance root (%s), and asks no one', async (_case, argument) => {
    const t = setup();
    const dirArg = argument(t);
    expect(await consultRun(dirArg, t.io, { maxRounds: 2 })).toBe(1);
    expect(t.err).toEqual([`${dirArg} is outside the governance root ${t.governance}: a consult folder is kept there`]);
    expect(t.sent).toHaveLength(0);
  });

  const foldersInside: [string, (t: Setup) => string][] = [
    ['its path from the working folder', () => `.governance/${FOLDER}`],
    ['its absolute path', (t) => t.dir],
  ];

  it.each(foldersInside)('finds the consult folder in the governance root by %s', async (_case, argument) => {
    const t = setup();
    expect(await consultRun(argument(t), t.io, { maxRounds: 2 })).toBe(0);
    expect(existsSync(join(t.dir, 'synthesis.md'))).toBe(true);
  });

  it('refuses without a governance root, and asks no one', async () => {
    const t = setup();
    rmSync(t.governance, { recursive: true });
    expect(await consultRun(FOLDER, t.io, { maxRounds: 2 })).toBe(1);
    expect(t.err).toEqual([expect.stringContaining(`the governance root ${t.governance} is not a folder`)]);
    expect(t.sent).toHaveLength(0);
  });

  it("names capstone's commit in every record, not the governance repository's", async () => {
    const { dir, io, record } = setup();
    expect(await consultRun(FOLDER, io, { maxRounds: 2 })).toBe(0);
    expect([record(1).commit, record(2).commit]).toEqual([CAPSTONE_HEAD, CAPSTONE_HEAD]);
    const run: unknown = JSON.parse(readFileSync(join(dir, 'run.json'), 'utf8'));
    expect(run).toMatchObject({ commit: CAPSTONE_HEAD });
  });

  it('leaves the record of a run that ended during its preflight untouched', async () => {
    const t = setup();
    const earlier = '{"outcome":"failed"}\n';
    const io: Io = {
      ...t.io,
      run: (command, args, options) => {
        // Another run of this folder fails and releases the lock while this one is still in preflight.
        if (command === 'claude' && args[0] === '--version') {writeFileSync(join(t.dir, 'run.json'), earlier);}
        return t.io.run(command, args, options);
      },
    };
    expect(await consultRun(FOLDER, io, { maxRounds: 2 })).toBe(1);
    expect(t.err).toContain(`${FOLDER} already holds a consult (run.json); a new question goes in a new folder`);
    expect(t.sent).toHaveLength(0);
    expect(readFileSync(join(t.dir, 'run.json'), 'utf8')).toBe(earlier);
    expect(existsSync(join(t.dir, 'consult.lock'))).toBe(false);
  });

  it('reports every preflight problem at once', async () => {
    const t = setup();
    t.state.dirty.add('docs/plan.md');
    t.vault.secrets.set('GEMINI_API_KEY', '');
    expect(await consultRun(FOLDER, t.io, { maxRounds: 2 })).toBe(1);
    expect(t.err).toEqual(expect.arrayContaining([
      'commit the bundle first: docs/plan.md',
      'Gemini: API key not readable: the secret GEMINI_API_KEY in the Bitwarden project in CAPSTONE_TOOLING_BWS_PROJECT_ID is empty',
    ]));
    expect(t.err).toHaveLength(2);
    expect(existsSync(join(t.dir, 'run.json'))).toBe(false);
  });

  it('checks only the seats a calibration asks', async () => {
    const t = setup();
    t.vault.secrets.delete('XAI_API_KEY');
    t.state.claudeVersion = { code: 1, stdout: '', stderr: '', spawnError: { code: 'ENOENT', message: 'spawn claude ENOENT' } };
    expect(await consultRun(FOLDER, t.io, { maxRounds: 2, seats: ['gemini'] })).toBe(0);
    expect(t.sent.map((one) => one.seat)).toEqual(['Gemini']);
  });
});
