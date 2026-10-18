import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { THEME_MODIFIER_MESSAGE } from './check.ts';
import { generate } from './generate.ts';

const fixture = (name: string) => join(import.meta.dirname, '../fixtures', name);

describe('generate', () => {
  it('builds scoped light/dark CSS and typed vars from a valid resolver', async () => {
    const { count, module } = await generate(fixture('valid'));
    expect(count).toBe(9);
    expect(module).toContain(String.raw`[data-ds], [data-ds][data-ds-theme=\"light\"]`);
    expect(module).toContain(String.raw`@media (prefers-color-scheme: dark)`);
    expect(module).toContain(String.raw`[data-ds][data-ds-theme=\"dark\"]`);
    expect(module).toContain("'theme.accent': 'var(--ds-theme-accent)',");
    expect(module).not.toContain(':root');
  });

  it('names tokens missing from a theme', async () => {
    await expect(generate(fixture('missing-theme'))).rejects.toThrow('design-tokens: missing from a theme: theme.text (dark)');
  });

  it('names a broken alias', async () => {
    await expect(generate(fixture('broken-alias'))).rejects.toThrow('Could not resolve alias {color.blue.999}');
  });

  it('requires a theme modifier with light and dark', async () => {
    await expect(generate(fixture('no-theme'))).rejects.toThrow(THEME_MODIFIER_MESSAGE);
  });

  it('reports a missing resolver file', async () => {
    await expect(generate(fixture('none'))).rejects.toThrow('design-tokens: tokens/tokens.resolver.json not found');
  });
});

describe('generate from edited sources', () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'design-tokens-'));
    cpSync(fixture('valid'), dir, { recursive: true });
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it('reflects a changed token value', async () => {
    const base = join(dir, 'tokens/base.tokens.json');
    writeFileSync(base, readFileSync(base, 'utf8').replace('[0.043, 0.361, 0.678]', '[0.5, 0.25, 0.75]'));
    const { module } = await generate(dir);
    expect(module).toContain('--ds-color-blue-600: rgb(50% 25% 75%);');
  });

  it('emits aliases as references to the aliased variable', async () => {
    const { module } = await generate(dir);
    expect(module).toContain('--ds-theme-accent: var(--ds-color-blue-600);');
  });

  it('replaces hand edits to the generated module', () => {
    mkdirSync(join(dir, 'src/generated'), { recursive: true });
    writeFileSync(join(dir, 'src/generated/tokens.ts'), 'export const edited = true;\n');
    const bin = join(import.meta.dirname, '../bin/design-tokens.js');
    const result = spawnSync(process.execPath, [bin], { cwd: dir, encoding: 'utf8' });
    expect(result.status).toBe(0);
    expect(result.stdout.trim()).toBe('design-tokens: 9 tokens, themes light, dark');
    const output = readFileSync(join(dir, 'src/generated/tokens.ts'), 'utf8');
    expect(output).not.toContain('edited');
    expect(output).toContain('export const vars = {');
  });
});
