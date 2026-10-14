import { generateFiles, joinPathFragments, offsetFromRoot, type Tree } from '@nx/devkit';
import { execSync } from 'node:child_process';
import { join } from 'node:path';
import type { CreateToolingProjectSchema } from './schema.d.ts';

const TOOL_DEPS = ['tools-lint', 'tools-test-unit'];

export async function createToolingProjectGenerator(tree: Tree, options: CreateToolingProjectSchema) {
  const segments = options.name.split('/');
  const projectRoot = joinPathFragments('tools', ...segments);
  const packageName = `tools-${segments.join('-')}`;

  if (tree.exists(joinPathFragments(projectRoot, 'package.json'))) {
    throw new Error(`${projectRoot} already exists`);
  }

  // ESM: __dirname doesn't exist; import.meta.dirname is Node 20.11+
  generateFiles(tree, join(import.meta.dirname, 'files'), projectRoot, {
    packageName,
    offset: offsetFromRoot(projectRoot),
    devDependencies: TOOL_DEPS.filter((dep) => dep !== packageName),
    description: options.description ?? '',
    tmpl: '',
  });

  return () => {
    if (!options.skipInstall) execSync('pnpm install', { stdio: 'inherit' });
  };
}
