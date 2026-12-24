import { relative, sep, join } from 'node:path';
import type { GitIo, Found, RecordFolder } from '../types.ts';
import { git } from './git.ts';
import { resolveGovernanceRoot } from './resolve-governance-root.ts';

// One rule for critique-run, critique-verify and critique-skip: the record is always in the spec's folder under the
// governance root (post-migration; spec 015 T024a removed the Phase 1-2 capstone dual-read fallback).
export async function recordFolder(io: GitIo, specDir: string): Promise<Found<RecordFolder>> {
  const capstoneRoot = await git(io, ['rev-parse', '--show-toplevel'], specDir);
  const governance = resolveGovernanceRoot(capstoneRoot, io);
  if (!governance.ok) {return governance;}
  const relSpec = relative(capstoneRoot, specDir);
  if (!relSpec.startsWith(`specs${sep}`)) {return { ok: false, problem: `${specDir} is not a spec folder under ${join(capstoneRoot, 'specs')}` };}
  return { ok: true, capstoneRoot, dir: join(governance.root, relSpec), root: governance.root };
}
