import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  assertLayer,
  e2eTags,
  libraryTags,
  packageTags,
  pageTags,
  platformAppTags,
  toolTags,
  webAppTags,
} from './tags.ts';

describe('assertLayer (tools-lint/boundaries table)', () => {
  it.each([
    ['web', 'feature'],
    ['web', 'util'],
    ['platform', 'adapters'],
    ['runtime-agnostic', 'contracts'],
  ])('accepts %s %s', (family, layer) => {
    expect(() => assertLayer(family, layer)).not.toThrow();
  });

  it('rejects a layer the family lacks, listing the allowed layers', () => {
    expect(() => assertLayer('web', 'domain')).toThrow(
      'Invalid layer "domain" for family web: use one of feature, ui, data-access, util',
    );
  });

  it('rejects page: pages are not a library layer', () => {
    expect(() => assertLayer('web', 'page')).toThrow('Invalid layer "page"');
  });

  it('rejects an unknown family, listing the families', () => {
    expect(() => assertLayer('mobile', 'ui')).toThrow('Invalid family "mobile": use one of web, platform, runtime-agnostic');
  });
});

describe('tags per kind (research R2)', () => {
  it('tags apps, pages, e2e projects, packages, and tools', () => {
    expect(webAppTags('chat')).toEqual(['scope:chat', 'type:app', 'runtime:browser']);
    expect(pageTags('chat')).toEqual(['scope:chat', 'type:page', 'runtime:browser']);
    expect(e2eTags('chat')).toEqual(['scope:chat', 'type:e2e', 'runtime:node']);
    expect(platformAppTags('chat')).toEqual(['scope:chat', 'type:app', 'runtime:node']);
    expect(packageTags('agnostic')).toEqual(['scope:shared', 'type:package', 'runtime:agnostic']);
    expect(toolTags()).toEqual(['scope:tooling', 'type:tool', 'runtime:node']);
  });

  it('tags a library with its group scope, layer, and family runtime', () => {
    expect(libraryTags('web', 'chat', 'feature')).toEqual(['scope:chat', 'type:feature', 'runtime:browser']);
    expect(libraryTags('platform', 'shared', 'util')).toEqual(['scope:shared', 'type:util', 'runtime:node']);
    expect(libraryTags('runtime-agnostic', 'chat', 'contracts')).toEqual(['scope:chat', 'type:contracts', 'runtime:agnostic']);
  });
});

describe('tools-lint/boundaries', () => {
  // The generators load it at run time, so it must not pull in ESLint or anything else.
  it('is a data module with no imports', () => {
    const source = readFileSync(fileURLToPath(import.meta.resolve('tools-lint/boundaries')), 'utf-8');
    expect(source).not.toMatch(/^\s*import\s/m);
  });
});
