import type { IncomingMessage, ServerResponse } from 'node:http';
import type { ErrorBody } from 'runtime-agnostic-chat-contracts';
import type { ZodType } from 'zod';

/** Request bodies over this are refused with 413 (spec 012 contracts/http-api.md). */
export const BODY_LIMIT_BYTES = 64 * 1024;

/**
 * A body read and checked, or the reply refusing it with the paths of the fields its schema refused. A body that
 * doesn't fit its schema is the client's defect, not a user's input, so the reply names no field: `fieldErrors` holds
 * user-facing refusals of the values a user entered (message descriptors, #239), which only a route's own checks make.
 * The route may answer a refused path its own way (`POST /turns`: `invalid_prompt`).
 */
export type BodyResult<T> = { ok: true; value: T } | { ok: false; status: 400 | 413; body: ErrorBody; fields: readonly string[] };

export function sendJson(response: ServerResponse, status: number, body: unknown): void {
  response.writeHead(status, { 'content-type': 'application/json' });
  response.end(JSON.stringify(body));
}

// Reads the whole body, but keeps no more than the limit: a larger body is drained and reported as too large
async function readText(request: IncomingMessage): Promise<string | undefined> {
  const declared = Number(request.headers['content-length']);
  let size = 0;
  let tooLarge = Number.isFinite(declared) && declared > BODY_LIMIT_BYTES;
  const chunks: Buffer[] = [];
  for await (const chunk of request) {
    if (!(chunk instanceof Buffer) || tooLarge) {continue;}
    size += chunk.length;
    if (size > BODY_LIMIT_BYTES) {tooLarge = true;}
    else {chunks.push(chunk);}
  }
  return tooLarge ? undefined : Buffer.concat(chunks).toString('utf8');
}

/** Each refused field's path, once, in the order its first issue came. */
export function refusedFields(issues: readonly { path: readonly PropertyKey[] }[]): string[] {
  return [...new Set(issues.map((issue) => issue.path.map(String).join('.')))];
}

/** Reads a JSON body and validates it; 400 `invalid_input` for bad JSON or values, 413 over 64 KiB. */
export async function readJson<T>(request: IncomingMessage, schema: ZodType<T>): Promise<BodyResult<T>> {
  const text = await readText(request);
  if (text === undefined) {return { ok: false, status: 413, body: { error: 'invalid_input' }, fields: [] };}
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, status: 400, body: { error: 'invalid_input' }, fields: [] };
  }
  const result = schema.safeParse(data);
  if (result.success) {return { ok: true, value: result.data };}
  return { ok: false, status: 400, body: { error: 'invalid_input' }, fields: refusedFields(result.error.issues) };
}
