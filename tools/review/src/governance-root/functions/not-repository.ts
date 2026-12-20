import type { GitIo } from '../types.ts';

// A status is written for the record's next commit, so its folder must be the top of a Git repository. Only the
// top-level folder is asked for, never HEAD: a repository with no commit yet has none, and rev-parse HEAD exits 128.
export async function notRepository(io: GitIo, root: string): Promise<string | undefined> {
  const result = await io.run('git', ['rev-parse', '--show-toplevel'], { cwd: root, env: io.env });
  const top = result.code === 0 ? result.stdout.trim() : undefined;
  return top === root ? undefined : `${root} is not a Git repository of its own: the critique record is committed there`;
}
