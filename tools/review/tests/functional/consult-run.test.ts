import { readFileSync, rmSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import type { Io } from '../../src/review-cli.ts';
import type { RoundRecord } from '../../src/consult/record.ts';
import { consultRun } from '../../src/consult/run.ts';
import type { ConsultAnswer } from '../../src/consult/schema.ts';
import { createRepositories, testIo } from './git-fixtures.ts';

// What real Git adds to the unit tests: the consult folder is checked in the governance repository and the scope
// files in capstone, where the governance checkout and node_modules/ are ignored.

// The consult folder and its brief, by their paths in the governance repository; the scope file, by its path in
// capstone.
const FOLDER = 'consults/sample';
const BRIEF = `${FOLDER}/brief.md`;
const PLAN = 'docs/plan.md';

const ANSWER: ConsultAnswer = {
  summary: 'Summary.',
  findings: [],
  positions: [{ question_id: 'Q1', position: 'Keep.', reasons: 'Retention.', confidence: 0.7, citations: [], changed_by: [] }],
  responses: [],
  missing_context: [],
  needs_experiment: [],
};

// A stand-in for claude, so no process starts: its version, then what a blind session on the subscription prints
// (stream-json: the init event, and the result with the structured answer from the model that was asked for).
const claude: Io['run'] = (_command, args, options) => {
  if (args[0] === '--version') {return Promise.resolve({ code: 0, stdout: '2.1.317 (Claude Code)\n', stderr: '' });}
  const model = args[args.indexOf('--model') + 1] ?? '';
  const events = [
    { type: 'system', subtype: 'init', tools: ['StructuredOutput'], mcp_servers: [], apiKeySource: 'none' },
    { type: 'result', subtype: 'success', is_error: false, structured_output: ANSWER, modelUsage: { [model]: {} }, usage: { input_tokens: 9, output_tokens: 3 } },
  ];
  const stdout = events.map((event) => JSON.stringify(event)).join('\n');
  options.onOutput?.('stdout', stdout);
  return Promise.resolve({ code: 0, stdout, stderr: '' });
};

// A consult committed in the governance repository, asking about `scope`; docs/plan.md is committed in capstone.
function setup(scope: string[] = [PLAN]) {
  const repositories = createRepositories();
  repositories.write(repositories.capstone, PLAN, '# Plan\nStep 1: store every reading.\n');
  repositories.commit(repositories.capstone);
  repositories.write(repositories.governance, BRIEF, '# Brief\nShould readings be kept?\n');
  repositories.write(repositories.governance, `${FOLDER}/consult.json`, JSON.stringify({ title: 'Sample consult', questions: [{ id: 'Q1', text: 'Delete or keep?' }], scope }));
  repositories.commit(repositories.governance);
  return { ...repositories, ...testIo(repositories, claude) };
}

// Every run is a calibration of the Claude seat alone: one stand-in answers, and no API seat's key is read.
const CLAUDE_ONLY = { maxRounds: 2, seats: ['claude'] };

describe('consult-run across the capstone and governance repositories', () => {
  it('passes a brief committed in the governance repository and a scope file committed in capstone, and names the capstone commit', async () => {
    const t = setup();
    expect(await consultRun(FOLDER, t.io, CLAUDE_ONLY)).toBe(0);
    expect(t.err).toEqual([]);
    const stamp = t.io.now().toISOString().replace(/[:.]/g, '-');
    const round: RoundRecord = JSON.parse(readFileSync(join(t.capstone, 'dist/reports/tools/review/consult/sample', stamp, 'round-1.json'), 'utf8'));
    expect(Object.keys(round.files)).toEqual([BRIEF, PLAN]);
    expect(round.commit).toBe(t.git(t.capstone, 'rev-parse', 'HEAD'));
  });

  const ignored: [string, string][] = [
    ['in a folder capstone ignores', 'node_modules/sample/notes.md'],
    ['in the governance checkout, which capstone ignores', `.governance/${BRIEF}`],
  ];

  it.each(ignored)('refuses a scope file %s: no capstone commit holds it', async (_case, path) => {
    const t = setup([path]);
    expect(await consultRun(FOLDER, t.io, CLAUDE_ONLY)).toBe(1);
    expect(t.err).toEqual([`commit the bundle first: ${path}`]);
  });

  it('refuses a brief that links to a file outside the governance repository', async () => {
    const t = setup();
    const brief = join(t.governance, BRIEF);
    rmSync(brief);
    symlinkSync(join(t.capstone, PLAN), brief);
    expect(await consultRun(FOLDER, t.io, CLAUDE_ONLY)).toBe(1);
    expect(t.err).toEqual([`${BRIEF} links outside the governance root`]);
  });
});
