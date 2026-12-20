import { gitBlobHash } from './git-blob-hash.ts';

// Phases tick tasks as they finish them; a tick is progress, not a plan change, so it must not
// make a critique stale. tasks.md is hashed with every checkbox cleared.
export function artifactHash(name: string, content: string): string {
  return gitBlobHash(name === 'tasks.md' ? content.replace(/^(\s*- )\[[xX]\]/gm, '$1[ ]') : content);
}
