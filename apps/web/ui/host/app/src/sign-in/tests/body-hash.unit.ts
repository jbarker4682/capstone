import { createHash } from 'node:crypto';
import { sha256Hex } from '../body-hash.ts';

describe('sha256Hex', () => {
  it('hashes a body to lower-case hex SHA-256', async () => {
    const body = JSON.stringify({ code: crypto.randomUUID() });
    await expect(sha256Hex(body, globalThis.crypto)).resolves.toBe(createHash('sha256').update(body).digest('hex'));
  });
});
