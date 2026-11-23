import type { Account, LoginStatus } from '../../account.ts';
import { firstLine } from '../../first-line.ts';

const THIS_WORKSPACE = '(this workspace)';

// `nx login --status` exits 0 even when it cannot verify the login (probe 2026-11-22, with its proxy at a closed
// port: "✖ … OAuth, not verified … unable to validate your login status"), and its docs list no exit code or JSON
// form (nx.dev/docs/reference/nx-cloud-cli.md). So the line naming this workspace decides: ✔ or ✖.
export const nxCloud: Account = {
  title: 'Nx Cloud (nx login)',
  fix: { say: 'pnpm nx login', command: ['pnpm', 'nx', 'login'] },
  recheckAfterMinutes: 30,
  async check(probe): Promise<LoginStatus> {
    const result = await probe.run('pnpm', ['nx', 'login', '--status'], { timeoutMs: 30_000 });
    const lines = result.stdout.split('\n').map((line) => line.trim());
    const at = lines.findIndex((line) => line.includes(THIS_WORKSPACE));
    const line = lines[at] ?? '';
    const url = line.slice(line.indexOf(' ') + 1, line.indexOf(THIS_WORKSPACE)).trim();
    if (at < 0 || !line.startsWith('✔')) {
      const why = at < 0 ? firstLine(result.stderr, 'no login for this workspace') : lines.slice(at, at + 3).filter((l) => l !== '').join(' ');
      return { ok: false, identity: url, expirySource: 'none', problem: why };
    }
    return { ok: true, identity: url, expirySource: 'none' };
  },
};
