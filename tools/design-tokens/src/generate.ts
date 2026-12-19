import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build, defineConfig, parse } from '@terrazzo/parser';
import css from '@terrazzo/plugin-css';
import { checkContrast, readContrastPairs } from './check-contrast.ts';
import { checkThemes } from './check.ts';
import { renderOptionModule, renderTokensModule, variableName } from './module.ts';

export const TOKENS = 'tokens';
export const RESOLVER = 'tokens.resolver.json';
// Rewritten at runtime to one instance's `[data-ds="<id>"]`, so two bundles never share selectors
const SCOPE = '[data-ds]';

// Each option's variables apply only where its root names it, so one bundle can show two options at once
function permutations(option: string) {
  const scope = `${SCOPE}[data-ds-system="${option}"]`;
  return [
    {
      input: { theme: 'light' },
      prepare: (body: string) => `${scope}, ${scope}[data-ds-theme="light"] {\n  color-scheme: light;\n${body}\n}`,
    },
    {
      input: { theme: 'dark' },
      prepare: (body: string) =>
        `@media (prefers-color-scheme: dark) {\n  ${scope}:not([data-ds-theme]) {\n  color-scheme: dark;\n${body}\n}\n}\n` +
        `${scope}[data-ds-theme="dark"] {\n  color-scheme: dark;\n${body}\n}`,
    },
  ];
}

interface GeneratedOption {
  key: string;
  module: string;
}

export interface Generated {
  count: number;
  /** `src/generated/tokens.ts`: the variable map and token ID type every option shares. */
  module: string;
  /** One `src/generated/systems/<option>.ts` per option folder, sorted by key. */
  options: GeneratedOption[];
}

// Every folder under tokens/ that holds a resolver is one option; the folder name is its key
function optionKeys(cwd: string): string[] {
  const dir = join(cwd, TOKENS);
  if (!existsSync(dir)) {return [];}
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(join(dir, entry.name, RESOLVER)))
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b, 'en'));
}

// Components may use only what every option defines: a token one option lacks is left out of TokenId, so using it is
// a type error rather than a blank value in that option. Each option's own primitives stay in its own CSS
function sharedIds(idsByOption: readonly string[][]): string[] {
  const [first = [], ...rest] = idsByOption;
  return first.filter((id) => rest.every((ids) => ids.includes(id)));
}

async function parseOption(cwd: string, key: string) {
  const file = join(cwd, TOKENS, key, RESOLVER);
  const config = defineConfig(
    { plugins: [css({ filename: 'tokens.css', variableName: (token) => variableName(token.id), permutations: permutations(key) })] },
    { cwd: pathToFileURL(`${cwd}/`) },
  );
  const parsed = await parse([{ filename: pathToFileURL(file), src: readFileSync(file, 'utf8') }], { config });
  checkThemes(parsed.resolver);
  return { key, config, ...parsed };
}

export async function generate(cwd: string): Promise<Generated> {
  const keys = optionKeys(cwd);
  if (keys.length === 0) {throw new Error(`design-tokens: no ${TOKENS}/<option>/${RESOLVER} found`);}

  const parsed = [];
  for (const key of keys) {parsed.push(await parseOption(cwd, key));}

  const pairs = readContrastPairs(cwd);
  const options: GeneratedOption[] = [];
  for (const { key, config, tokens, sources, resolver } of parsed) {
    await checkContrast({ option: key, resolver, pairs, sources, cwd: pathToFileURL(`${cwd}/`) });
    // Built in memory: no .css file is ever written
    const { outputFiles } = await build(tokens, { sources, config, resolver });
    const output = outputFiles.find((entry) => entry.filename === 'tokens.css');
    if (!output) {throw new Error(`design-tokens: Terrazzo produced no CSS for ${key}`);}
    options.push({ key, module: renderOptionModule(key, resolver.source.name ?? key, String(output.contents)) });
  }

  const ids = sharedIds(parsed.map(({ tokens }) => Object.keys(tokens)));
  return { count: ids.length, module: renderTokensModule(ids), options };
}
