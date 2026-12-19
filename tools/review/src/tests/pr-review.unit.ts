import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { run } from '../review-cli.ts';
import type { Io } from '../types.ts';

// PR #36's real Greptile comments (`gh api … --paginate --slurp`): one summary of 86f2eaa and three inline comments.
const fixtures = join(import.meta.dirname, '../../tests/unit/fixtures');
const ISSUE_COMMENTS = readFileSync(join(fixtures, 'pr-36-issue-comments.json'), 'utf8');
const REVIEW_COMMENTS = readFileSync(join(fixtures, 'pr-36-review-comments.json'), 'utf8');
// PR #36's summary is 5/5, which needs no answer (ADR 0102); this copy scores 4, so its summary does.
const SCORE_4_SUMMARY = ISSUE_COMMENTS.replace('greptile_confidence_score:5', 'greptile_confidence_score:4');
const REVIEWED = '86f2eaa44a845d43237085d28872a7826204c710';
const SUMMARY = 'https://github.com/jbarker4682/capstone/pull/36#issuecomment-6330751574';
const INLINE = [
  'https://github.com/jbarker4682/capstone/pull/36#discussion_r4343788077',
  'https://github.com/jbarker4682/capstone/pull/36#discussion_r4343788086',
  'https://github.com/jbarker4682/capstone/pull/36#discussion_r4343788089',
];

function answer(url: string): string {
  return `${url} | kept | not in scope`;
}

function setup(body: string, head = REVIEWED) {
  const state: { body: string; edited: string | undefined; issueComments: string; reviewComments: string } = {
    body,
    edited: undefined,
    issueComments: ISSUE_COMMENTS,
    reviewComments: REVIEW_COMMENTS,
  };
  const out: string[] = [];
  const err: string[] = [];
  const cwd = mkdtempSync(join(tmpdir(), 'review-pr-test-'));
  const io: Io = {
    cwd,
    env: {},
    now: () => new Date('2026-10-22T12:00:00Z'),
    sleep: () => Promise.resolve(),
    random: () => 0,
    post: () => Promise.reject(new Error('no request should be sent')),
    bws: () => Promise.reject(new Error('a PR check reads no key')),
    out: (line) => out.push(line),
    err: (line) => err.push(line),
    run: async (command, args) => {
      if (command !== 'gh') {throw new Error(`unexpected ${command}`);}
      if (args[0] === 'pr' && args[1] === 'view') {return { code: 0, stdout: JSON.stringify({ headRefOid: head, body: state.body }), stderr: '' };}
      if (args[0] === 'pr' && args[1] === 'edit') {
        state.edited = readFileSync(args[args.indexOf('--body-file') + 1] ?? '', 'utf8');
        return { code: 0, stdout: '', stderr: '' };
      }
      if (args[1]?.endsWith('/issues/36/comments')) {return { code: 0, stdout: state.issueComments, stderr: '' };}
      if (args[1]?.endsWith('/pulls/36/comments')) {return { code: 0, stdout: state.reviewComments, stderr: '' };}
      throw new Error(`unexpected gh ${args.join(' ')}`);
    },
  };
  const file = (text: string) => {
    writeFileSync(join(cwd, 'answers.txt'), text);
    return 'answers.txt';
  };
  return { io, out, err, state, file };
}

const BODY = 'Spec 008.\n\nCloses #34\n';
const ALL_ANSWERED = `${BODY}\n## Review findings\n\nAnswered at ${REVIEWED}\n\n${[SUMMARY, ...INLINE].map(answer).join('\n')}\n`;

