import type { GitIo } from '../types.ts';

export async function git(io: GitIo, args: string[], cwd: string): Promise<string> {
  const result = await io.run('git', args, { cwd, env: io.env });
  if (result.code !== 0) {throw new Error(`git ${args.join(' ')} failed: ${result.stderr.trim()}`);}
  return result.stdout.trim();
}
