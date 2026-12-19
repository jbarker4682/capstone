import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deploy, parseDeployConfig, readDeployConfig, type DeployConfig } from '../deploy.ts';

const E2E = 'apps/web/ui/host/e2e';
const PROJECTS = new Map([
  ['sample-app', 'apps/web/ui/sample/app'],
  ['host-app', 'apps/web/ui/host/app'],
]);

let root: string;
let projectDir: string;
let cdn: string;

const config = (overrides: Partial<DeployConfig> = {}): DeployConfig => ({
  apps: [{ project: 'sample-app', versions: [] }],
  fixtures: false,
  host: 'host-app',
  registry: 'fixtures/registry.json',
  ...overrides,
});

function build(path: string): void {
  mkdirSync(join(root, 'dist', path), { recursive: true });
}

function fixture(name: string): string {
  const dir = join(projectDir, 'fixtures', name);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'package.json'), '{}');
  return dir;
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'tools-test-e2e-deploy-'));
  writeFileSync(join(root, 'nx.json'), '{}');
  projectDir = join(root, E2E);
  mkdirSync(projectDir, { recursive: true });
  cdn = join(root, 'dist/reports', E2E, 'cdn');
  build('apps/web/ui/sample/app');
  build('apps/web/ui/host/app');
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

describe('deploy', () => {
  it('publishes apps, extra versions, fixtures, and the host, then releases the registry', () => {
    const nav = fixture('nav');
    build(`${E2E}/fixtures/nav`);
    const run = vi.fn();

    deploy({
      projectDir,
      workspaceRoot: root,
      config: config({ apps: [{ project: 'sample-app', versions: ['0.0.2'] }], fixtures: true }),
      projects: PROJECTS,
      run,
    });

    const sample = join(root, 'apps/web/ui/sample/app');
    expect(run.mock.calls).toEqual([
      ['publish', ['--cdn', cdn], sample],
      ['publish', ['--version', '0.0.2', '--cdn', cdn], sample],
      ['publish', ['--cdn', cdn], nav],
      ['publish', ['--host', '--cdn', cdn], join(root, 'apps/web/ui/host/app')],
      ['release', ['--registry', 'fixtures/registry.json', '--cdn', cdn], projectDir],
    ]);
  });

  it('leaves fixtures out unless the config turns them on', () => {
    fixture('nav');
    const run = vi.fn();
    deploy({ projectDir, workspaceRoot: root, config: config(), projects: PROJECTS, run });
    expect(run.mock.calls.map(([, , cwd]) => cwd)).not.toContain(join(projectDir, 'fixtures/nav'));
  });

  it('deploys into an empty CDN', () => {
    mkdirSync(join(cdn, 'sample-app/0.0.1'), { recursive: true });
    deploy({ projectDir, workspaceRoot: root, config: config(), projects: PROJECTS, run: vi.fn() });
    expect(existsSync(join(cdn, 'sample-app'))).toBe(false);
  });

  it('refuses an unknown project before touching the CDN', () => {
    mkdirSync(cdn, { recursive: true });
    writeFileSync(join(cdn, 'registry.json'), '{}');
    const run = vi.fn();
    expect(() =>
      deploy({ projectDir, workspaceRoot: root, config: config({ host: 'nope' }), projects: PROJECTS, run }),
    ).toThrow('e2e-deploy: publish nope: not a workspace project');
    expect(run).not.toHaveBeenCalled();
    expect(existsSync(join(cdn, 'registry.json'))).toBe(true);
  });

  it('refuses a project that has not been built', () => {
    rmSync(join(root, 'dist/apps/web/ui/sample'), { recursive: true });
    expect(() =>
      deploy({ projectDir, workspaceRoot: root, config: config(), projects: PROJECTS, run: vi.fn() }),
    ).toThrow('e2e-deploy: publish sample-app: no build output at dist/apps/web/ui/sample/app; build it first');
  });

  it('refuses a fixture that has not been built', () => {
    fixture('nav');
    expect(() =>
      deploy({ projectDir, workspaceRoot: root, config: config({ fixtures: true }), projects: PROJECTS, run: vi.fn() }),
    ).toThrow(`e2e-deploy: publish fixtures/nav: no build output at dist/${E2E}/fixtures/nav; build it first`);
  });

  it('names the step and project that failed', () => {
    const run = vi.fn((bin: string) => {
      if (bin === 'release') {throw new Error('exit 1');}
    });
    expect(() => deploy({ projectDir, workspaceRoot: root, config: config(), projects: PROJECTS, run })).toThrow(
      'e2e-deploy: release fixtures/registry.json failed: exit 1',
    );
  });
});

describe('deploy config', () => {
  it('defaults fixtures to off and extra versions to none', () => {
    expect(parseDeployConfig({ apps: [{ project: 'a' }], host: 'h', registry: 'r.json' }, 'e2e.deploy.json')).toEqual({
      apps: [{ project: 'a', versions: [] }],
      fixtures: false,
      host: 'h',
      registry: 'r.json',
    });
  });

  it.each([
    [{ host: 'h', registry: 'r' }, "'apps' must be a list"],
    [{ apps: [{}], host: 'h', registry: 'r' }, 'apps[0].project must be a project name'],
    [{ apps: [{ project: 'a', versions: [1] }], host: 'h', registry: 'r' }, 'apps[0].versions must be a list'],
    [{ apps: [], fixtures: 'yes', host: 'h', registry: 'r' }, "'fixtures' must be true or false"],
    [{ apps: [], registry: 'r' }, "'host' must be a project name"],
    [{ apps: [], host: 'h' }, "'registry' must be a file path"],
  ])('refuses %j', (raw, message) => {
    expect(() => parseDeployConfig(raw, 'e2e.deploy.json')).toThrow(`e2e-deploy: e2e.deploy.json: ${message}`);
  });

  it('names a missing config file', () => {
    expect(() => readDeployConfig(join(projectDir, 'e2e.deploy.json'))).toThrow('e2e.deploy.json not found');
  });
});
