import { run } from '../../../review-cli.ts';
import { setup, BODY, answer, SUMMARY, INLINE, REVIEWED } from '../../tests/mocks/pr-review.mock.ts';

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
