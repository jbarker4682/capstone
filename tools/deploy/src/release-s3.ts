import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { parseRegistry } from 'federation-core';
import { z } from 'zod';
import { REVALIDATE, type CdnStore, type Edge, type ObjectHeaders } from './cdn-store.ts';
import { HOST_APP_ID } from './publish-s3.ts';

/** The live entry points: S3 keys and the CloudFront paths they are served at. */
export const REGISTRY_KEY = 'registry.json';
export const HOST_PAGE_KEY = 'capstone/index.html';
export const LIVE_PATHS: readonly string[] = [`/${REGISTRY_KEY}`, `/${HOST_PAGE_KEY}`];

const REGISTRY_HEADERS: ObjectHeaders = { cacheControl: REVALIDATE, contentType: 'application/json; charset=utf-8' };
const HOST_PAGE_HEADERS: ObjectHeaders = { cacheControl: REVALIDATE, contentType: 'text/html; charset=utf-8' };

// Snapshot files: the two entry points as they were, and which of them did not exist
const SNAPSHOT_FILES: Readonly<Record<string, string>> = { [REGISTRY_KEY]: 'registry.json', [HOST_PAGE_KEY]: 'index.html' };
const ABSENT_FILE = 'absent.json';

/** Exactly one input form (contract AWS 6.2). */
export type ReleaseInput =
  | {
      readonly kind: 'registry';
      readonly registry: unknown;
      readonly versionSuffix: string;
      readonly hostVersion: string;
      /** The stack output `HostAuth` as text; required, since the demo's host gates the workspace (spec 014 T014). */
      readonly hostAuth: string | undefined;
    }
  | { readonly kind: 'overrides'; readonly overrides: unknown }
  | { readonly kind: 'restore'; readonly dir: string };

export interface ReleaseS3Deps {
  readonly store: CdnStore;
  readonly edge: Edge;
  readonly sleep: (ms: number) => Promise<void>;
}

export interface ReleaseS3Options {
  /** Where the pre-release snapshot goes (default dist/tools/deploy/previous/). */
  readonly snapshotDir: string;
  /** Edge polling: every 2 s for up to 60 s (R1-C43). */
  readonly pollEveryMs?: number;
  readonly pollForMs?: number;
}

const overridesSchema = z.record(z.string().regex(/^[a-z0-9-]+$/), z.string().regex(/^[0-9A-Za-z.+-]+$/));

/**
 * `--registry-override <app>=<version>` pairs to one map. Pairs, not JSON: Nx drops double quotes from arguments it
 * forwards after `--`, so a JSON object never reached release-s3 intact (spec 013 Phase 5, T030 rollback run).
 */
export function parseOverridePairs(pairs: readonly string[]): Record<string, string> {
  const overrides: Record<string, string> = {};
  for (const pair of pairs) {
    const at = pair.indexOf('=');
    const app = pair.slice(0, at);
    const version = pair.slice(at + 1);
    if (at < 1 || version === '') {throw new Error(`release-s3: --registry-override takes <app>=<version>, got '${pair}'`);}
    if (app in overrides) {throw new Error(`release-s3: --registry-override names '${app}' twice`);}
    overrides[app] = version;
  }
  return overrides;
}

// A same-origin location's app folder: /chat-app/0.0.1/ -> chat-app
function appFolderOf(location: string): string | undefined {
  return location.startsWith('/') ? location.split('/')[1] : undefined;
}

function withLocations(document: unknown, relocate: (location: string) => string): unknown {
  // Validated first, so a bad document never reaches the bucket; other fields are kept as they are
  parseRegistry(document);
  if (typeof document !== 'object' || document === null || !('entries' in document) || !Array.isArray(document.entries)) {
    throw new Error('release-s3: registry has no entries');
  }
  const entries: unknown[] = document.entries.map((entry: unknown) => {
    if (typeof entry !== 'object' || entry === null || !('location' in entry) || typeof entry.location !== 'string') {return entry;}
    return { ...entry, location: relocate(entry.location) };
  });
  return { ...document, entries };
}

/**
 * The registry with the stack's sign-in setting as its `auth`, copied unread: only the host option its `kind` names
 * reads it (contracts/auth-and-api.md section 1). `parseRegistry` checks its shape before anything is written.
 */
function withAuth(document: unknown, hostAuth: string | undefined): unknown {
  if (hostAuth === undefined) {throw new Error('release-s3: --registry needs the stack output HostAuth (dist/tools/infra/cdk-outputs.json)');}
  let auth: unknown;
  try {
    auth = JSON.parse(hostAuth);
  } catch {
    throw new Error('release-s3: the stack output HostAuth is not JSON');
  }
  if (typeof document !== 'object' || document === null) {throw new Error('release-s3: registry has no entries');}
  return { ...document, auth };
}

/** The normal release: each same-origin location `/<app>/<v>/` becomes `/<app>/<v>-<suffix>/`. */
export function suffixedRegistry(document: unknown, suffix: string): unknown {
  return withLocations(document, (location) => {
    const app = appFolderOf(location);
    if (app === undefined) {return location;}
    const version = location.split('/')[2];
    return `/${app}/${version}-${suffix}/`;
  });
}

