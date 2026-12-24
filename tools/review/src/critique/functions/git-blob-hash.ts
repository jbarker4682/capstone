import { createHash } from 'node:crypto';

// The same id `git hash-object` gives a file, without needing git.
export function gitBlobHash(content: string | Buffer): string {
  const body = typeof content === 'string' ? Buffer.from(content) : content;
  return createHash('sha1').update(`blob ${body.length}\0`).update(body).digest('hex');
}
