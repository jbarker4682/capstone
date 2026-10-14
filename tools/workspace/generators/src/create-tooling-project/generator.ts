import { generateFiles, joinPathFragments, writeJson, type Tree } from '@nx/devkit';
import { execSync } from 'node:child_process';
import path from 'node:path';

interface ToolGeneratorSchema {
  name: string;
  description?: string;
  skipInstall?: boolean;
}

const TOOL_DEPS = ['tools-lint', 'tools-test-unit', 'tools-tsconfig'];

export default async function toolGenerator(tree: Tree, options: ToolGeneratorSchema) {
  const segments = options.name.split('/');
  const projectRoot = joinPathFragments('tools', ...segments);
  const packageName = `tools-${segments.join('-')}`;

  if (tree.exists(joinPathFragments(projectRoot, 'package.json'))) {
    throw new Error(`${projectRoot} already exists`);
  }

  writeJson(tree, joinPathFragments(projectRoot, 'package.json'), {
    name: packageName,
    version: '0.0.0',
    private: true,
    ...(options.description && { description: options.description }),
    type: 'module',
    exports: { '.': './src/index.ts' },
    scripts: {
      lint: 'eslint .',
      'test:unit': 'vitest run --passWithNoTests',
      typecheck: 'tsc -p tsconfig.json && tsc -p tsconfig.spec.json',
    },
    dependencies: {},
    devDependencies: Object.fromEntries(
      TOOL_DEPS.filter((d) => d !== packageName).map((d) => [d, 'workspace:*']),
    ),
  });

  // ESM: __dirname doesn't exist; import.meta.dirname is Node 20.11+
  generateFiles(tree, path.join(import.meta.dirname, 'files'), projectRoot, { packageName });

  return () => {
    if (!options.skipInstall) execSync('pnpm install', { stdio: 'inherit' });
  };
}