/** A pointer rollback: the named apps' locations point at the given versions; `host-app` names the host page. */
export function overriddenRegistry(live: unknown, overrides: Readonly<Record<string, string>>): unknown {
  const known = new Set(parseRegistry(live).entries.flatMap((entry) => appFolderOf(entry.location) ?? []));
  for (const app of Object.keys(overrides)) {
    if (app !== HOST_APP_ID && !known.has(app)) {throw new Error(`release-s3: unknown app id '${app}' in --registry-override`);}
  }
  return withLocations(live, (location) => {
    const app = appFolderOf(location);
    const version = app === undefined ? undefined : overrides[app];
    return app === undefined || version === undefined ? location : `/${app}/${version}/`;
  });
}

function sameOriginManifests(document: unknown): string[] {
  return parseRegistry(document).entries.flatMap((entry) =>
    entry.location.startsWith('/') ? [`${entry.location.slice(1)}mf-manifest.json`] : [],
  );
}

async function takeSnapshot(store: CdnStore, dir: string): Promise<void> {
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const absent: string[] = [];
  for (const [key, file] of Object.entries(SNAPSHOT_FILES)) {
    const body = await store.get(key);
    if (body === undefined) {absent.push(key);}
    else {writeFileSync(join(dir, file), body);}
  }
  writeFileSync(join(dir, ABSENT_FILE), `${JSON.stringify(absent)}\n`);
}

// Invalidates both entry points, then waits until the edge serves the expected registry (or a 404 when there is none)
async function invalidateAndWait(deps: ReleaseS3Deps, expected: unknown, options: ReleaseS3Options): Promise<void> {
  await deps.edge.invalidate(LIVE_PATHS);
  const every = options.pollEveryMs ?? 2000;
  const tries = Math.max(1, Math.floor((options.pollForMs ?? 60_000) / every));
  for (let attempt = 1; attempt <= tries; attempt += 1) {
    const served = await deps.edge.fetch(`/${REGISTRY_KEY}`);
    const matches = expected === undefined ? served.status === 404 : served.status === 200 && isDeepStrictEqual(safeJson(served.body), expected);
    if (matches) {return;}
    if (attempt < tries) {await deps.sleep(every);}
  }
  throw new Error(`release-s3: the edge did not serve the released /${REGISTRY_KEY} within ${(options.pollForMs ?? 60_000) / 1000} s`);
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

async function restore(deps: ReleaseS3Deps, dir: string, options: ReleaseS3Options): Promise<string> {
  const absentFile = join(dir, ABSENT_FILE);
  if (!existsSync(absentFile)) {throw new Error(`release-s3: ${dir} is not a release snapshot (no ${ABSENT_FILE})`);}
  const absent: unknown = JSON.parse(readFileSync(absentFile, 'utf8'));
  if (!Array.isArray(absent)) {throw new Error(`release-s3: ${absentFile} is not a list`);}
  let registry: unknown;
  for (const [key, file] of Object.entries(SNAPSHOT_FILES)) {
    const path = join(dir, file);
    if (absent.includes(key)) {
      await deps.store.delete(key);
    } else if (existsSync(path)) {
      const body = readFileSync(path, 'utf8');
      await deps.store.put(key, body, key === REGISTRY_KEY ? REGISTRY_HEADERS : HOST_PAGE_HEADERS);
      if (key === REGISTRY_KEY) {registry = JSON.parse(body);}
    }
  }
  await invalidateAndWait(deps, registry, options);
  return `restored the live entry points from ${dir}`;
}

/**
 * Makes a release live (contract AWS 6.2): saves the pre-release snapshot, checks every target exists, copies the
 * host page when one is released, uploads registry.json, invalidates both entry points and waits for the edge.
 * `--restore` puts a snapshot back. Returns a line saying what went live.
 */
export async function releaseS3(deps: ReleaseS3Deps, input: ReleaseInput, options: ReleaseS3Options): Promise<string> {
  if (input.kind === 'restore') {return restore(deps, input.dir, options);}

  let registry: unknown;
  let hostVersion: string | undefined;
  if (input.kind === 'registry') {
    registry = suffixedRegistry(withAuth(input.registry, input.hostAuth), input.versionSuffix);
    hostVersion = `${input.hostVersion}-${input.versionSuffix}`;
  } else {
    const overrides = overridesSchema.safeParse(input.overrides);
    if (!overrides.success) {throw new Error('release-s3: --registry-override takes app ids (a-z, 0-9, -) and versions (0-9, A-Z, a-z, . + -)');}
    const liveText = await deps.store.get(REGISTRY_KEY);
    if (liveText === undefined) {throw new Error(`release-s3: there is no live ${REGISTRY_KEY} to roll back`);}
    registry = overriddenRegistry(JSON.parse(liveText), overrides.data);
    hostVersion = overrides.data[HOST_APP_ID];
  }

  await takeSnapshot(deps.store, options.snapshotDir);
  const hostPage = hostVersion === undefined ? undefined : `${HOST_APP_ID}/${hostVersion}/index.html`;
  const required = [...sameOriginManifests(registry), ...(hostPage === undefined ? [] : [hostPage])];
  const missing: string[] = [];
  for (const key of required) {if (!(await deps.store.exists(key))) {missing.push(key);}}
  if (missing.length > 0) {throw new Error(`release-s3: not in the bucket, nothing released: ${missing.join(', ')}`);}

  if (hostPage !== undefined) {await deps.store.copy(hostPage, HOST_PAGE_KEY, HOST_PAGE_HEADERS);}
  await deps.store.put(REGISTRY_KEY, `${JSON.stringify(registry, null, 2)}\n`, REGISTRY_HEADERS);
  await invalidateAndWait(deps, registry, options);
  return `released ${REGISTRY_KEY}${hostPage === undefined ? '' : ` and ${hostPage} as ${HOST_PAGE_KEY}`}`;
}
