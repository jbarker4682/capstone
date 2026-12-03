import { createHash, createHmac, pbkdf2, randomBytes } from 'node:crypto';
import { promisify } from 'node:util';

const deriveKey = promisify(pbkdf2);

/** RFC 7677's minimum and PostgreSQL's default (`scram_iterations`); the count travels inside the verifier. */
const ITERATIONS = 4096;
/** PostgreSQL's salt length for the verifiers it builds itself. */
const SALT_BYTES = 16;
/** SHA-256's digest length. */
const KEY_BYTES = 32;

/**
 * The SCRAM-SHA-256 verifier PostgreSQL stores for `password` (RFC 5802, RFC 7677), in `pg_authid.rolpassword`'s
 * format, so `CREATE ROLE ... PASSWORD` can carry it in place of the password (#146).
 *
 * The password is hashed as given, with no SASLprep: callers pass printable ASCII only, which PostgreSQL's SASLprep
 * returns unchanged and `pg`'s leaves alone, so all three hash the same bytes. `salt` is fresh unless a test fixes it.
 */
export async function scramSha256Verifier(password: string, salt: Uint8Array = randomBytes(SALT_BYTES)): Promise<string> {
  const saltedPassword = await deriveKey(Buffer.from(password, 'utf8'), salt, ITERATIONS, KEY_BYTES, 'sha256');
  const clientKey = createHmac('sha256', saltedPassword).update('Client Key').digest();
  const storedKey = createHash('sha256').update(clientKey).digest();
  const serverKey = createHmac('sha256', saltedPassword).update('Server Key').digest();
  return `SCRAM-SHA-256$${ITERATIONS}:${Buffer.from(salt).toString('base64')}$${storedKey.toString('base64')}:${serverKey.toString('base64')}`;
}
