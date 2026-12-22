import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fakeVault, TOOLING_ENV } from '../../../tests/mocks/fake-vault.mock.ts';
import type { Io, RunResult } from '../../../types.ts';
import { CONSTITUTION, STANDING_RULES } from '../../constants.ts';
import { gitBlobHash } from '../../functions/git-blob-hash.ts';

export type Request = { readonly url: string; readonly headers: Record<string, string>; readonly body: string; readonly idleMs: number };

// A reply as the server sends it.
export type MockSeatReply = { readonly status: number; readonly body: string };

export const PARENT_ENV = {
  PATH: '/usr/bin',
  HOME: '/home/owner',
  USER: 'owner',
  GITHUB_TOKEN: 'secret',
};

export const GROK_URL = 'https://api.x.ai/v1/responses';
export const KEYS = { Grok: 'xai-test-key-0123456789', Gemini: 'gemini-test-key-9876543210' };

// The spec files setup() writes have one line each, so a finding cites line 1.
export function critiqueFinding(title: string, file = 'plan.md', lineStart = 1, lineEnd = 1): Record<string, unknown> {
  return { severity: 'high', title, body: `The plan misses ${title}.`, file, line_start: lineStart, line_end: lineEnd, confidence: 0.8, recommendation: `Add ${title}.` };
}

export function answer(findings: unknown[], summary = 'One gap.', notes: unknown = []): string {
  return JSON.stringify({ verdict: 'needs-attention', summary, findings, notes });
}

function events(chunks: unknown[]): string {
  return `${chunks.map((chunk) => `data: ${JSON.stringify(chunk)}\n\n`).join('')}data: [DONE]\n\n`;
}

// A streamed Interactions API reply as Google sends it: the answer in text deltas, then interaction.completed with
// the model, the status and the usage.
export function geminiReply(content: string, model = 'gemini-4-argon'): MockSeatReply {
  const half = Math.ceil(content.length / 2);
  return {
    status: 200,
    body: events([
      ...[content.slice(0, half), content.slice(half)].filter((part) => part !== '').map((text) => ({ event_type: 'step.delta', index: 1, delta: { type: 'text', text } })),
      { event_type: 'interaction.completed', interaction: { status: 'completed', model, usage: { total_input_tokens: 950, total_output_tokens: 400, total_thought_tokens: 250 } } },
    ]),
  };
}

// A streamed Responses API reply as xAI sends it: reasoning summaries, the answer in parts, then a closing
// event (`response.completed` with the model and usage, or another kind given by `end`).
export function grokReply(content: string, options: { model?: string | null; end?: Record<string, unknown> | null; usage?: unknown } = {}): MockSeatReply {
  const model = options.model === undefined ? { model: 'grok-4.7' } : options.model === null ? {} : { model: options.model };
  const half = Math.ceil(content.length / 2);
  const usage = options.usage ?? { input_tokens: 900, output_tokens: 300, output_tokens_details: { reasoning_tokens: 200 } };
  const end = options.end === undefined ? { type: 'response.completed', response: { ...model, status: 'completed', usage } } : options.end;
  return {
    status: 200,
    body: events([
      { type: 'response.created', response: { ...model, status: 'in_progress' } },
      { type: 'response.reasoning_summary_text.delta', delta: 'Thinking' },
      ...[content.slice(0, half), content.slice(half)].filter((part) => part !== '').map((delta) => ({ type: 'response.output_text.delta', delta })),
      ...(end === null ? [] : [end]),
    ]),
  };
}

// What claude -p prints with --output-format stream-json: the init event of a blind session on the subscription,
// then the result with the structured answer.
export function claudeReply(content: string, model = 'claude-opus-5-5'): RunResult {
  const structured: unknown = JSON.parse(content);
  const lines = [
    { type: 'system', subtype: 'init', tools: ['StructuredOutput'], mcp_servers: [], apiKeySource: 'none' },
    { type: 'result', subtype: 'success', is_error: false, structured_output: structured, modelUsage: { [model]: {} }, usage: { input_tokens: 800, output_tokens: 250 } },
  ];
  return { code: 0, stdout: `${lines.map((line) => JSON.stringify(line)).join('\n')}\n`, stderr: '' };
}

export const VALID: Record<string, MockSeatReply> = {
  Grok: grokReply(answer([critiqueFinding('X')], 'Grok summary.')),
  Gemini: geminiReply(answer([critiqueFinding('Y', 'spec.md')], 'Gemini summary.')),
};

export const CLAUDE_VALID = claudeReply(answer([critiqueFinding('Z', 'tasks.md')], 'Claude summary.'));

