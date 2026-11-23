import type { HttpReply, Probe } from '../../../account.ts';
import { geminiApiKey } from '../gemini-api-key.ts';

const KEY = 'generated-key-456';
const PATH = '/keys/gemini';

function probe(reply: HttpReply, keyText = KEY): Probe & { sent: Record<string, string>[] } {
  const sent: Record<string, string>[] = [];
  return {
    sent,
    run: () => Promise.reject(new Error('not used')),
    get: (_url, options) => {
      sent.push({ ...options.headers });
      return Promise.resolve(reply);
    },
    readFile: () => Promise.resolve(keyText),
    env: { GEMINI_API_KEY_FILE: PATH },
  };
}

// The body an invalid key got on 2026-11-22 (and the API errors page shows)
const INVALID = { error: { code: 400, message: 'API key not valid. Please pass a valid API key.', status: 'INVALID_ARGUMENT' } };

describe('geminiApiKey', () => {
  it('passes when models.list answers, sending the key in its header', async () => {
    const fake = probe({ status: 200, body: '{"models":[]}' });
    expect(await geminiApiKey.check(fake)).toEqual({ ok: true, identity: `key file ${PATH}`, expirySource: 'none' });
    expect(fake.sent).toEqual([{ 'x-goog-api-key': KEY }]);
  });

  it('fails an invalid key with the API message', async () => {
    expect(await geminiApiKey.check(probe({ status: 400, body: JSON.stringify(INVALID) }))).toMatchObject({
      ok: false,
      problem: 'HTTP 400: API key not valid. Please pass a valid API key.',
    });
  });

  it('fails an empty key file without calling the API', async () => {
    const fake = probe({ status: 200, body: '{}' }, '  \n');
    expect(await geminiApiKey.check(fake)).toMatchObject({ ok: false, problem: `API key file ${PATH} is empty; set GEMINI_API_KEY_FILE (default ~/.config/capstone/gemini-api-key)` });
    expect(fake.sent).toEqual([]);
  });
});
