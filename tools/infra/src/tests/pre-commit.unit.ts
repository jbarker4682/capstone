import { spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { WORKSPACE_ROOT } from '../workflow.ts';

// Runs the real .githooks/pre-commit in a throwaway git repo (spec 013 Phase 3, reviews/phase-3-plan P3). Stub
// gitleaks and pnpm scripts record their arguments, so the tests check what the hook decides, not what the tools do.
const HOOK = join(WORKSPACE_ROOT, '.githooks', 'pre-commit');
// git and sh only: a gitleaks installed in ~/.local/bin or $RUNNER_TEMP/bin stays off this PATH
const SYSTEM_PATH = '/usr/bin:/bin';

interface HookRun {
  status: number | null;
  stdout: string;
  stderr: string;
  calls: string[];
}

let repo: string;
let stubs: string;

function git(...args: string[]): void {
  const result = spawnSync('git', args, { cwd: repo, encoding: 'utf8' });
  if (result.status !== 0) {throw new Error(`git ${args.join(' ')} failed: ${result.stderr}`);}
}

function write(path: string, content: string): void {
  mkdirSync(dirname(join(repo, path)), { recursive: true });
  writeFileSync(join(repo, path), content);
}

/** A stub command that appends `<name> <args>` to calls.log and exits with the code in `<NAME>_EXIT` (default 0). */
function stub(name: string): void {
  const variable = `${name.toUpperCase()}_EXIT`;
  const script = `#!/bin/sh\necho "${name} $*" >> "$CALLS"\nexit "\${${variable}:-0}"\n`;
  writeFileSync(join(stubs, name), script);
  chmodSync(join(stubs, name), 0o755);
}

function runHook(path: string, env: Record<string, string> = {}): HookRun {
  const calls = join(repo, '..', 'calls.log');
  writeFileSync(calls, '');
  const result = spawnSync('sh', [HOOK], {
    cwd: repo,
    encoding: 'utf8',
    env: { PATH: path, HOME: repo, CALLS: calls, ...env },
  });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr, calls: readFileSync(calls, 'utf8').split('\n').filter(Boolean) };
}

beforeEach(() => {
  const root = mkdtempSync(join(tmpdir(), 'pre-commit-'));
  repo = join(root, 'repo');
  stubs = join(root, 'stubs');
  mkdirSync(repo);
  mkdirSync(stubs);
  git('init', '--quiet');
  git('config', 'user.email', 'test@example.com');
  git('config', 'user.name', 'Test');
  write('README.md', 'test repo\n');
  git('add', 'README.md');
  git('commit', '--quiet', '-m', 'init');
});

afterEach(() => {
  rmSync(dirname(repo), { recursive: true, force: true });
});

describe('.githooks/pre-commit with stub tools', () => {
  beforeEach(() => {
    stub('gitleaks');
    stub('pnpm');
  });

  it('fails closed when gitleaks is not installed', () => {
    rmSync(join(stubs, 'gitleaks'));
    const run = runHook(`${stubs}:${SYSTEM_PATH}`);
    expect(run.status).toBe(1);
    expect(run.stderr).toContain('gitleaks is not installed');
    expect(run.calls).toEqual([]);
  });

  it('stops at a gitleaks finding without running schema sync', () => {
    const run = runHook(`${stubs}:${SYSTEM_PATH}`, { GITLEAKS_EXIT: '1' });
    expect(run.status).not.toBe(0);
    expect(run.calls).toEqual(['gitleaks git --pre-commit --staged --redact --verbose']);
  });

  it('passes a clean tree after scanning the staged changes and syncing the affected schemas', () => {
    const run = runHook(`${stubs}:${SYSTEM_PATH}`);
    expect(run.status).toBe(0);
    expect(run.calls).toEqual([
      'gitleaks git --pre-commit --staged --redact --verbose',
      'pnpm nx affected -t schema-sync --uncommitted --output-style=stream',
    ]);
  });

  it.each([
    ['an unstaged change to a migration', 'libs/x/migrations/0001.sql', true],
    ['an untracked ERD', 'libs/x/erd.md', false],
  ])('blocks %s and names the file', (_label, path, tracked) => {
    if (tracked) {
      write(path, '-- first\n');
      git('add', path);
      git('commit', '--quiet', '-m', 'add migration');
    }
    write(path, '-- changed\n');
    const run = runHook(`${stubs}:${SYSTEM_PATH}`);
    expect(run.status).toBe(1);
    expect(run.stderr).toContain('generated schema files are not staged');
    expect(run.stderr).toContain(path);
  });

  it('passes a staged migration', () => {
    write('libs/x/migrations/0001.sql', '-- staged\n');
    git('add', 'libs/x/migrations/0001.sql');
    expect(runHook(`${stubs}:${SYSTEM_PATH}`).status).toBe(0);
  });
});

// The real scanner with the repo's .gitleaks.toml: the allowlist must not switch the default rules off (P2)
const gitleaks = spawnSync('sh', ['-c', 'command -v gitleaks'], { encoding: 'utf8' }).stdout.trim();

describe('.githooks/pre-commit with the real gitleaks', () => {
  it.skipIf(gitleaks === '')('blocks a staged AWS access key under the repo configuration', () => {
    stub('pnpm');
    copyFileSync(join(WORKSPACE_ROOT, '.gitleaks.toml'), join(repo, '.gitleaks.toml'));
    // Built at run time so this file holds no key-shaped string for the scanner to find
    write('config.env', `AWS_ACCESS_KEY_ID=${'AKIA'}${'QYLPMN5HHHFPZAM2'}\n`);
    git('add', 'config.env');
    const run = runHook(`${stubs}:${dirname(gitleaks)}:${SYSTEM_PATH}`);
    expect(run.status).not.toBe(0);
    // gitleaks --verbose names the rule; a configuration error would fail without it
    expect(`${run.stdout}${run.stderr}`).toContain('aws-access-token');
    expect(run.calls).toEqual([]);
  });
});
