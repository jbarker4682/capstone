import { run, type Io } from './cli.ts';

function fakeIo(): Io & { errors: string[] } {
  const errors: string[] = [];
  return {
    cwd: '/repo',
    env: {},
    now: () => new Date(0),
    run: () => Promise.reject(new Error('no process should run')),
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
});
