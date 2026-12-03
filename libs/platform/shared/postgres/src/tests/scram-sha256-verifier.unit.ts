import { createHash, createHmac, randomBytes } from 'node:crypto';
import { scramSha256Verifier } from '../scram-sha256-verifier.ts';

// RFC 7677 section 3: the example exchange for user "user" and password "pencil"
const RFC_7677 = {
  password: 'pencil',
  salt: 'W22ZaJ0SNY7soEsUEjb6gQ==',
  iterations: '4096',
  clientFirstBare: 'n=user,r=rOprNGfwEbeRWgbNEkqO',
  serverFirst: 'r=rOprNGfwEbeRWgbNEkqO%hvYDpWUa2RaTCAfuxFIlj)hNlF$k0,s=W22ZaJ0SNY7soEsUEjb6gQ==,i=4096',
  clientFinalWithoutProof: 'c=biws,r=rOprNGfwEbeRWgbNEkqO%hvYDpWUa2RaTCAfuxFIlj)hNlF$k0',
  proof: 'dHzbZapWIk4jUhN+Ute9ytag9zjfMHgsqmmiz7AndVQ=',
  serverSignature: '6rriTRBi23WpRR/wtup+mMhUZUn/dB5nLTJRsjl95G4=',
};

interface VerifierParts {
  readonly mechanism: string;
  readonly iterations: string;
  readonly salt: Buffer;
  readonly storedKey: Buffer;
  readonly serverKey: Buffer;
}

/** `SCRAM-SHA-256$<iterations>:<salt>$<StoredKey>:<ServerKey>`, split into its parts. */
function partsOf(verifier: string): VerifierParts {
  const [mechanism = '', countAndSalt = '', keys = ''] = verifier.split('$');
  const [iterations = '', salt = ''] = countAndSalt.split(':');
  const [storedKey = '', serverKey = ''] = keys.split(':');
  return {
    mechanism,
    iterations,
    salt: Buffer.from(salt, 'base64'),
    storedKey: Buffer.from(storedKey, 'base64'),
    serverKey: Buffer.from(serverKey, 'base64'),
  };
}

describe('scramSha256Verifier', () => {
  it("derives the keys of RFC 7677's example, checked as a server checks them", async () => {
    const parts = partsOf(await scramSha256Verifier(RFC_7677.password, Buffer.from(RFC_7677.salt, 'base64')));
    expect({ mechanism: parts.mechanism, iterations: parts.iterations, salt: parts.salt.toString('base64') }).toEqual({
      mechanism: 'SCRAM-SHA-256',
      iterations: RFC_7677.iterations,
      salt: RFC_7677.salt,
    });
    const authMessage = [RFC_7677.clientFirstBare, RFC_7677.serverFirst, RFC_7677.clientFinalWithoutProof].join(',');
    // ServerKey signs the exchange as the server did
    expect(createHmac('sha256', parts.serverKey).update(authMessage).digest('base64')).toBe(RFC_7677.serverSignature);
    // The client's proof, unmasked with StoredKey's signature, is a key whose hash is StoredKey
    const clientSignature = createHmac('sha256', parts.storedKey).update(authMessage).digest();
    const clientKey = Buffer.from(RFC_7677.proof, 'base64').map((byte, index) => byte ^ clientSignature.readUInt8(index));
    expect(createHash('sha256').update(clientKey).digest()).toEqual(parts.storedKey);
  });

  it('salts each verifier afresh, with 16 bytes as PostgreSQL does, and never holds the password', async () => {
    const password = randomBytes(12).toString('base64url');
    const [first, second] = await Promise.all([scramSha256Verifier(password), scramSha256Verifier(password)]);
    expect(partsOf(first).salt).toHaveLength(16);
    expect(partsOf(first).salt).not.toEqual(partsOf(second).salt);
    expect(`${first} ${second}`).not.toContain(password);
  });
});
