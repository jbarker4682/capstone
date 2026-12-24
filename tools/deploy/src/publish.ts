import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, relative } from 'node:path';

import { appId } from './paths.ts';

export interface PublishOptions {
  /** The project folder (holds package.json and, for the host, page/index.html). */
  projectDir: string;
  /** The project's build output. */
  buildDir: string;
  cdn: string;
  /** Overrides the package.json version (test fixtures publishing one build twice). */
  version?: string;
  host?: boolean;
}

interface PackageJson {
  name: string;
  version: string;
}

export const REGISTRY_URL = '/registry.json';

// Only what a browser fetches; build metadata for other tooling (mf-stats.json, .vite/) stays behind
function isServed(file: string): boolean {
  return file.endsWith('.js') || basename(file) === 'mf-manifest.json';
}

export function renderHostPage(template: string, hostEntry: string, registryUrl: string): string {
  return template.replaceAll('%HOST_ENTRY%', hostEntry).replaceAll('%REGISTRY_URL%', registryUrl);
}

/** Copies the build into `<cdn>/<app-id>/<version>/`; returns that folder. */
export function publish(options: PublishOptions): string {
  const pkg = JSON.parse(readFileSync(join(options.projectDir, 'package.json'), 'utf8')) as PackageJson;
  const id = appId(pkg.name);
  const version = options.version ?? pkg.version;
  const target = join(options.cdn, id, version);
  if (!existsSync(options.buildDir)) {throw new Error(`publish: no build output at ${options.buildDir}; run build first`);}
  if (existsSync(target)) {throw new Error(`publish: ${target} already exists; versions are immutable (bump package.json version)`);}

  const pagePath = join(options.projectDir, 'page', 'index.html');
  // Read before copying so a missing page leaves no half-published version behind
  const template = options.host ? readTemplate(pagePath) : undefined;

  const files = readdirSync(options.buildDir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(options.buildDir, join(entry.parentPath, entry.name)))
    .filter(isServed);
  for (const file of files) {
    mkdirSync(dirname(join(target, file)), { recursive: true });
    copyFileSync(join(options.buildDir, file), join(target, file));
  }

  if (template !== undefined) {
    const page = join(options.cdn, 'capstone', 'index.html');
    mkdirSync(dirname(page), { recursive: true });
    writeFileSync(page, renderHostPage(template, `/${id}/${version}/main.js`, REGISTRY_URL));
  }
  return target;
}

function readTemplate(path: string): string {
  if (!existsSync(path)) {throw new Error(`publish: no host page at ${path}`);}
  return readFileSync(path, 'utf8');
}
