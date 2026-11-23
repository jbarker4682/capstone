import type { HttpReply, Probe } from '../../../account.ts';
import { ollama } from '../ollama.ts';

function probe(reply: HttpReply | Error, env: Record<string, string> = {}): Probe & { urls: string[] } {
  const urls: string[] = [];
  return {
    urls,
    run: () => Promise.reject(new Error('not used')),
    get: (url) => {
      urls.push(url);
      return reply instanceof Error ? Promise.reject(reply) : Promise.resolve(reply);
    },
    readFile: () => Promise.reject(new Error('not used')),
    env,
  };
}

describe('ollama', () => {
  it('passes when /api/tags answers, on the default host or OLLAMA_HOST, with or without a scheme', async () => {
    const plain = probe({ status: 200, body: '{"models":[]}' });
    expect(await ollama.check(plain)).toEqual({ ok: true, identity: 'http://127.0.0.1:11434', expirySource: 'none' });
    const named = probe({ status: 200, body: '{}' }, { OLLAMA_HOST: 'host-x:1234' });
    await ollama.check(named);
    expect([...plain.urls, ...named.urls]).toEqual(['http://127.0.0.1:11434/api/tags', 'http://host-x:1234/api/tags']);
    expect(ollama.recheckAfterMinutes).toBe(0);
  });

  it('fails when the server is down or answers with an error', async () => {
    expect(await ollama.check(probe(new Error('fetch failed')))).toMatchObject({ ok: false, problem: 'http://127.0.0.1:11434: fetch failed' });
    expect(await ollama.check(probe({ status: 500, body: '' }))).toMatchObject({ ok: false, problem: 'HTTP 500 from http://127.0.0.1:11434/api/tags' });
  });
});