export function setup(spec = '008-sample') {
  const root = mkdtempSync(join(tmpdir(), 'review-repo-'));
  // The governance root: the checkout of the governance repository inside capstone, where critique records live.
  const governance = join(root, '.governance');
  mkdirSync(governance);
  mkdirSync(join(root, '.specify/memory'), { recursive: true });
  writeFileSync(join(root, CONSTITUTION), '# Constitution\n\n**Version**: 1.7.0 | **Ratified**: x\n');
  // The shared standing rules every round sends after the constitution (spec 016 FR-008).
  mkdirSync(join(root, 'docs/ai-workflow'), { recursive: true });
  writeFileSync(join(root, STANDING_RULES), '# Standing Rules\n');
  // The reviewers' keys in the developer's Bitwarden tooling project, read through a fake bws (ADR 0089)
  const vault = fakeVault({ XAI_API_KEY: KEYS.Grok, GEMINI_API_KEY: KEYS.Gemini });
  const dirArg = `specs/${spec}`;
  const dir = join(root, dirArg);
  // The spec's record folder under the governance root; a spec's first critique-run or critique-skip makes it.
  const recordDir = join(governance, dirArg);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'spec.md'), '# Feature Specification: Sample\n');
  writeFileSync(join(dir, 'plan.md'), '# Plan\n');
  writeFileSync(join(dir, 'tasks.md'), '# Tasks\n');

  // What claude --version gives, and each claude -p run: its arguments and stdin.
  const claudeVersion: RunResult = { code: 0, stdout: '2.1.317 (Claude Code)\n', stderr: '' };
  const claudeCalls: { args: readonly string[]; input: string }[] = [];
  const state = {
    head: 'a'.repeat(40),
    // Files with uncommitted changes: an artifact by its name in the spec folder, a record by its full path.
    dirty: new Set<string>(),
    // Whether the governance folder is a Git repository of its own; when it is not, git finds capstone's around it.
    governanceRepository: true,
    tracked: new Set<string>(),
    committed: new Set<string>(),
    // The reply each API seat gives on its nth attempt (from 1).
    reply: (reviewer: string, _attempt: number): MockSeatReply | Error => VALID[reviewer] ?? new Error('unknown reviewer'),
    // What claude -p gives on its nth run (from 1).
    claude: (_attempt: number): RunResult => CLAUDE_VALID,
    claudeVersion,
    claudeCalls,
    duringRequest: (_url: string): void => undefined,
  };
  const requests: Request[] = [];
  const out: string[] = [];
  const err: string[] = [];
  // Each wait before a retry, in ms.
  const slept: number[] = [];

  const io: Io = {
    cwd: root,
    env: { ...PARENT_ENV, ...TOOLING_ENV },
    bws: vault.bws,
    now: () => new Date('2026-10-22T12:00:00Z'),
    sleep: (ms) => {
      slept.push(ms);
      return Promise.resolve();
    },
    random: () => 0,
    out: (line) => out.push(line),
    err: (line) => err.push(line),
    run: async (command, args, options) => {
      if (command === 'claude') {
        if (args[0] === '--version') {return state.claudeVersion;}
        state.claudeCalls.push({ args, input: options.input ?? '' });
        const result = state.claude(state.claudeCalls.length);
        options.onOutput?.('stdout', result.stdout);
        return result;
      }
      if (command !== 'git') {throw new Error(`unexpected ${command}`);}
      // Git answers for the repository the folder is in: capstone, or the governance repository inside it.
      const inGovernance = options.cwd.startsWith(governance);
      if (args[1] === '--show-toplevel') {return { code: 0, stdout: `${inGovernance && state.governanceRepository ? governance : root}\n`, stderr: '' };}
      // The governance repository has no commit yet, as a new clone of it: HEAD names nothing there.
      if (args[0] === 'rev-parse' && inGovernance) {return { code: 128, stdout: '', stderr: "fatal: ambiguous argument 'HEAD': unknown revision or path not in the working tree.\n" };}
      if (args[0] === 'rev-parse') {return { code: 0, stdout: `${state.head}\n`, stderr: '' };}
      if (args[0] === 'ls-files') {return { code: 0, stdout: [...state.tracked].map((name) => `${name}\0`).join(''), stderr: '' };}
      if (args[0] === 'ls-tree') {return { code: 0, stdout: [...state.committed].map((name) => `${name}\0`).join(''), stderr: '' };}
      const name = args[args.length - 1] ?? '';
      const dirty = state.dirty.has(name) || state.dirty.has(join(options.cwd, name));
      return { code: 0, stdout: dirty ? ` M ${name}\n` : '', stderr: '' };
    },
    post: async (url, request) => {
      requests.push({ url, ...request });
      state.duringRequest(url);
      const reviewer = url === GROK_URL ? 'Grok' : 'Gemini';
      const reply = state.reply(reviewer, requests.filter((one) => one.url === url).length);
      if (reply instanceof Error) {throw reply;}
      request.sink.response(reply.status, {});
      request.sink.data(Buffer.from(reply.body));
    },
  };

  const record = () => readFileSync(join(recordDir, 'critique.md'), 'utf8');
  const writeRecord = (text: string) => {
    mkdirSync(recordDir, { recursive: true });
    writeFileSync(join(recordDir, 'critique.md'), text);
  };
  // The lock a run of this spec holds, beside the record.
  const writeLock = (text: string) => {
    mkdirSync(recordDir, { recursive: true });
    writeFileSync(join(recordDir, 'critique.md.lock'), text);
  };
  const writeSpecFile = (name: string, text: string) => {
    mkdirSync(dirname(join(dir, name)), { recursive: true });
    writeFileSync(join(dir, name), text);
  };
  const sentTo = (url: string) => requests.filter((one) => one.url === url);
  // A request body, parsed.
  const body = (request: Request | undefined): Record<string, unknown> => {
    const parsed: unknown = JSON.parse(request?.body ?? '{}');
    return typeof parsed === 'object' && parsed !== null ? Object.fromEntries(Object.entries(parsed)) : {};
  };
  // A message of the Responses API's input list (Grok): 0 is the system prompt, 1 the user message.
  const grokMessage = (request: Request | undefined, index: number): string => {
    const input = body(request)['input'];
    const message: unknown = Array.isArray(input) ? input[index] : undefined;
    return typeof message === 'object' && message !== null && 'content' in message && typeof message.content === 'string' ? message.content : '';
  };
  // The prompt's user message: the second input message for the Responses API (Grok), the input string for the
  // Interactions API (Gemini).
  const userMessage = (request: Request | undefined): string => {
    const input = body(request)['input'];
    return typeof input === 'string' ? input : grokMessage(request, 1);
  };
  // The value after a flag in the first claude -p run.
  const claudeArg = (flag: string): string | undefined => {
    const args = state.claudeCalls[0]?.args ?? [];
    const at = args.indexOf(flag);
    return at < 0 ? undefined : args[at + 1];
  };
  return { root, governance, dir, recordDir, dirArg, vault, state, requests, out, err, slept, io, record, writeRecord, writeLock, writeSpecFile, sentTo, body, grokMessage, userMessage, claudeArg };
}

