import type { Account, LoginStatus } from '../../account.ts';
import { firstLine } from '../../first-line.ts';

// Not a login: the daemon the PostgreSQL functional suites and the e2e suites need. Checked every time (#288), so
// it is never cached; `docker info` took about 2.7 s on 2026-11-22.
export const docker: Account = {
  title: 'Docker (the daemon)',
  fix: { say: 'start Docker Desktop, then check it with: docker info' },
  recheckAfterMinutes: 0,
  async check(probe): Promise<LoginStatus> {
    const result = await probe.run('docker', ['info', '--format', '{{.ServerVersion}}'], { timeoutMs: 20_000 });
    if (result.code !== 0) {return { ok: false, identity: '', expirySource: 'none', problem: firstLine(result.stderr) };}
    return { ok: true, identity: `Docker ${result.stdout.trim()}`, expirySource: 'none' };
  },
};
