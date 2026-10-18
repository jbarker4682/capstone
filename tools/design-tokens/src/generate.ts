import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build, defineConfig, parse } from '@terrazzo/parser';
import css from '@terrazzo/plugin-css';
import { checkThemes } from './check.ts';
import { renderModule, variableName } from './module.ts';

export const RESOLVER = 'tokens/tokens.resolver.json';
// Rewritten at runtime to one instance's `[data-ds="<id>"]`, so two bundles never share selectors
const SCOPE = '[data-ds]';

const permutations = [
  {
    input: { theme: 'light' },
    prepare: (body: string) => `${SCOPE}, ${SCOPE}[data-ds-theme="light"] {\n  color-scheme: light;\n${body}\n}`,
  },
  {
    input: { theme: 'dark' },
    prepare: (body: string) =>
      `@media (prefers-color-scheme: dark) {\n  ${SCOPE}:not([data-ds-theme]) {\n  color-scheme: dark;\n${body}\n}\n}\n` +
      `${SCOPE}[data-ds-theme="dark"] {\n  color-scheme: dark;\n${body}\n}`,
  },
];

export interface Generated {
  count: number;
  module: string;
}

export async function generate(cwd: string): Promise<Generated> {
  const file = join(cwd, RESOLVER);
  if (!existsSync(file)) throw new Error(`design-tokens: ${RESOLVER} not found`);

  const config = defineConfig(
    { plugins: [css({ filename: 'tokens.css', variableName: (token) => variableName(token.id), permutations })] },
    { cwd: pathToFileURL(`${cwd}/`) },
  );
  const { tokens, sources, resolver } = await parse([{ filename: pathToFileURL(file), src: readFileSync(file, 'utf8') }], {
    config,
  });
  checkThemes(resolver);
  // Built in memory: no .css file is ever written
  const { outputFiles } = await build(tokens, { sources, config, resolver });
  const output = outputFiles.find((entry) => entry.filename === 'tokens.css');
  if (!output) throw new Error('design-tokens: Terrazzo produced no CSS');
  const ids = Object.keys(tokens);
  return { count: ids.length, module: renderModule(String(output.contents), ids) };
}
