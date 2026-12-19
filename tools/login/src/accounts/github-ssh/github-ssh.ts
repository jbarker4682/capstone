import type { Account, LoginStatus } from '../../account.ts';
import { firstLine } from '../../first-line.ts';

const GREETING = 'successfully authenticated';

// git push and pull reach GitHub over SSH here (`gh auth status`: "Git operations protocol: ssh"), not with the gh
// token. GitHub answers a working key with "Hi <login>! You've successfully authenticated, but GitHub does not
// provide shell access." and exit 1 (probe 2026-11-22), so the greeting decides, not the exit code.
export const githubSsh: Account = {
  title: 'GitHub over SSH (git push, pull, fetch)',
  fix: { say: 'load your SSH key (ssh-add), then check it with: ssh -T git@github.com', command: ['ssh-add'] },
  recheckAfterMinutes: 30,
  async check(probe): Promise<LoginStatus> {
    const result = await probe.run('ssh', ['-T', '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=5', 'git@github.com'], { timeoutMs: 15_000 });
    const said = `${result.stderr}\n${result.stdout}`;
    if (!said.includes(GREETING)) {return { ok: false, identity: '', expirySource: 'none', problem: firstLine(result.stderr) };}
    const hi = said.indexOf('Hi ');
    const bang = said.indexOf('!', hi);
    const login = hi >= 0 && bang > hi ? said.slice(hi + 3, bang) : 'authenticated';
    return { ok: true, identity: login, expirySource: 'none' };
  },
};
