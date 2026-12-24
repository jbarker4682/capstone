import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import type { Io } from '../../src/types.ts';
import { runProcess } from '../../src/functions/run-process.ts';

// The version in the fixture's constitution, which a record's Inputs line names.
export const CONSTITUTION_VERSION = '1.0.0';

// Two real Git repositories, as on a developer's machine: a capstone checkout and, nested in it at .governance/, the
// governance repository, which capstone ignores along with node_modules/. Git reads no configuration but theirs:
// HOME is the temporary folder and each repository holds its own identity (as tools/infra/src/tests/pre-commit.unit.ts
// isolates Git). Capstone starts with one commit; the governance repository with none, as a new clone of it.
export function createRepositories() {
  // Git names a repository's top folder by its real path, so the fixture starts from one.
  const base = realpathSync(mkdtempSync(join(tmpdir(), 'review-functional-')));
  const capstone = join(base, 'capstone');
  const governance = join(capstone, '.governance');
  const env: NodeJS.ProcessEnv = { PATH: process.env['PATH'], HOME: base, GIT_CONFIG_NOSYSTEM: '1' };
  const git = (repository: string, ...args: string[]): string => execFileSync('git', args, { cwd: repository, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  const write = (repository: string, path: string, content: string): void => {
    mkdirSync(dirname(join(repository, path)), { recursive: true });
    writeFileSync(join(repository, path), content);
  };
  const commit = (repository: string): void => {
    git(repository, 'add', '--all');
    git(repository, 'commit', '--quiet', '--message', 'test');
  };
  for (const repository of [capstone, governance]) {
    mkdirSync(repository);
    git(repository, 'init', '--quiet', '--initial-branch=main');
    git(repository, 'config', 'user.email', 'test@example.com');
    git(repository, 'config', 'user.name', 'Test');
  }
  write(capstone, '.gitignore', '.governance/\nnode_modules/\n');
  write(capstone, 'node_modules/sample/notes.md', '# Installed, never committed\n');
  write(capstone, '.specify/memory/constitution.md', `# Constitution\n\n**Version**: ${CONSTITUTION_VERSION} | **Ratified**: x\n`);
  write(capstone, 'docs/ai-workflow/standing-rules.md', '# Standing Rules\n');
  commit(capstone);
  return { capstone, governance, env, git, write, commit };
}

// An Io whose git is the real one, run with the fixture's environment from the capstone root, and whose every other
// door is shut: no request is sent, no secret is read, and `claude` is the stand-in a test gives, never a process.
export function testIo(repositories: ReturnType<typeof createRepositories>, claude: Io['run'] = () => Promise.reject(new Error('this test starts no claude'))) {
  const out: string[] = [];
  const err: string[] = [];
  const io: Io = {
    cwd: repositories.capstone,
    env: repositories.env,
    run: (command, args, options) => (command === 'git' ? runProcess(command, args, options) : claude(command, args, options)),
    bws: () => Promise.reject(new Error('a functional test reads no secret')),
    post: () => Promise.reject(new Error('a functional test sends no request')),
    now: () => new Date('2026-12-05T12:00:00Z'),
    sleep: () => Promise.resolve(),
    random: () => 0,
    out: (line) => out.push(line),
    err: (line) => err.push(line),
  };
  return { io, out, err };
}
