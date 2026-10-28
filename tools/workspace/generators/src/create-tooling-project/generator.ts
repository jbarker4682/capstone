import { generateFiles, joinPathFragments, offsetFromRoot, type Tree } from '@nx/devkit';
import { join } from 'node:path';
import { installCallback } from '../shared/install.ts';
import { toolName } from '../shared/names.ts';
import { assertNewProject } from '../shared/paths.ts';
import { toolTags } from '../shared/tags.ts';
import type { CreateToolingProjectSchema } from './schema.d.ts';

const TOOL_DEPS = ['tools-lint', 'tools-test-isolated'];

// Mirrors schema.json: Nx validates the schema only on the CLI path, not when the factory is called directly.
const NAME_PATTERN = /^[a-zA-Z](?!.*[-/]{2})(?!.*[-/]$)[a-zA-Z0-9/-]*$/;

export async function createToolingProjectGenerator(tree: Tree, options: CreateToolingProjectSchema) {
  if (!NAME_PATTERN.test(options.name)) {
    throw new Error(`Invalid name "${options.name}"`);
  }

  const segments = options.name.split('/');
  const projectRoot = joinPathFragments('tools', ...segments);
  const packageName = toolName(segments);
  assertNewProject(tree, projectRoot, packageName);

  // ESM: __dirname doesn't exist; import.meta.dirname is Node 20.11+
  generateFiles(tree, join(import.meta.dirname, 'files'), projectRoot, {
    packageName,
    offset: offsetFromRoot(projectRoot),
    devDependencies: TOOL_DEPS.filter((dep) => dep !== packageName),
    description: options.description ?? '',
    tags: toolTags(),
    tmpl: '',
  });

  return installCallback(options.skipInstall);
}
