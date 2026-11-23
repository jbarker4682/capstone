import type { HttpReply, Probe } from '../../../account.ts';
import { xaiApiKey } from '../xai-api-key.ts';

const KEY = 'generated-key-123';

function probe(reply: HttpReply, files: Record<string, string> = { '/home/someone/.config/capstone/xai-api-key': `${KEY}\n` }): Probe & { sent: Record<string, string>[] } {
  const sent: Record<string, string>[] = [];
  return {
    sent,
    run: () => Promise.reject(new Error('not used')),
    get: (_url, options) => {
      sent.push({ ...options.headers });
      return Promise.resolve(reply);
    },
    readFile: (path) => {
      const text = files[path];
      return text === undefined ? Promise.reject(Object.assign(new Error('missing'), { code: 'ENOENT' })) : Promise.resolve(text);
    },
    env: { HOME: '/home/someone' },
  };
}

// The fields of GET /v1/api-key (docs.x.ai, inference/other.md), generated values
const KEY_INFO = { name: 'key-name', redacted_api_key: 'xai-...abcd', api_key_blocked: false, api_key_disabled: false, team_blocked: false };

describe('xaiApiKey', () => {
  it('passes a usable key, sending it as a bearer token and keeping only its name and redacted form', async () => {
    const fake = probe({ status: 200, body: JSON.stringify(KEY_INFO) });
    const status = await xaiApiKey.check(fake);
    expect(status).toEqual({ ok: true, identity: 'key-name (xai-...abcd)', expirySource: 'none' });
    expect(fake.sent).toEqual([{ Authorization: `Bearer ${KEY}` }]);
    expect(JSON.stringify(status)).not.toContain(KEY);
  });

  it('fails a key the reply marks blocked or disabled', async () => {
    const reply = { status: 200, body: JSON.stringify({ ...KEY_INFO, api_key_disabled: true, team_blocked: true }) };
    expect(await xaiApiKey.check(probe(reply))).toMatchObject({ ok: false, problem: 'the key is not usable: api_key_disabled, team_blocked' });
  });

  it('fails on any status but 200, masking the key if the reply echoes it', async () => {
    const status = await xaiApiKey.check(probe({ status: 400, body: `{"error":"Incorrect API key provided: ${KEY}"}` }));
    expect(status).toMatchObject({ ok: false });
    expect(status.problem).toContain('HTTP 400');
    expect(status.problem).not.toContain(KEY);
  });

  it('fails without a key file, naming the variable that sets it', async () => {
    expect(await xaiApiKey.check(probe({ status: 200, body: '{}' }, {}))).toMatchObject({
      ok: false,
      problem: 'API key not readable: /home/someone/.config/capstone/xai-api-key (ENOENT); set XAI_API_KEY_FILE (default ~/.config/capstone/xai-api-key)',
    });
  });
});
