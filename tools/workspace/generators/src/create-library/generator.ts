import { generateFiles, names, offsetFromRoot, type Tree } from '@nx/devkit';
import { join } from 'node:path';
import { FAMILY_LAYERS } from 'tools-lint/boundaries';
import { installCallback } from '../shared/install.ts';
import { libraryName, validateSegment } from '../shared/names.ts';
import { assertNewProject } from '../shared/paths.ts';
import { assertLayer, libraryTags } from '../shared/tags.ts';
import type { CreateLibrarySchema } from './schema.d.ts';

// Only these web layers render UI, so only they get a component, the design system, and functional tests (FR-016)
const COMPONENT_LAYERS: readonly string[] = ['feature', 'ui'];

// No value may appear in two naming dimensions (owner, 2026-10-27): a group is never a family or layer name
const TAKEN_GROUPS: readonly string[] = [...Object.keys(FAMILY_LAYERS), ...Object.values(FAMILY_LAYERS).flat()];

export async function createLibraryGenerator(tree: Tree, options: CreateLibrarySchema) {
  const { family, group, name, layer } = options;
  // Every check runs before the first write, so a refusal leaves the tree unchanged (FR-002)
  validateSegment(group, 'group');
  validateSegment(name, 'name');
  assertLayer(family, layer);
  if (TAKEN_GROUPS.includes(group)) {throw new Error(`Invalid group "${group}": ${group} is a family or layer name`);}
  if (family === 'web' && group === 'pages') {
    throw new Error('Invalid group "pages" for family web: libs/web/pages/ holds app pages (create-web-app)');
  }
  // scope:tooling belongs to tools/* (spec 009 critique R11-C11); scope:shared is the group shared, which is allowed
  if (group === 'tooling') {throw new Error('Invalid group "tooling": tooling is a reserved scope');}

  const projectRoot = `libs/${family}/${group}/${name}`;
  const packageName = libraryName(family, group, name);
  assertNewProject(tree, projectRoot, packageName);

  const component = family === 'web' && COMPONENT_LAYERS.includes(layer);
  const values = {
    name,
    packageName,
    constantName: names(packageName).constantName,
    className: names(name).className,
    component,
    offset: offsetFromRoot(projectRoot),
    tags: libraryTags(family, group, layer),
    tmpl: '',
  };
  const templates = join(import.meta.dirname, 'templates');
  generateFiles(tree, join(templates, 'base'), projectRoot, values);
  if (component) {generateFiles(tree, join(templates, 'web'), projectRoot, values);}

  return installCallback(options.skipInstall);
}
