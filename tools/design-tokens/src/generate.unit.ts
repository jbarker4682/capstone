import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CONTRAST } from './check-contrast.ts';
import { THEME_MODIFIER_MESSAGE } from './check.ts';
import { generate, type Generated } from './generate.ts';

const fixture = (name: string) => join(import.meta.dirname, '../fixtures', name);

const optionModule = (generated: Generated, key: string) => generated.options.find((option) => option.key === key)?.module ?? '';

describe('generate', () => {
  it('builds one scoped light/dark CSS module per option and one shared vars module', async () => {
    const generated = await generate(fixture('valid'));
    expect(generated.count).toBe(9);
    expect(generated.options.map(({ key }) => key)).toEqual(['a', 'b']);
    const a = optionModule(generated, 'a');
    expect(a).toContain('key: "a", label: "Option A"');
    expect(a).toContain(String.raw`[data-ds][data-ds-system=\"a\"], [data-ds][data-ds-system=\"a\"][data-ds-theme=\"light\"]`);
    expect(a).toContain(String.raw`@media (prefers-color-scheme: dark)`);
    expect(a).toContain(String.raw`[data-ds][data-ds-system=\"a\"][data-ds-theme=\"dark\"]`);
    expect(a).not.toContain(String.raw`data-ds-system=\"b\"`);
    expect(a).not.toContain(':root');
    expect(optionModule(generated, 'b')).toContain('key: "b", label: "Option B"');
    expect(generated.module).toContain("'theme.accent': 'var(--ds-theme-accent)',");
    expect(generated.module).not.toContain('tokensCss');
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

  it('shares only the tokens every option defines, keeping an option-only primitive in that option', async () => {
    const generated = await generate(fixture('own-primitives'));
    expect(generated.count).toBe(9);
    expect(generated.module).not.toContain('color.green.500');
    expect(optionModule(generated, 'b')).toContain('--ds-color-green-500:');
    expect(optionModule(generated, 'a')).not.toContain('--ds-color-green-500');
  });

  it('names the option, theme and pair below the contrast minimum, including a dark-only failure', async () => {
    const message = await generate(fixture('low-contrast')).then(
      () => '',
      (error: unknown) => (error instanceof Error ? error.message : String(error)),
    );
    expect(message).toContain('design-tokens: contrast below the WCAG AA minimum: a dark: theme.text on theme.surface');
    expect(message).not.toContain('a light:');
  });

  it('reports a missing resolver folder', async () => {
    await expect(generate(fixture('none'))).rejects.toThrow('design-tokens: no tokens/<option>/tokens.resolver.json found');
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

  it('reflects a changed token value in that option only', async () => {
    const base = join(dir, 'tokens/a/base.tokens.json');
    writeFileSync(base, readFileSync(base, 'utf8').replace('[0.043, 0.361, 0.678]', '[0.5, 0.25, 0.75]'));
    const generated = await generate(dir);
    expect(optionModule(generated, 'a')).toContain('--ds-color-blue-600: rgb(50% 25% 75%);');
    expect(optionModule(generated, 'b')).not.toContain('rgb(50% 25% 75%)');
  });

  it('emits aliases as references to the aliased variable', async () => {
    expect(optionModule(await generate(dir), 'a')).toContain('--ds-theme-accent: var(--ds-color-blue-600);');
  });

  it('requires the contrast pairs', async () => {
    rmSync(join(dir, CONTRAST));
    await expect(generate(dir)).rejects.toThrow(`design-tokens: ${CONTRAST} not found`);
  });

  it('rejects a contrast pair without a background', async () => {
    writeFileSync(join(dir, CONTRAST), JSON.stringify([{ foreground: 'theme.text' }]));
    await expect(generate(dir)).rejects.toThrow(`design-tokens: ${CONTRAST} must be a list of`);
  });

  it('replaces hand edits to the generated folder', () => {
    mkdirSync(join(dir, 'src/generated'), { recursive: true });
    writeFileSync(join(dir, 'src/generated/tokens.ts'), 'export const edited = true;\n');
    writeFileSync(join(dir, 'src/generated/stale.ts'), 'export const stale = true;\n');
    const bin = join(import.meta.dirname, '../bin/design-tokens.js');
    const result = spawnSync(process.execPath, [bin], { cwd: dir, encoding: 'utf8' });
    expect(result.status).toBe(0);
    expect(result.stdout.trim()).toBe('design-tokens: 9 tokens, options a, b, themes light, dark');
    const output = readFileSync(join(dir, 'src/generated/tokens.ts'), 'utf8');
    expect(output).not.toContain('edited');
    expect(output).toContain('export const vars = {');
    expect(existsSync(join(dir, 'src/generated/stale.ts'))).toBe(false);
    expect(readFileSync(join(dir, 'src/generated/systems/b.ts'), 'utf8')).toContain('export const option = {');
  });
});
