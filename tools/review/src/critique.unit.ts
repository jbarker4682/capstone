import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { run, type Io } from './cli.ts';
import type { RunResult } from './exec.ts';
import { field, gitBlobHash, parseRecord } from './record.ts';

type Call = { command: string; args: readonly string[]; cwd: string; env: NodeJS.ProcessEnv; files: string[]; prompt: string };

const PARENT_ENV = {
  PATH: '/usr/bin',
  HOME: '/home/owner',
  USER: 'owner',
  LANG: 'C.UTF-8',
  TERM: 'xterm',
  TMPDIR: '/tmp',
  SHELL: '/bin/bash',
  GITHUB_TOKEN: 'secret',
};

const FINDING = {
  severity: 'high',
  title: 'Gap | here',
  body: 'The plan misses X.',
  file: 'plan.md',
  line_start: 3,
  line_end: 4,
  confidence: 0.8,
  recommendation: 'Add a task for X.',
};

function grokOutput(findings: unknown[], models: string[] = ['grok-4.6-build']): string {
  return JSON.stringify({
    text: '…',
    sessionId: 'session-1',
    modelUsage: Object.fromEntries(models.map((model) => [model, { modelCalls: 1 }])),
    structuredOutput: { verdict: 'needs-attention', summary: 'One gap.', findings },
  });
}

const FILES = ['spec.md', 'plan.md', 'tasks.md', 'constitution.md'];

// grok's session rows for read_file calls that return the whole of each named file from the folder.
function readRows(work: string, names: string[]): unknown[] {
  return names.flatMap((name, index) => {
    const lines = readFileSync(join(work, name), 'utf8').replace(/\n$/, '').split('\n');
    return [
      { type: 'assistant', content: '', tool_calls: [{ id: `call-${index}`, name: 'read_file', arguments: JSON.stringify({ target_file: join(work, name) }) }] },
      { type: 'tool_result', tool_call_id: `call-${index}`, content: `1→${lines.join('\n')}\n` },
    ];
  });
}

function setup(spec = '008-sample') {
  const root = mkdtempSync(join(tmpdir(), 'review-repo-'));
  mkdirSync(join(root, 'bin'));
  writeFileSync(join(root, 'bin/grok'), '');
  mkdirSync(join(root, '.specify/memory'), { recursive: true });
  writeFileSync(join(root, '.specify/memory/constitution.md'), '# Constitution\n\n**Version**: 1.7.0 | **Ratified**: x\n');
  const dirArg = `specs/${spec}`;
  const dir = join(root, dirArg);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'spec.md'), '# Feature Specification: Sample\n');
  writeFileSync(join(dir, 'plan.md'), '# Plan\n');
  writeFileSync(join(dir, 'tasks.md'), '# Tasks\n');

  const state = {
    head: 'a'.repeat(40),
    dirty: new Set<string>(),
    tracked: new Set<string>(),
    committed: new Set<string>(),
    grokInstalled: true,
    bwrapInstalled: true,
    grok: { code: 0, stdout: grokOutput([FINDING]), stderr: '' } as RunResult,
    session: (work: string): unknown[] | undefined => [{ type: 'user', content: [{ type: 'text', text: '<user_query>…' }] }, ...readRows(work, FILES)],
    duringGrok: () => undefined as void,
  };
  const calls: Call[] = [];
  const out: string[] = [];
  const err: string[] = [];

  const io: Io = {
    cwd: root,
    env: { ...PARENT_ENV, PATH: join(root, 'bin') },
    now: () => new Date('2026-10-22T12:00:00Z'),
    out: (line) => out.push(line),
    err: (line) => err.push(line),
    run: async (command, args, { cwd, env }) => {
      const isRun = command === 'bwrap' && args[0] !== '--version';
      calls.push({ command, args, cwd, env, files: isRun ? readdirSync(cwd).sort() : [], prompt: isRun ? readFileSync(join(cwd, 'prompt.md'), 'utf8') : '' });
      if (command === 'git') {
        if (args[1] === '--show-toplevel') return { code: 0, stdout: `${root}\n`, stderr: '' };
        if (args[0] === 'rev-parse') return { code: 0, stdout: `${state.head}\n`, stderr: '' };
        if (args[0] === 'ls-files') return { code: 0, stdout: [...state.tracked].map((name) => `${name}\0`).join(''), stderr: '' };
        if (args[0] === 'ls-tree') return { code: 0, stdout: [...state.committed].map((name) => `${name}\0`).join(''), stderr: '' };
        const name = args[args.length - 1] ?? '';
        return { code: 0, stdout: state.dirty.has(name) ? ` M ${name}\n` : '', stderr: '' };
      }
      if (command === 'grok') {
        return state.grokInstalled ? { code: 0, stdout: 'grok 1.0.62 (abc)\n', stderr: '' } : { code: 1, stdout: '', stderr: 'ENOENT' };
      }
      if (args[0] === '--version') return state.bwrapInstalled ? { code: 0, stdout: 'bubblewrap 0.9.0\n', stderr: '' } : { code: 1, stdout: '', stderr: 'ENOENT' };
      state.duringGrok();
      const sessions = args[args.indexOf('/home/owner/.grok/sessions') - 1] ?? '';
      const rows = state.session(cwd);
      if (rows !== undefined) {
        mkdirSync(join(sessions, 'encoded-cwd/session-1'), { recursive: true });
        writeFileSync(join(sessions, 'encoded-cwd/session-1/chat_history.jsonl'), rows.map((row) => JSON.stringify(row)).join('\n'));
      }
      return state.grok;
    },
  };

  const record = () => readFileSync(join(dir, 'critique.md'), 'utf8');
  const writeRecord = (text: string) => writeFileSync(join(dir, 'critique.md'), text);
  const writeSpecFile = (name: string, text: string) => {
    mkdirSync(dirname(join(dir, name)), { recursive: true });
    writeFileSync(join(dir, name), text);
  };
  return { root, dir, dirArg, state, calls, out, err, io, record, writeRecord, writeSpecFile };
}

