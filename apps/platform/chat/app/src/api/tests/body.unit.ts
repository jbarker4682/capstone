import { IncomingMessage } from 'node:http';
import { Socket } from 'node:net';
import { randomSource } from 'tools-test-isolated/generate';
import { z } from 'zod';
import { SEEDS } from '../../../tests/support/generated-data.ts';
import { BODY_LIMIT_BYTES, readJson, refusedFields } from '../body.ts';

// A real IncomingMessage on an unconnected socket, with the body pushed in as the HTTP parser would
function request(body: string, headers: Record<string, string> = {}): IncomingMessage {
  const message = new IncomingMessage(new Socket());
  message.headers = headers;
  message.push(Buffer.from(body));
  message.push(null);
  return message;
}

describe.each(SEEDS)('readJson (seed %i)', (seed) => {
  const random = randomSource(seed);
  const first = random.key();
  // Another key, and never the same as the first
  const [second, inner] = [`${first}A`, random.key()];
  const schema = z.strictObject({ [first]: z.string().min(1), [second]: z.strictObject({ [inner]: z.int() }).optional() });
  const value = random.word();

  it('returns the validated value', async () => {
    expect(await readJson(request(JSON.stringify({ [first]: value })), schema)).toEqual({ ok: true, value: { [first]: value } });
  });

  it('refuses malformed JSON with 400 invalid_input and no refused field', async () => {
    expect(await readJson(request(`{"${first}":`), schema)).toEqual({ ok: false, status: 400, body: { error: 'invalid_input' }, fields: [] });
  });

  it("refuses a body its schema refuses with 400 invalid_input naming no field, and gives the route the refused fields' paths", async () => {
    const result = await readJson(request(JSON.stringify({ [first]: '', [second]: { [inner]: random.word() } })), schema);
    // fieldErrors holds a user's refused values only; a body that doesn't fit is the client's defect (#239)
    expect(result).toEqual({ ok: false, status: 400, body: { error: 'invalid_input' }, fields: [first, `${second}.${inner}`] });
  });

  it('refuses a body over 64 KiB, or declared over it, with 413 and no refused field', async () => {
    const big = JSON.stringify({ [first]: 'x'.repeat(BODY_LIMIT_BYTES) });
    expect(await readJson(request(big), schema)).toEqual({ ok: false, status: 413, body: { error: 'invalid_input' }, fields: [] });
    const declared = await readJson(request(JSON.stringify({ [first]: value }), { 'content-length': String(BODY_LIMIT_BYTES + 1) }), schema);
    expect(declared).toEqual({ ok: false, status: 413, body: { error: 'invalid_input' }, fields: [] });
  });
});

describe.each(SEEDS)('refusedFields (seed %i)', (seed) => {
  const random = randomSource(seed);

  it('names each refused path once, in the order its first issue came, its segments joined by dots', () => {
    const a = random.key();
    const b = `${a}B`;
    const index = random.int(0, 9);
    const issues = [{ path: [a] }, { path: [b, index] }, { path: [a] }, { path: [] }];
    expect(refusedFields(issues)).toEqual([a, `${b}.${index}`, '']);
  });
});
