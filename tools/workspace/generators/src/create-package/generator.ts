import { generateFiles, names, offsetFromRoot, readJson, type Tree } from '@nx/devkit';
import { join } from 'node:path';
import { installCallback } from '../shared/install.ts';
import { packageName, validateSegment } from '../shared/names.ts';
import { assertNewProject } from '../shared/paths.ts';
import { packageTags, type Runtime } from '../shared/tags.ts';
import type { CreatePackageSchema } from './schema.d.ts';

const RUNTIMES: readonly Runtime[] = ['agnostic', 'node', 'browser'];

interface RootManifest {
  author?: string | { name?: string };
  repository?: { type?: string; url?: string };
}

// The workspace root's package.json is the one place the owner and repository are written (spec 009 Phase 7, D1)
function rootMetadata(tree: Tree): { owner: string; repository: { type: string; url: string } } {
  const root = readJson<RootManifest>(tree, 'package.json');
  const author = typeof root.author === 'string' ? root.author : root.author?.name;
  const owner = author?.replace(/\s*[<(].*$/, '').trim();
  const { type, url } = root.repository ?? {};
  if (!owner || !type || !url) {
    throw new Error('package.json at the workspace root needs author and repository (type, url) for a package');
  }
  return { owner, repository: { type, url } };
}

export async function createPackageGenerator(tree: Tree, options: CreatePackageSchema) {
  const { name, description } = options;
  const runtime = options.runtime ?? 'agnostic';
  validateSegment(name, 'name');
  if (!RUNTIMES.includes(runtime)) {
    throw new Error(`Invalid runtime "${runtime}": use one of ${RUNTIMES.join(', ')}`);
  }
  if (description.trim() === '') {throw new Error('A package needs a description');}
  const projectRoot = `packages/${name}`;
  const pkg = packageName(name);

  // Every check runs before the first write, so a refusal leaves the tree unchanged (FR-002)
  assertNewProject(tree, projectRoot, pkg);
  const { owner, repository } = rootMetadata(tree);

  generateFiles(tree, join(import.meta.dirname, 'templates', 'package'), projectRoot, {
    name,
    description,
    runtime,
    packageName: pkg,
    constantName: names(name).constantName,
    reportName: name,
    owner,
    year: new Date().getFullYear(),
    repository: { ...repository, directory: projectRoot },
    tags: packageTags(runtime),
    offset: offsetFromRoot(projectRoot),
    tmpl: '',
  });

  return installCallback(options.skipInstall);
}
