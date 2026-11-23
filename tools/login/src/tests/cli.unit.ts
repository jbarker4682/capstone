import { ACCOUNTS } from '../accounts.ts';
import { main } from '../cli.ts';

// Only the paths that run no real check: the rest is the tested logic, wired with the real probe
describe('login-check main', () => {
  it('exits 2 for an unknown account and lists the registry keys', async () => {
    const said: string[] = [];
    vi.spyOn(console, 'error').mockImplementation((line: unknown) => {
      said.push(String(line));
    });
    expect(await main(['no-such-account'])).toBe(2);
    expect(said.join('\n')).toContain(Object.keys(ACCOUNTS).join(', '));
    vi.restoreAllMocks();
  });

  it('exits 0 with no output when the command needs no account', async () => {
    const printed = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    expect(await main(['--command', 'echo hello'])).toBe(0);
    expect(printed).not.toHaveBeenCalled();
    vi.restoreAllMocks();
  });
});
