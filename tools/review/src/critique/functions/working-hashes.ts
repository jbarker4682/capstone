import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Hashes } from '../types.ts';
import { artifactHash } from './artifact-hash.ts';
import { specArtifacts } from './spec-artifacts.ts';

export function workingHashes(dir: string, names = specArtifacts(dir)): Hashes {
  return Object.fromEntries(names.map((name) => [name, artifactHash(name, readFileSync(join(dir, name), 'utf8'))]));
}