// Design documents, and files in the spec folder a critique does not cover.
export function addDesignDocuments(t: ReturnType<typeof setup>): void {
  t.writeSpecFile('data-model.md', '# Data model\n');
  t.writeSpecFile('contracts/b.md', '# B\n');
  t.writeSpecFile('contracts/a.md', '# A\n');
  t.writeSpecFile('checklists/requirements.md', '# Checklist\n');
  t.writeSpecFile('handoff.md', '# Hand-off\n');
}

export const DESIGN_FILES = ['data-model.md', 'contracts/a.md', 'contracts/b.md'];

export function recordText(dir: string, options: { reviewer?: string; status?: string; design?: string[]; rounds: string[] }): string {
  const hash = (name: string) => gitBlobHash(readFileSync(join(dir, name)));
  return [
    '# Critique: Sample',
    '',
    `- **Status**: ${options.status ?? 'open'}`,
    `- **Reviewer**: ${options.reviewer ?? 'Grok Build (xAI), grok CLI 1.0.62, via tools-review'}`,
    '- **Model**: grok-4.6-build',
    '- **Date**: 2026-10-22',
    `- **Reviewed commit**: ${'a'.repeat(40)}`,
    '- **Inputs**: spec.md, plan.md, tasks.md (full text), constitution 1.7.0',
    '- **Artifact hashes**:',
    `  - spec.md: ${hash('spec.md')}`,
    `  - plan.md: ${hash('plan.md')}`,
    `  - tasks.md: ${hash('tasks.md')}`,
    ...(options.design ?? []).map((name) => `  - ${name}: ${hash(name)}`),
    '- **Verdict**: needs-attention',
    '',
    options.rounds.join('\n\n'),
    '',
  ].join('\n');
}

// A reason in the form critique-verify accepts: a kept finding is a note that names the triage test it fails.
export function reasonFor(resolution: string): string {
  return resolution === 'kept' ? 'Note (rule 1): why' : 'why';
}

export function round(number: number, resolutions: string[]): string {
  const rows = resolutions.map((resolution, index) => `| R${number}-C${index + 1} | high | T | plan.md:1-1 | ${resolution} | ${reasonFor(resolution)} |`);
  return [`## Round ${number}`, '', 'Summary.', '', '| ID | Severity | Title | Location | Resolution | Reason |', '|---|---|---|---|---|---|', ...rows].join('\n');
}
