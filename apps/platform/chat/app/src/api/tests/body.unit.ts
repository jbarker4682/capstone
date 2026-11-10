import { IncomingMessage } from 'node:http';
import { Socket } from 'node:net';
import { z } from 'zod';
import { BODY_LIMIT_BYTES, readJson } from '../body.ts';

const prompt = z.strictObject({ prompt: z.string().min(1) });

// A real IncomingMessage on an unconnected socket, with the body pushed in as the HTTP parser would
function request(body: string, headers: Record<string, string> = {}): IncomingMessage {
  const message = new IncomingMessage(new Socket());
  message.headers = headers;
  message.push(Buffer.from(body));
  message.push(null);
  return message;
}

describe('readJson', () => {
  it('returns the validated value', async () => {
    expect(await readJson(request('{"prompt":"hi"}'), prompt)).toEqual({ ok: true, value: { prompt: 'hi' } });
  });

  it('refuses malformed JSON with 400 invalid_input', async () => {
    expect(await readJson(request('{'), prompt)).toEqual({ ok: false, status: 400, body: { error: 'invalid_input' } });
  });

  it('refuses invalid values with 400 and an error per field', async () => {
    const result = await readJson(request('{"prompt":""}'), prompt);
    expect(result).toEqual({
      ok: false,
      status: 400,
      body: { error: 'invalid_input', fieldErrors: { prompt: expect.any(String) } },
    });
  });

  it('refuses a body over 64 KiB with 413', async () => {
    const big = JSON.stringify({ prompt: 'x'.repeat(BODY_LIMIT_BYTES) });
    expect(await readJson(request(big), prompt)).toEqual({ ok: false, status: 413, body: { error: 'invalid_input' } });
  });

  it('refuses a declared length over 64 KiB with 413 without keeping the body', async () => {
    const result = await readJson(request('{"prompt":"hi"}', { 'content-length': String(BODY_LIMIT_BYTES + 1) }), prompt);
    expect(result).toEqual({ ok: false, status: 413, body: { error: 'invalid_input' } });
  });
});
