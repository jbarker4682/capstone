import { generateFiles, offsetFromRoot, type Tree } from '@nx/devkit';
import { join } from 'node:path';
import { installCallback } from '../shared/install.ts';
import { platformAppName, platformE2eName, validateAppName } from '../shared/names.ts';
import { assertNewProject } from '../shared/paths.ts';
import { e2eTags, platformAppTags } from '../shared/tags.ts';
import type { CreatePlatformAppSchema } from './schema.d.ts';

export async function createPlatformAppGenerator(tree: Tree, options: CreatePlatformAppSchema) {
  const { name } = options;
  validateAppName(name);
  const appRoot = `apps/platform/${name}/app`;
  const e2eRoot = `apps/platform/${name}/e2e`;
  const appName = platformAppName(name);
  const e2eName = platformE2eName(name);

  // Every check runs before the first write, so a refusal leaves the tree unchanged (FR-002)
  assertNewProject(tree, appRoot, appName);
  if (options.e2e) {assertNewProject(tree, e2eRoot, e2eName);}

  const values = { name, appName, e2eName, appRoot, tmpl: '' };
  const templates = join(import.meta.dirname, 'templates');
  generateFiles(tree, join(templates, 'app'), appRoot, {
    ...values,
    offset: offsetFromRoot(appRoot),
    tags: platformAppTags(name),
  });
  if (options.e2e) {
    generateFiles(tree, join(templates, 'e2e'), e2eRoot, {
      ...values,
      offset: offsetFromRoot(e2eRoot),
      tags: e2eTags(name),
    });
  }

  return installCallback(options.skipInstall);
}
