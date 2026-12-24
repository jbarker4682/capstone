import { generateFiles, names, offsetFromRoot, readJson, type Tree, writeJson } from '@nx/devkit';
import { parseRegistry, type RemoteRegistration } from 'federation-core';
import { join } from 'node:path';
import { installCallback } from '../shared/install.ts';
import { pageName, titleCase, validateAppName, webAppName, webE2eName } from '../shared/names.ts';
import { assertNewProject } from '../shared/paths.ts';
import { e2eTags, pageTags, webAppTags } from '../shared/tags.ts';
import type { CreateWebAppSchema } from './schema.d.ts';

export const HOST_REGISTRY = 'apps/web/ui/host/app/registry/local.json';

interface RegistryDocument {
  entries: RemoteRegistration[];
}

// The host's own validator, so the generator refuses exactly the duplicate ids and overlapping paths the host would
function registryWith(tree: Tree, entry: RemoteRegistration): RegistryDocument {
  const registry = readJson<RegistryDocument>(tree, HOST_REGISTRY);
  const updated = { ...registry, entries: [...registry.entries, entry] };
  try {
    parseRegistry(updated);
  } catch (error) {
    throw new Error(`${HOST_REGISTRY}: ${error instanceof Error ? error.message : String(error)}`, { cause: error });
  }
  return updated;
}

export async function createWebAppGenerator(tree: Tree, options: CreateWebAppSchema) {
  const { name } = options;
  validateAppName(name);
  const title = options.title ?? titleCase(name);
  const appRoot = `apps/web/ui/${name}/app`;
  const pageRoot = `libs/web/pages/${name}`;
  const e2eRoot = `apps/web/ui/${name}/e2e`;
  const appName = webAppName(name);

  // Every check runs before the first write, so a refusal leaves the tree unchanged (FR-002)
  assertNewProject(tree, appRoot, appName);
  assertNewProject(tree, pageRoot, pageName(name));
  if (options.e2e) {assertNewProject(tree, e2eRoot, webE2eName(name));}
  const registry = registryWith(tree, {
    id: name,
    name: title,
    path: `/capstone/${name}`,
    location: `/${appName}/0.0.1/`,
  });

  const values = {
    name,
    title,
    className: names(name).className,
    appName,
    pageName: pageName(name),
    e2eName: webE2eName(name),
    tmpl: '',
  };
  const templates = join(import.meta.dirname, 'templates');
  generateFiles(tree, join(templates, 'app'), appRoot, {
    ...values,
    offset: offsetFromRoot(appRoot),
    tags: webAppTags(name),
  });
  generateFiles(tree, join(templates, 'page'), pageRoot, {
    ...values,
    offset: offsetFromRoot(pageRoot),
    tags: pageTags(name),
  });
  if (options.e2e) {
    generateFiles(tree, join(templates, 'e2e'), e2eRoot, {
      ...values,
      offset: offsetFromRoot(e2eRoot),
      tags: e2eTags(name),
    });
  }
  writeJson(tree, HOST_REGISTRY, registry);

  return installCallback(options.skipInstall);
}
