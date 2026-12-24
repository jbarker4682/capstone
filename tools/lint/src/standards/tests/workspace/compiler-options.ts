import { join } from 'node:path';
import { workspaceRoot } from '@nx/devkit';
import ts from 'typescript';

// The condition workspace TypeScript resolves through (tsconfig.base.spec.json, tools-build)
export const SOURCE_CONDITION = '@capstone/source';

// The workspace's own compiler options, resolving workspace packages to their TypeScript source
export function workspaceCompilerOptions(): ts.CompilerOptions {
  const base = ts.readConfigFile(join(workspaceRoot, 'tsconfig.base.json'), ts.sys.readFile);
  const { options } = ts.convertCompilerOptionsFromJson(base.config.compilerOptions, workspaceRoot);
  return { ...options, customConditions: [SOURCE_CONDITION] };
}
