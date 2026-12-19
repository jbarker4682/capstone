import { existsSync, realpathSync, statSync } from 'node:fs';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import type { Io } from './review-cli.ts';

// The governance root (specs/015-docs-by-audience/contracts/governance-logs-layout.md, sections 1 and 2): the checkout
// of the private governance repository, where critique records and consult folders live. Spec artifacts, the
// constitution and a consult's scope files stay in capstone.

const OVERRIDE = 'CAPSTONE_GOVERNANCE_DIR';
const DEFAULT_FOLDER = '.governance';
const RECORD = 'critique.md';

type GitIo = Pick<Io, 'run' | 'env'>;

type Found<T> = ({ ok: true } & T) | { ok: false; problem: string };

export async function git(io: GitIo, args: string[], cwd: string): Promise<string> {
  const result = await io.run('git', args, { cwd, env: io.env });
  if (result.code !== 0) {throw new Error(`git ${args.join(' ')} failed: ${result.stderr.trim()}`);}
  return result.stdout.trim();
}

// CAPSTONE_GOVERNANCE_DIR when it is set, else .governance/ in the capstone checkout. A relative value is read from
// the capstone root, so the agent hooks and this tool resolve it the same way from any folder. A root that is not
// there is a problem, never a quiet fallback to capstone.
export function resolveGovernanceRoot(capstoneRoot: string, io: { env: NodeJS.ProcessEnv }): Found<{ root: string; explicit: boolean }> {
  const value = io.env[OVERRIDE] ?? '';
  const explicit = value !== '';
  const root = explicit ? resolve(capstoneRoot, value) : join(capstoneRoot, DEFAULT_FOLDER);
  if (existsSync(root) && statSync(root).isDirectory()) {return { ok: true, root: realpathSync(root), explicit };}
  return {
    ok: false,
    problem: `the governance root ${root} is not a folder: clone the governance repository there, or set ${OVERRIDE} to its checkout (a linked worktree has no ${DEFAULT_FOLDER}/ of its own and must set ${OVERRIDE})`,
  };
}

// Where a spec's critique record lives: `dir` holds critique.md, its lock and critique-runs/, and `root` is the
// checkout that folder is in, which messages name paths from.
export type RecordFolder = { capstoneRoot: string; dir: string; root: string };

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

// The record as its own repository sees it: a problem when critique.md is there with changes no commit holds.
// --ignored, so a record its repository ignores, which no commit can hold, is refused too.
export async function uncommittedRecord(io: GitIo, record: RecordFolder): Promise<string | undefined> {
  const file = join(record.dir, RECORD);
  if (!existsSync(file)) {return undefined;}
  const path = relative(record.root, file);
  const status = await git(io, ['status', '--porcelain', '--ignored', '--', path], record.root);
  return status === '' ? undefined : `commit the critique record first: ${path} has uncommitted changes in ${record.root}`;
}

// A status is written for the record's next commit, so its folder must be the top of a Git repository. Only the
// top-level folder is asked for, never HEAD: a repository with no commit yet has none, and rev-parse HEAD exits 128.
export async function notRepository(io: GitIo, root: string): Promise<string | undefined> {
  const result = await io.run('git', ['rev-parse', '--show-toplevel'], { cwd: root, env: io.env });
  const top = result.code === 0 ? result.stdout.trim() : undefined;
  return top === root ? undefined : `${root} is not a Git repository of its own: the critique record is committed there`;
}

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
