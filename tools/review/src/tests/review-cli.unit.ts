import { CONSULT_SEATS } from '../consult/constants.ts';
import { run } from '../review-cli.ts';
import type { Io } from '../types.ts';

function fakeIo(): Io & { errors: string[] } {
  const errors: string[] = [];
  return {
    cwd: '/repo',
    env: {},
    now: () => new Date(0),
    sleep: () => Promise.resolve(),
    random: () => 0,
    run: () => Promise.reject(new Error('no process should run')),
    post: () => Promise.reject(new Error('no request should be sent')),
    bws: () => Promise.reject(new Error('no key should be read')),
    out: () => undefined,
    err: (line) => errors.push(line),
    errors,
  };
}

describe('review cli', () => {
  it('prints usage and exits 2 without a command', async () => {
    const io = fakeIo();
    expect(await run([], io)).toBe(2);
    expect(io.errors.join('\n')).toMatch(/^usage: review <command>/);
  });

  it('prints usage and exits 2 for an unknown command', async () => {
    const io = fakeIo();
    expect(await run(['nope'], io)).toBe(2);
    expect(io.errors.join('\n')).toMatch(/^usage: review <command>/);
  });

  it.each([
    ['--seats with --max-rounds', ['--seats', 'gemini', '--max-rounds', '3'], 'consult-run: --seats runs round 1 only; it takes no --max-rounds'],
    ['an unknown seat', ['--seats', 'gemini,gpt'], 'consult-run: --seats takes seat names from grok, gemini, claude, separated by commas, each at most once'],
    ['a seat named twice', ['--seats', 'gemini,Gemini'], 'consult-run: --seats takes seat names from grok, gemini, claude, separated by commas, each at most once'],
  ])('refuses consult-run with %s and exits 2', async (_case, flags, message) => {
    const io = fakeIo();
    expect(await run(['consult-run', 'specs/900-sample/consults/sample', ...flags], io)).toBe(2);
    expect(io.errors[0]).toBe(message);
  });

  // Each consult seat gets its own critique-run model flag, named after the seat.
  it.each(CONSULT_SEATS.map((seat) => [seat.name, `--${seat.name.toLowerCase()}-model`]))(
    'takes critique-run %s model flag %s, listed in the usage and refused when empty',
    async (_seat, flag) => {
      const io = fakeIo();
      expect(await run(['critique-run', 'specs/900-sample', flag, ''], io)).toBe(2);
      expect(io.errors[0]).toBe(`critique-run: ${flag} <id> is required`);
      expect(io.errors.join('\n')).toContain(`[${flag} <id>]`);
    },
  );
});
