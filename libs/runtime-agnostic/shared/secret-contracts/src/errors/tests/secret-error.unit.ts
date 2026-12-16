import { randomUUID } from 'node:crypto';
import { SecretError } from '../../index.ts';

describe('SecretError', () => {
  it('names the secret and the reason, and keeps the cause', () => {
    const secretName = `S_${randomUUID()}`;
    const reason = randomUUID();
    const cause = new Error(randomUUID());
    const error = new SecretError(secretName, reason, { cause });

    expect(error).toMatchObject({
      name: 'SecretError',
      secretName,
      message: `secret ${secretName} ${reason}`,
      cause,
    });
  });
});
