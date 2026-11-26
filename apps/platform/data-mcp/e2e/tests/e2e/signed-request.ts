import { createHash, createHmac, randomBytes, randomUUID } from 'node:crypto';

// The signed internal context as spec 012 contracts/mcp-server.md "Transport & Security" defines it, made with
// node:crypto: an e2e project cannot import platform-shared-iam-data, which holds the chat service's signer, and
// signing from the contract alone shows the contract is enough to call the service
export const CONTEXT_HEADER = 'x-capstone-context';
export const SIGNATURE_HEADER = 'x-capstone-sig';
export const MCP_PATH = '/mcp';

/**
 * The local user, whose sample expenses the migration job's seed writes (`LOCAL_USER_ID` in
 * libs/platform/shared/iam-data/src/ids.ts), typed out for the same reason.
 */
export const LOCAL_USER_ID = '00000000-0000-4000-8000-000000000100';

/**
 * The local user's role, a role with access in fin (spec 014 contracts/auth-and-api.md section 4), typed out for the
 * same reason: the data service refuses a context without a role it gives access.
 */
export const LOCAL_USER_ROLE = 'member';

export interface Signing {
  readonly secret: Uint8Array;
  readonly userId: string;
  readonly role: string;
}

/** The two headers for a `POST /mcp` with exactly this body, signed now with a new nonce. */
export function signedHeaders(body: string, { secret, userId, role }: Signing): Record<string, string> {
  const traceparent = `00-${randomBytes(16).toString('hex')}-${randomBytes(8).toString('hex')}-01`;
  const bodyHash = createHash('sha256').update(body).digest('hex');
  const payload = { userId, role, traceparent, ts: Date.now(), nonce: randomUUID(), method: 'POST', path: MCP_PATH, bodyHash };
  const context = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return { [CONTEXT_HEADER]: context, [SIGNATURE_HEADER]: createHmac('sha256', secret).update(context).digest('hex') };
}
