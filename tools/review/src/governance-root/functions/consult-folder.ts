import { relative, isAbsolute, resolve } from 'node:path';
import type { Io } from '../../types.ts';
import type { GitIo, Found } from '../types.ts';
import { git } from './git.ts';
import { resolveGovernanceRoot } from './resolve-governance-root.ts';

// Whether a path is a folder or anything in it.
function inside(folder: string, path: string): boolean {
  const from = relative(folder, path);
  return !from.startsWith('..') && !isAbsolute(from);
}

// A consult folder is always in the governance root. A relative argument is read from the working folder when that
// lands in the root (.governance/consults/topic, from the capstone root), else from the root itself
// (consults/topic); an absolute one must be in the root.
export async function consultFolder(io: GitIo & Pick<Io, 'cwd'>, dirArg: string): Promise<Found<{ capstoneRoot: string; governanceRoot: string; dir: string }>> {
  const capstoneRoot = await git(io, ['rev-parse', '--show-toplevel'], io.cwd);
  const governance = resolveGovernanceRoot(capstoneRoot, io);
  if (!governance.ok) {return governance;}
  const dir = [resolve(io.cwd, dirArg), resolve(governance.root, dirArg)].find((path) => inside(governance.root, path));
  if (dir === undefined) {return { ok: false, problem: `${dirArg} is outside the governance root ${governance.root}: a consult folder is kept there` };}
  return { ok: true, capstoneRoot, governanceRoot: governance.root, dir };
}
