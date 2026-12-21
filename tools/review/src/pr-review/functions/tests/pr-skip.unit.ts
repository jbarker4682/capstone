import { run } from '../../../review-cli.ts';
import { setup, BODY, REVIEWED } from '../../tests/mocks/pr-review.mock.ts';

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