// Design documents, and files in the spec folder a critique does not cover.
function addDesignDocuments(t: ReturnType<typeof setup>): void {
  t.writeSpecFile('data-model.md', '# Data model\n');
  t.writeSpecFile('contracts/b.md', '# B\n');
  t.writeSpecFile('contracts/a.md', '# A\n');
  t.writeSpecFile('checklists/requirements.md', '# Checklist\n');
  t.writeSpecFile('handoff.md', '# Hand-off\n');
}

const DESIGN_FILES = ['data-model.md', 'contracts/a.md', 'contracts/b.md'];

function recordText(dir: string, options: { reviewer?: string; status?: string; design?: string[]; rounds: string[] }): string {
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

function round(number: number, resolutions: string[]): string {
  const rows = resolutions.map((resolution, index) => `| R${number}-C${index + 1} | high | T | plan.md:1-1 | ${resolution} | why |`);
  return [`## Round ${number}`, '', 'Summary.', '', '| ID | Severity | Title | Location | Resolution | Reason |', '|---|---|---|---|---|---|', ...rows].join('\n');
}

describe('critique-run', () => {
  it('runs grok in a jail on copies with a minimal environment and records a round', async () => {
    const t = setup();
    expect(await run(['critique-run', t.dirArg], t.io)).toBe(0);

    const grok = t.calls.find((call) => call.command === 'bwrap' && call.args[0] !== '--version');
    const args = grok?.args ?? [];
    const work = grok?.cwd ?? '';
    const binary = realpathSync(join(t.root, 'bin/grok'));
    expect(Object.keys(grok?.env ?? {}).sort()).toEqual(['GROK_HOME', 'HOME', 'LANG', 'PATH', 'SHELL', 'TERM', 'TMPDIR', 'USER']);
    expect(grok?.env['GROK_HOME']).toBe('/home/owner/.grok');
    expect(grok?.env['HOME']).not.toBe('/home/owner');
    expect(args[args.indexOf('--chdir') + 2]).toBe(binary);
    expect(args.slice(args.indexOf('--cwd'), args.indexOf('--cwd') + 2)).toEqual(['--cwd', work]);
    expect(args.slice(args.indexOf('--chdir'), args.indexOf('--chdir') + 2)).toEqual(['--chdir', work]);
    expect(args.slice(args.lastIndexOf('--bind'), args.lastIndexOf('--bind') + 3)).toEqual(['--bind', work, work]);
    expect(args).toEqual(expect.arrayContaining(['--unshare-all', '--tmpfs', '/home/owner/.grok/logs', '--ro-bind', binary]));
    expect(args).not.toContain('/home/owner');
    expect(grok?.files).toEqual(['constitution.md', 'plan.md', 'prompt.md', 'spec.md', 'tasks.md']);
    expect(args).toEqual(expect.arrayContaining(['--tools', 'read_file,todo_write', '--disallowed-tools', 'search_tool,use_tool', '--sandbox', 'read-only']));
    expect(grok?.prompt).toContain('- tasks.md (1 lines)\n- constitution.md (3 lines)');
    expect(grok?.prompt).not.toContain('# Tasks');
    expect(existsSync(work)).toBe(false);
    expect(existsSync(grok?.env['HOME'] ?? '')).toBe(false);
    expect(existsSync(args[args.indexOf('/home/owner/.grok/sessions') - 1] ?? '')).toBe(false);
    expect(existsSync(join(t.dir, 'critique.md.lock'))).toBe(false);

    const record = parseRecord(t.record());
    expect(field(record, 'Reviewer')).toBe('Grok Build (xAI), grok CLI 1.0.62 (abc), via tools-review');
    expect(field(record, 'Model')).toBe('grok-4.6-build');
    expect(field(record, 'Inputs')).toBe('spec.md, plan.md, tasks.md (full text), constitution 1.7.0');
    expect(record.hashes['plan.md']).toBe(gitBlobHash('# Plan\n'));
    expect(record.rounds[0]?.findings).toEqual([
      { id: 'R1-C1', severity: 'high', title: 'Gap | here', location: 'plan.md:3-4', resolution: '?', reason: '?' },
    ]);
    expect(t.out).toEqual([
      'round 1: 1 findings, verdict needs-attention',
      'untrusted reviewer text follows',
      'R1-C1 [high] Gap | here',
      '  body: The plan misses X.',
      '  recommendation: Add a task for X.',
    ]);
  });

  it('sends the design documents and records their hashes', async () => {
    const t = setup();
    addDesignDocuments(t);
    t.state.session = (work) => readRows(work, [...FILES, ...DESIGN_FILES]);
    expect(await run(['critique-run', t.dirArg], t.io)).toBe(0);

    const grok = t.calls.find((call) => call.command === 'bwrap' && call.args[0] !== '--version');
    expect(grok?.files).toEqual(['constitution.md', 'contracts', 'data-model.md', 'plan.md', 'prompt.md', 'spec.md', 'tasks.md']);
    expect(grok?.prompt).toContain('- tasks.md (1 lines)\n- data-model.md (1 lines)\n- contracts/a.md (1 lines)\n- contracts/b.md (1 lines)\n- constitution.md (3 lines)');
    const record = parseRecord(t.record());
    expect(Object.keys(record.hashes)).toEqual(['spec.md', 'plan.md', 'tasks.md', ...DESIGN_FILES]);
    expect(record.hashes['contracts/a.md']).toBe(gitBlobHash('# A\n'));
    expect(field(record, 'Inputs')).toBe('spec.md, plan.md, tasks.md, data-model.md, contracts/a.md, contracts/b.md (full text), constitution 1.7.0');
  });

  it('refuses an uncommitted design document', async () => {
    const t = setup();
    addDesignDocuments(t);
    t.state.dirty.add('contracts/a.md');
    expect(await run(['critique-run', t.dirArg], t.io)).toBe(1);
    expect(t.err).toEqual(['commit the artifacts first: contracts/a.md']);
  });

  it('refuses a tracked design document deleted without a commit', async () => {
    const t = setup();
    addDesignDocuments(t);
    t.state.tracked = new Set(DESIGN_FILES);
    rmSync(join(t.dir, 'contracts/a.md'));
    expect(await run(['critique-run', t.dirArg], t.io)).toBe(1);
    expect(t.err).toEqual(['commit the artifacts first: contracts/a.md']);
  });

  it('refuses a staged deletion of a committed design document', async () => {
    const t = setup();
    addDesignDocuments(t);
    t.state.committed = new Set(DESIGN_FILES);
    t.state.tracked = new Set(['data-model.md', 'contracts/b.md']);
    rmSync(join(t.dir, 'contracts/a.md'));
    expect(await run(['critique-run', t.dirArg], t.io)).toBe(1);
    expect(t.err).toEqual(['commit the artifacts first: contracts/a.md']);
  });

  it('records no round when a design document was not read in full', async () => {
    const t = setup();
    addDesignDocuments(t);
    t.state.session = (work) => readRows(work, [...FILES, 'data-model.md', 'contracts/b.md']);
    expect(await run(['critique-run', t.dirArg], t.io)).toBe(1);
    expect(t.err).toEqual(['the critique run failed: grok did not read contracts/a.md in full (lines 1 unread); no round recorded']);
    expect(existsSync(join(t.dir, 'critique.md'))).toBe(false);
  });

  it('refuses uncommitted artifacts', async () => {
    const t = setup();
    t.state.dirty.add('plan.md');
    expect(await run(['critique-run', t.dirArg], t.io)).toBe(1);
    expect(t.err).toEqual(['commit the artifacts first: plan.md']);
  });

  it('refuses while another run holds the lock', async () => {
    const t = setup();
    writeFileSync(join(t.dir, 'critique.md.lock'), '');
    expect(await run(['critique-run', t.dirArg], t.io)).toBe(1);
    expect(t.err).toEqual([`a critique run is already in progress for ${t.dirArg}`]);
    expect(existsSync(join(t.dir, 'critique.md.lock'))).toBe(true);
  });

  it('stops when grok is not installed', async () => {
    const t = setup();
    t.state.grokInstalled = false;
    expect(await run(['critique-run', t.dirArg], t.io)).toBe(1);
    expect(t.err).toEqual(['grok not found: install and sign in (quickstart prerequisites)']);
    expect(existsSync(join(t.dir, 'critique.md.lock'))).toBe(false);
  });

  it('stops when bubblewrap is not installed', async () => {
    const t = setup();
    t.state.bwrapInstalled = false;
    expect(await run(['critique-run', t.dirArg], t.io)).toBe(1);
    expect(t.err).toEqual(['bwrap not found: install bubblewrap (quickstart prerequisites)']);
  });

  it.each([
    ['output is not JSON', 'not json', /^not JSON \(.+\)$/],
    ['output holds two JSON objects', `${grokOutput([])}${grokOutput([])}`, /^2 JSON objects in the output, expected 1$/],
    ['output has the wrong shape', grokOutput([{ title: 'x' }]), /^structuredOutput\.findings\[0\] has a missing or invalid severity$/],
  ])('keeps the raw output and names the reason when %s', async (_case, stdout, reason) => {
    const t = setup();
    t.state.grok = { code: 0, stdout, stderr: '' };
    expect(await run(['critique-run', t.dirArg], t.io)).toBe(1);
    const match = /^the critique run failed: (.+); raw output in (\S+); no round recorded$/.exec(t.err[0] ?? '');
    expect(t.err).toHaveLength(1);
    expect(match?.[1]).toMatch(reason);
    expect(match?.[2]).toBe('dist/reports/tools/review/critique/2026-10-22T12-00-00-000Z.out');
    expect(readFileSync(join(t.root, match?.[2] ?? ''), 'utf8')).toBe(`${stdout}\n--- stderr ---\n`);
    expect(existsSync(join(t.dir, 'critique.md'))).toBe(false);
  });

  it.each([
    ['grok shortened the prompt', (work: string) => [{ type: 'user', content: [{ type: 'text', text: 'start\n\n…[middle omitted — see the offload note for how to read it]…\n\nend' }] }, ...readRows(work, FILES)], ['the critique run failed: grok shortened the prompt; no round recorded']],
    ['a file was not read in full', (work: string) => readRows(work, ['spec.md', 'plan.md', 'tasks.md']), ['the critique run failed: grok did not read constitution.md in full (lines 1-3 unread); no round recorded']],
    ['grok kept no session', () => undefined, ['the critique run failed: grok session session-1 not found; no round recorded']],
  ])('records no round when %s', async (_case, session, messages) => {
    const t = setup();
    t.state.session = session;
    expect(await run(['critique-run', t.dirArg], t.io)).toBe(1);
    expect(t.err).toEqual(messages);
    expect(existsSync(join(t.dir, 'critique.md'))).toBe(false);
  });

  it('counts pages of a long file read in parts', async () => {
    const t = setup();
    const lines = Array.from({ length: 2500 }, (_value, index) => `line ${index + 1}`);
    writeFileSync(join(t.dir, 'tasks.md'), `${lines.join('\n')}\n`);
    const page = (from: number, to: number) => lines.slice(from - 1, to).map((line, index, all) => (index === 0 || index === all.length - 1 ? `${from + index}→${line}` : line)).join('\n');
    t.state.session = (work) => [
      ...readRows(work, ['spec.md', 'plan.md', 'constitution.md']),
      { type: 'assistant', content: '', tool_calls: [1, 1001, 2001].map((offset) => ({ id: `page-${offset}`, name: 'read_file', arguments: JSON.stringify({ target_file: 'tasks.md', offset, limit: 1000 }) })) },
      { type: 'tool_result', tool_call_id: 'page-1', content: page(1, 1000) },
      { type: 'tool_result', tool_call_id: 'page-2001', content: page(2001, 2400) },
      { type: 'tool_result', tool_call_id: 'page-1001', content: page(1001, 2000) },
    ];
    expect(await run(['critique-run', t.dirArg], t.io)).toBe(1);
    expect(t.err).toEqual(['the critique run failed: grok did not read tasks.md in full (lines 2401-2500 unread); no round recorded']);
  });

  it('counts a read retried after a call with malformed arguments', async () => {
    const t = setup();
    t.state.session = (work) => [
      { type: 'assistant', content: '', tool_calls: [{ id: 'bad', name: 'read_file', arguments: '{"target_file": "spec.md"' }] },
      { type: 'tool_result', tool_call_id: 'bad', content: 'Error: invalid arguments' },
      ...readRows(work, FILES),
    ];
    expect(await run(['critique-run', t.dirArg], t.io)).toBe(0);
    expect(t.err).toEqual([]);
  });

  it('keeps the error output when bwrap or grok exits non-zero', async () => {
    const t = setup();
    t.state.grok = { code: 1, stdout: '', stderr: 'bwrap: No permissions to creating new namespace' };
    expect(await run(['critique-run', t.dirArg], t.io)).toBe(1);
    const path = 'dist/reports/tools/review/critique/2026-10-22T12-00-00-000Z.out';
    expect(t.err).toEqual([`the critique run failed: bwrap or grok exited 1; output in ${path}; no round recorded`]);
    expect(readFileSync(join(t.root, path), 'utf8')).toBe('\n--- stderr ---\nbwrap: No permissions to creating new namespace');
    expect(existsSync(join(t.dir, 'critique.md'))).toBe(false);
  });

  it.each([
    ['the model is a Claude model', { code: 0, stdout: grokOutput([], ['claude-opus-5-5']), stderr: '' }, 'the critique run failed: model claude-opus-5-5 is missing or not another family; no round recorded'],
    ['two models answered', { code: 0, stdout: grokOutput([], ['grok-4.6-build', 'grok-4.7']), stderr: '' }, 'the critique run failed: model grok-4.6-build, grok-4.7 is missing or not another family; no round recorded'],
  ])('records no round when %s', async (_case, result, message) => {
    const t = setup();
    t.state.grok = result;
    expect(await run(['critique-run', t.dirArg], t.io)).toBe(1);
    expect(t.err).toEqual([message]);
    expect(existsSync(join(t.dir, 'critique.md'))).toBe(false);
  });

  it('records no round when HEAD or an artifact changes during the run', async () => {
    const t = setup();
    t.state.duringGrok = () => {
      t.state.head = 'b'.repeat(40);
      writeFileSync(join(t.dir, 'plan.md'), '# Plan, edited\n');
    };
    expect(await run(['critique-run', t.dirArg], t.io)).toBe(1);
    expect(t.err).toEqual(['HEAD changed during the run; no round recorded', 'plan.md changed during the run; no round recorded']);
    expect(existsSync(join(t.dir, 'critique.md'))).toBe(false);
  });

  it('needs a spec folder', async () => {
    const t = setup();
    expect(await run(['critique-run'], t.io)).toBe(2);
  });
});

describe('critique-verify', () => {
  it('fails without a record from spec 008 on, and passes for earlier specs', async () => {
    const t = setup('008-sample');
    expect(await run(['critique-verify', t.dirArg], t.io)).toBe(1);
    expect(t.err).toEqual([`No critique for ${t.dirArg}; run /review-critique ${t.dirArg} first`]);

    const old = setup('007-sample');
    expect(await run(['critique-verify', old.dirArg], old.io)).toBe(0);
  });

  it('fails when an artifact changed since the critique', async () => {
    const t = setup();
    t.writeRecord(recordText(t.dir, { rounds: [round(1, ['kept'])] }));
    writeFileSync(join(t.dir, 'tasks.md'), '# Tasks, edited\n');
    expect(await run(['critique-verify', t.dirArg], t.io)).toBe(1);
    expect(t.err).toEqual(['tasks.md changed since the critique; run a new round']);
  });

  it('fails when a design document changed since the critique', async () => {
    const t = setup();
    addDesignDocuments(t);
    t.writeRecord(recordText(t.dir, { design: DESIGN_FILES, rounds: [round(1, ['kept'])] }));
    t.writeSpecFile('contracts/a.md', '# A, edited\n');
    expect(await run(['critique-verify', t.dirArg], t.io)).toBe(1);
    expect(t.err).toEqual(['contracts/a.md changed since the critique; run a new round']);
  });

  it.each([
    ['is added after the round', 'spec.md, plan.md, tasks.md, data-model.md, contracts/a.md, contracts/b.md (full text), constitution 1.7.0'],
    ['predates design document review', 'spec.md, plan.md, tasks.md (full text), constitution 1.7.0'],
  ])('fails when a design document is not covered: the record %s', async (_case, inputs) => {
    const t = setup();
    addDesignDocuments(t);
    t.writeRecord(recordText(t.dir, { design: ['data-model.md', 'contracts/b.md'], rounds: [round(1, ['kept'])] }).replace(/^- \*\*Inputs\*\*: .*$/m, `- **Inputs**: ${inputs}`));
    expect(await run(['critique-verify', t.dirArg], t.io)).toBe(1);
    expect(t.err).toEqual(['contracts/a.md is not covered by the critique; run a new round']);
  });

  it('fails when a design document was removed since the critique', async () => {
    const t = setup();
    addDesignDocuments(t);
    t.writeRecord(recordText(t.dir, { design: DESIGN_FILES, rounds: [round(1, ['kept'])] }));
    rmSync(join(t.dir, 'contracts/b.md'));
    expect(await run(['critique-verify', t.dirArg], t.io)).toBe(1);
    expect(t.err).toEqual(['contracts/b.md was removed since the critique; run a new round']);
  });

  it('ignores checklists and the hand-off', async () => {
    const t = setup();
    addDesignDocuments(t);
    t.writeRecord(recordText(t.dir, { design: DESIGN_FILES, rounds: [round(1, ['kept'])] }));
    t.writeSpecFile('checklists/requirements.md', '# Checklist, edited\n');
    t.writeSpecFile('handoff.md', '# Hand-off, edited\n');
    expect(await run(['critique-verify', t.dirArg], t.io)).toBe(0);
  });

  it('ignores ticked tasks', async () => {
    const t = setup();
    writeFileSync(join(t.dir, 'tasks.md'), '# Tasks\n\n- [ ] T001 Do it\n');
    t.writeRecord(recordText(t.dir, { rounds: [round(1, ['kept'])] }));
    writeFileSync(join(t.dir, 'tasks.md'), '# Tasks\n\n- [X] T001 Do it\n');
    expect(await run(['critique-verify', t.dirArg], t.io)).toBe(0);
  });

  it('passes a skip record that covers the current files', async () => {
    const t = setup();
    expect(await run(['critique-skip', t.dirArg, '--reason', 'reviewer down'], t.io)).toBe(0);
    expect(await run(['critique-verify', t.dirArg, '--update-status'], t.io)).toBe(0);
    expect(t.out).toContain('critique skipped by owner: reviewer down');
    expect(field(parseRecord(t.record()), 'Status')).toBe('skipped');
  });

  it('needs a tool-made latest round from spec 008 on', async () => {
    const t = setup('008-sample');
    t.writeRecord(recordText(t.dir, { reviewer: 'Grok Build (xAI), plugin grok-build 0.2.1', rounds: [round(1, ['kept'])] }));
    expect(await run(['critique-verify', t.dirArg], t.io)).toBe(1);
    expect(t.err).toEqual([`round 1 was not run by tools-review; run /review-critique ${t.dirArg}`]);
  });

  it('fails when the constitution changed since the critique', async () => {
    const t = setup();
    t.writeRecord(recordText(t.dir, { rounds: [round(1, ['kept'])] }).replace('constitution 1.7.0', 'constitution 1.6.0'));
    expect(await run(['critique-verify', t.dirArg], t.io)).toBe(1);
    expect(t.err).toEqual(['constitution changed since the critique; run a new round']);
  });

  it('blocks on a ? in an earlier round even when the latest round is empty', async () => {
    const t = setup();
    t.writeRecord(recordText(t.dir, { rounds: ['## Round 2\n\nNothing new.\n\nNo findings.', round(1, ['kept', '?'])] }));
    expect(await run(['critique-verify', t.dirArg, '--update-status'], t.io)).toBe(1);
    expect(t.err).toEqual(['unresolved findings: R1-C2']);
    expect(field(parseRecord(t.record()), 'Status')).toBe('open');
  });

  it('fails a record with no rounds', async () => {
    const t = setup();
    t.writeRecord(recordText(t.dir, { rounds: [] }));
    expect(await run(['critique-verify', t.dirArg], t.io)).toBe(1);
    expect(t.err).toEqual([`critique.md has no rounds; run /review-critique ${t.dirArg}`]);
  });

  it('treats a resolution without a reason as unresolved', async () => {
    const t = setup();
    t.writeRecord(recordText(t.dir, { rounds: [round(1, ['kept', 'kept'])] }).replace('| kept | why |', '| kept |  |'));
    expect(await run(['critique-verify', t.dirArg], t.io)).toBe(1);
    expect(t.err).toEqual(['unresolved findings: R1-C1']);
  });

  it('needs another round when the latest round changed the artifacts', async () => {
    const t = setup();
    t.writeRecord(recordText(t.dir, { rounds: [round(2, ['changed']), round(1, ['kept'])] }));
    expect(await run(['critique-verify', t.dirArg], t.io)).toBe(1);
    expect(t.err).toEqual(['Critique round 2 changed the artifacts; run the next round']);
  });

  it('marks a resolved, current record complete', async () => {
    const t = setup();
    t.writeRecord(recordText(t.dir, { rounds: [round(2, ['kept']), round(1, ['changed'])] }));
    expect(await run(['critique-verify', t.dirArg, '--update-status'], t.io)).toBe(0);
    expect(field(parseRecord(t.record()), 'Status')).toBe('complete');
  });
});

describe('critique-skip', () => {
  it('records the reason and the current hashes', async () => {
    const t = setup();
    expect(await run(['critique-skip', t.dirArg, '--reason', 'reviewer down'], t.io)).toBe(0);
    const record = parseRecord(t.record());
    expect(field(record, 'Reason')).toBe('reviewer down');
    expect(record.hashes['spec.md']).toBe(gitBlobHash('# Feature Specification: Sample\n'));
  });

  it('refuses uncommitted artifacts', async () => {
    const t = setup();
    t.state.dirty.add('spec.md');
    expect(await run(['critique-skip', t.dirArg, '--reason', 'x'], t.io)).toBe(1);
    expect(t.err).toEqual(['commit the artifacts first: spec.md']);
  });

  it('needs a reason', async () => {
    const t = setup();
    expect(await run(['critique-skip', t.dirArg], t.io)).toBe(2);
  });
});
