import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { join, relative } from 'node:path';
import { createProjectGraphAsync } from '@nx/devkit';
import { cdnDir } from 'tools-test-common/reports';
import { errorMessage, fixtureFolders, type Run } from './fixtures.ts';

/** `e2e.deploy.json` (spec 009 data model "e2e deploy config"). */
export interface DeployConfig {
  apps: { project: string; versions: string[] }[];
  fixtures: boolean;
  host: string;
  registry: string;
}

export interface DeployOptions {
  /** The e2e project folder; the CDN, fixtures, and registry file are relative to it. */
  projectDir: string;
  workspaceRoot: string;
  config: DeployConfig;
  /** Project name → project root relative to the workspace. */
  projects: ReadonlyMap<string, string>;
  run: Run;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string' && item !== '');
}

export function parseDeployConfig(raw: unknown, label: string): DeployConfig {
  const fail = (message: string): never => {
    throw new Error(`e2e-deploy: ${label}: ${message}`);
  };
  if (!isRecord(raw)) {return fail('expected an object');}
  const { apps, fixtures = false, host, registry } = raw;
  if (!Array.isArray(apps)) {return fail("'apps' must be a list");}
  const parsedApps = apps.map((app: unknown, index) => {
    if (!isRecord(app) || typeof app['project'] !== 'string' || app['project'] === '') {
      return fail(`apps[${index}].project must be a project name`);
    }
    const versions = app['versions'] ?? [];
    if (!isStringArray(versions)) {return fail(`apps[${index}].versions must be a list of versions`);}
    return { project: app['project'], versions };
  });
  if (typeof fixtures !== 'boolean') {return fail("'fixtures' must be true or false");}
  if (typeof host !== 'string' || host === '') {return fail("'host' must be a project name");}
  if (typeof registry !== 'string' || registry === '') {return fail("'registry' must be a file path");}
  return { apps: parsedApps, fixtures, host, registry };
}

export function readDeployConfig(file: string): DeployConfig {
  if (!existsSync(file)) {throw new Error(`e2e-deploy: ${file} not found`);}
  return parseDeployConfig(JSON.parse(readFileSync(file, 'utf8')), file);
}

export async function workspaceProjects(): Promise<Map<string, string>> {
  const graph = await createProjectGraphAsync();
  return new Map(Object.values(graph.nodes).map((node) => [node.name, node.data.root]));
}

/** Publishes built apps, fixtures, and the host into the project's empty test CDN, then releases the registry. */
export function deploy(options: DeployOptions): void {
  const { projectDir, workspaceRoot, config, projects, run } = options;

  // Every check runs before the CDN is touched, so a bad config leaves the last deploy intact
  const built = (step: string, name: string, dir: string, projectRoot: string): string => {
    if (!existsSync(join(workspaceRoot, 'dist', projectRoot))) {
      throw new Error(`e2e-deploy: ${step} ${name}: no build output at dist/${projectRoot}; build it first`);
    }
    return dir;
  };
  const project = (step: string, name: string): string => {
    const root = projects.get(name);
    if (root === undefined) {throw new Error(`e2e-deploy: ${step} ${name}: not a workspace project`);}
    return built(step, name, join(workspaceRoot, root), root);
  };
  const apps = config.apps.map((app) => ({ ...app, dir: project('publish', app.project) }));
  const fixtures = config.fixtures
    ? fixtureFolders(projectDir).map((dir) => {
        const name = relative(projectDir, dir);
        return { name, dir: built('publish', name, dir, relative(workspaceRoot, dir)) };
      })
    : [];
  const host = project('publish', config.host);

  const step = (name: string, target: string, bin: string, args: string[], cwd: string): void => {
    try {
      run(bin, args, cwd);
    } catch (error) {
      throw new Error(`e2e-deploy: ${name} ${target} failed: ${errorMessage(error)}`, { cause: error });
    }
  };

  // publish never overwrites a version, so every run deploys into an empty CDN
  const cdn = cdnDir(projectDir);
  rmSync(cdn, { recursive: true, force: true });
  mkdirSync(cdn, { recursive: true });

  for (const app of apps) {
    step('publish', app.project, 'publish', ['--cdn', cdn], app.dir);
    for (const version of app.versions) {
      step('publish', `${app.project}@${version}`, 'publish', ['--version', version, '--cdn', cdn], app.dir);
    }
  }
  for (const fixture of fixtures) {step('publish', fixture.name, 'publish', ['--cdn', cdn], fixture.dir);}
  step('publish', config.host, 'publish', ['--host', '--cdn', cdn], host);
  step('release', config.registry, 'release', ['--registry', config.registry, '--cdn', cdn], projectDir);
}
