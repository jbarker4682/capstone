import { run } from '../../../review-cli.ts';
import { answer, BODY, INLINE, ISSUE_COMMENTS, REVIEWED, setup, SUMMARY } from '../../tests/mocks/pr-review.mock.ts';

// PR #36's summary is 5/5, which needs no answer (ADR 0102); this copy scores 4, so its summary does.
const SCORE_4_SUMMARY = ISSUE_COMMENTS.replace('greptile_confidence_score:5', 'greptile_confidence_score:4');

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
