import type { Account, LoginStatus } from '../../account.ts';

const DEFAULT_HOST = 'http://127.0.0.1:11434';

// Not a login: the local model server chat-e2e:e2e-real and evals-live need. The root ollama scripts read the same
// variable and default (scripts/ollama-hydrate.sh lines 21 and 63). Checked every time, never cached (#288).
export const ollama: Account = {
  title: 'Ollama (local model server)',
  fix: { say: 'start Ollama (pnpm ollama:resume), then check it with: pnpm ollama:hydrate' },
  recheckAfterMinutes: 0,
  async check(probe): Promise<LoginStatus> {
    const named = probe.env['OLLAMA_HOST'];
    const host = named === undefined || named === '' ? DEFAULT_HOST : named;
    // curl takes a host without a scheme; fetch does not
    const base = host.includes('://') ? host : `http://${host}`;
    try {
      const reply = await probe.get(`${base}/api/tags`, { headers: {}, timeoutMs: 5_000 });
      if (reply.status === 200) return { ok: true, identity: base, expirySource: 'none' };
      return { ok: false, identity: base, expirySource: 'none', problem: `HTTP ${reply.status} from ${base}/api/tags` };
    } catch (error) {
      return { ok: false, identity: base, expirySource: 'none', problem: `${base}: ${error instanceof Error ? error.message : String(error)}` };
    }
  },
};