describe('pr-check', () => {
  it('needs Closes #<issue> in the body', async () => {
    const t = setup('No link.\n');
    expect(await run(['pr-check', '36'], t.io)).toBe(1);
    expect(t.err).toEqual(['PR body has no Closes #<issue>']);
  });

  it('fails when Greptile has not reviewed the head commit', async () => {
    const t = setup(ALL_ANSWERED, 'b'.repeat(40));
    expect(await run(['pr-check', '36'], t.io)).toBe(1);
    expect(t.err).toEqual([`Greptile has not reviewed ${'b'.repeat(40)}: wait, or re-trigger its review`]);
  });

  it('fails when there is no Greptile summary', async () => {
    const t = setup(ALL_ANSWERED);
    t.state.issueComments = '[[]]';
    expect(await run(['pr-check', '36'], t.io)).toBe(1);
    expect(t.err).toEqual([`Greptile has not reviewed ${REVIEWED}: wait, or re-trigger its review`]);
  });

  it('lists every unanswered summary and inline comment', async () => {
    const t = setup(BODY);
    t.state.issueComments = SCORE_4_SUMMARY;
    expect(await run(['pr-check', '36'], t.io)).toBe(1);
    expect(t.err).toEqual([SUMMARY, ...INLINE].map((url) => `unanswered: ${url}`));
    expect(t.out[0]).toBe('untrusted reviewer text follows');
    expect(t.out).toContain(`${INLINE[0]} inline unanswered`);
    expect(t.out.join('\n')).toContain("The record saves a finding's title and location");
  });

  it('does not count a line missing its decision or its reason', async () => {
    const lines = [answer(SUMMARY), `${INLINE[0]} | not in scope`, `${INLINE[1]} | kept | `, answer(INLINE[2] ?? '')];
    const t = setup(`${BODY}\n## Review findings\n\nAnswered at ${REVIEWED}\n\n${lines.join('\n')}\n`);
    expect(await run(['pr-check', '36'], t.io)).toBe(1);
    expect(t.err).toEqual([`unanswered: ${INLINE[0]}`, `unanswered: ${INLINE[1]}`]);
  });

  it('does not count answers written at another commit', async () => {
    const t = setup(ALL_ANSWERED.replace(`Answered at ${REVIEWED}`, `Answered at ${'d'.repeat(40)}`));
    t.state.issueComments = SCORE_4_SUMMARY;
    expect(await run(['pr-check', '36'], t.io)).toBe(1);
    expect(t.err).toEqual([SUMMARY, ...INLINE].map((url) => `unanswered: ${url}`));
  });

  it('verifies the head when every item is answered', async () => {
    const t = setup(ALL_ANSWERED);
    expect(await run(['pr-check', '36'], t.io)).toBe(0);
    expect(t.err).toEqual([]);
    expect(t.out.at(-1)).toBe(`verified ${REVIEWED}`);
  });

  it('needs no answer for a 5/5 summary, but still one for each inline comment', async () => {
    const t = setup(BODY);
    expect(await run(['pr-check', '36'], t.io)).toBe(1);
    expect(t.out).toContain(`${SUMMARY} summary 5/5, no answer needed`);
    expect(t.err).toEqual(INLINE.map((url) => `unanswered: ${url}`));
  });

  it('verifies a 5/5 summary when every inline comment is answered', async () => {
    const t = setup(`${BODY}\n## Review findings\n\nAnswered at ${REVIEWED}\n\n${INLINE.map(answer).join('\n')}\n`);
    expect(await run(['pr-check', '36'], t.io)).toBe(0);
    expect(t.err).toEqual([]);
    expect(t.out).toContain(`${SUMMARY} summary 5/5, no answer needed`);
    expect(t.out.at(-1)).toBe(`verified ${REVIEWED}`);
  });

  it('verifies a 5/5 summary with no inline comments and no answers', async () => {
    const t = setup(BODY);
    t.state.reviewComments = '[[]]';
    expect(await run(['pr-check', '36'], t.io)).toBe(0);
    expect(t.err).toEqual([]);
    expect(t.out).toContain(`${SUMMARY} summary 5/5, no answer needed`);
    expect(t.out.at(-1)).toBe(`verified ${REVIEWED}`);
  });

  it('passes an owner skip for the head commit', async () => {
    const t = setup(`${BODY}\n## Review skip\n\nSkipped by owner at ${REVIEWED}: Greptile is down\n`);
    t.state.issueComments = '[[]]';
    expect(await run(['pr-check', '36'], t.io)).toBe(0);
    expect(t.out).toEqual(['review skipped by owner: Greptile is down', `verified ${REVIEWED}`]);
  });

  it('ignores a skip for another commit or outside its section', async () => {
    const t = setup(`${BODY}\nSkipped by owner at ${REVIEWED}: here\n\n## Review skip\n\nSkipped by owner at ${'c'.repeat(40)}: old\n`);
    t.state.issueComments = '[[]]';
    expect(await run(['pr-check', '36'], t.io)).toBe(1);
    expect(t.err).toEqual([`Greptile has not reviewed ${REVIEWED}: wait, or re-trigger its review`]);
  });
});

describe('pr-findings', () => {
  it('refuses an incomplete answer and edits nothing', async () => {
    const t = setup(BODY);
    expect(await run(['pr-findings', '36', '--from', t.file(`${answer(SUMMARY)}\n${INLINE[0]} | fixed\n`)], t.io)).toBe(1);
    expect(t.err).toEqual([`incomplete answer: ${INLINE[0]} | fixed`]);
    expect(t.state.edited).toBeUndefined();
  });

  it('replaces only its own section', async () => {
    const body = `${BODY}\n## Review findings\n\nold line\n\n## Notes\n\nkeep  this\n`;
    const t = setup(body);
    expect(await run(['pr-findings', '36', '--from', t.file(`${answer(SUMMARY)}\n`)], t.io)).toBe(0);
    expect(t.state.edited).toBe(`${BODY}\n## Review findings\n\nAnswered at ${REVIEWED}\n\n${answer(SUMMARY)}\n\n## Notes\n\nkeep  this\n`);
  });

  it('refuses when Closes #<issue> would be missing', async () => {
    const t = setup('No link.\n');
    expect(await run(['pr-findings', '36', '--from', t.file(`${answer(SUMMARY)}\n`)], t.io)).toBe(1);
    expect(t.err).toEqual(['refusing to edit: Closes #<issue> would be missing']);
    expect(t.state.edited).toBeUndefined();
  });
});

describe('pr-skip', () => {
  it('records the skip for the head commit', async () => {
    const t = setup(BODY);
    expect(await run(['pr-skip', '36', '--reason', 'Greptile is down'], t.io)).toBe(0);
    expect(t.state.edited).toBe(`${BODY}\n## Review skip\n\nSkipped by owner at ${REVIEWED}: Greptile is down\n`);
  });

  it('needs a reason', async () => {
    const t = setup(BODY);
    expect(await run(['pr-skip', '36'], t.io)).toBe(2);
    expect(t.err[0]).toBe('pr-skip: --reason <text> is required');
  });
});
