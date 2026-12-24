import type { Io } from '../../types.ts';

export async function gh(io: Io, args: string[]): Promise<string> {
  const result = await io.run('gh', args, { cwd: io.cwd, env: io.env });
  if (result.code !== 0) {throw new Error(`gh ${args.join(' ')} failed: ${result.stderr.trim()}`);}
  return result.stdout;
}
