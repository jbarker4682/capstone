import { existsSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { contentTypeOf, IMMUTABLE, type CdnStore } from './cdn-store.ts';
import { appId } from './paths.ts';
import { publish } from './publish.ts';

/** The host app's id: its rendered page is published as `host-app/<version>/index.html`. */
export const HOST_APP_ID = 'host-app';

export interface PublishProject {
  /** The project folder (package.json; page/index.html for the host). */
  readonly projectDir: string;
  /** Its build output. */
  readonly buildDir: string;
}

export interface PublishS3Options {
  readonly projects: readonly PublishProject[];
  /** Appended to each package version: `<version>-<suffix>` (`git-<sha>`, critique R1-C34). */
  readonly versionSuffix: string;
  /** Overwrite a version that is already in the bucket; refused by default (R1-C7). */
  readonly allowExisting: boolean;
  /** A scratch folder under dist/tools/deploy/ for the staged copies; emptied first. */
  readonly stagingDir: string;
}

interface Staged {
  readonly id: string;
  readonly version: string;
  /** Files as S3 keys and their local paths. */
  readonly files: readonly { key: string; path: string }[];
  /** The key whose presence means this version is already published. */
  readonly marker: string;
}

function filesUnder(dir: string): string[] {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(dir, join(entry.parentPath, entry.name)).split(sep).join('/'))
    .sort();
}

function versionOf(projectDir: string): { id: string; version: string } {
  const manifest: unknown = JSON.parse(readFileSync(join(projectDir, 'package.json'), 'utf8'));
  if (typeof manifest !== 'object' || manifest === null || !('name' in manifest) || !('version' in manifest)) {
    throw new Error(`publish-s3: ${projectDir}/package.json has no name or version`);
  }
  return { id: appId(String(manifest.name)), version: String(manifest.version) };
}

// The local publish() lays out the CDN folder; the host's page lands in <staging>/capstone/index.html, which is
// published under the host's own version instead, so only release-s3 writes the live page (critique R2-C17)
function stage(project: PublishProject, versionSuffix: string, stagingDir: string): Staged {
  const { id, version: packageVersion } = versionOf(project.projectDir);
  const version = `${packageVersion}-${versionSuffix}`;
  const host = id === HOST_APP_ID;
  const target = publish({ projectDir: project.projectDir, buildDir: project.buildDir, cdn: stagingDir, version, host });
  const files = filesUnder(target).map((file) => ({ key: `${id}/${version}/${file}`, path: join(target, file) }));
  if (host) {files.push({ key: `${id}/${version}/index.html`, path: join(stagingDir, 'capstone', 'index.html') });}
  const manifest = `${id}/${version}/mf-manifest.json`;
  const marker = files.some((file) => file.key === manifest) ? manifest : `${id}/${version}/index.html`;
  return { id, version, files, marker };
}

/**
 * Uploads each project's build to its immutable `<app-id>/<version>-<suffix>/` prefix (contract AWS 6.1). Every
 * version is checked before any upload, and no key outside a version prefix is written: the live entry points
 * belong to release-s3. Returns one line per published version.
 */
export async function publishS3(store: CdnStore, options: PublishS3Options): Promise<string[]> {
  rmSync(options.stagingDir, { recursive: true, force: true });
  const staged = options.projects.map((project) => {
    if (!existsSync(project.buildDir)) {throw new Error(`publish-s3: no build output at ${project.buildDir}; run build first`);}
    return stage(project, options.versionSuffix, options.stagingDir);
  });
  if (!options.allowExisting) {
    for (const version of staged) {
      if (await store.exists(version.marker)) {
        throw new Error(`publish-s3: ${version.id}/${version.version}/ is already in the bucket; versions are immutable (pass --allow-existing to overwrite)`);
      }
    }
  }
  for (const version of staged) {
    for (const file of version.files) {
      await store.put(file.key, readFileSync(file.path), { cacheControl: IMMUTABLE, contentType: contentTypeOf(file.key) });
    }
  }
  return staged.map((version) => `published ${version.id}/${version.version}/ (${version.files.length} files)`);
}
