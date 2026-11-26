import { createHash } from 'node:crypto';
import { challengeOf, randomText, sha256Hex } from '../pkce.ts';

describe('PKCE helpers', () => {
  // RFC 7636 Appendix B: the published verifier and its S256 challenge
  it('derives the RFC 7636 Appendix B challenge from its verifier', async () => {
    await expect(challengeOf('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk', globalThis.crypto)).resolves.toBe(
      'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',
    );
  });

  it('makes 43 base64url characters that differ per call', () => {
    const values = Array.from({ length: 5 }, () => randomText(globalThis.crypto));
    for (const value of values) expect(value).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(new Set(values).size).toBe(values.length);
  });

  it('hashes a body to lower-case hex SHA-256', async () => {
    const body = JSON.stringify({ code: randomText(globalThis.crypto) });
    await expect(sha256Hex(body, globalThis.crypto)).resolves.toBe(createHash('sha256').update(body).digest('hex'));
  });
});
