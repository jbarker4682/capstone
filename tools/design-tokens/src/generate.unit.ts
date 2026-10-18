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
