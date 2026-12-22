import type { AST, Rule } from 'eslint';
import { PROJECTS_SCHEMA } from '../constants.ts';
import { isNode } from '../functions/is-node.ts';
import { isRelativeSpecifier } from '../functions/is-relative-specifier.ts';
import { isWorkspaceSpecifier } from '../functions/is-workspace-specifier.ts';
import { projectsOption } from '../functions/projects-option.ts';

// Generated option modules may be imported under a local name (`option as capstone`), spec 016
// contracts/enforcement-matrix.md section 3.3
const GENERATED_FOLDER = /\/generated\//;

// The name an import or export specifier carries: an identifier, or a string such as `export { x as 'a-b' }`
function moduleExportName(node: unknown): string | undefined {
  if (isNode(node, 'Identifier')) {
    return node.name;
  }
  return isNode(node, 'Literal') && typeof node.value === 'string' ? node.value : undefined;
}

function sourceSpecifier(source: unknown): string | undefined {
  return isNode(source, 'Literal') && typeof source.value === 'string' ? source.value : undefined;
}

export const NO_REFACTOR_ALIAS: Rule.RuleModule = {
  meta: {
    type: 'problem',
    docs: { description: 'No second name for an existing type or workspace symbol' },
    schema: PROJECTS_SCHEMA,
    messages: {
      typeAlias: "'{{name}}' is a second name for '{{target}}': use '{{target}}' itself (standing rules, Refactor alias).",
      rename:
        "'{{from}}' is renamed to '{{to}}': update the references to the symbol's own name instead (standing rules, Refactor alias).",
    },
  },
  create(context) {
    const projects = projectsOption(context);
    const isOwnOrWorkspace = (specifier: string): boolean =>
      isRelativeSpecifier(specifier) || isWorkspaceSpecifier(specifier, projects);

    function checkRename(loc: AST.SourceLocation | null | undefined, from: string | undefined, to: string | undefined): void {
      if (loc && from !== undefined && to !== undefined && from !== to) {
        context.report({ loc, messageId: 'rename', data: { from, to } });
      }
    }

    return {
      TSTypeAliasDeclaration(node: unknown) {
        if (!isNode(node, 'TSTypeAliasDeclaration')) {
          return;
        }
        const target = node.typeAnnotation;
        if (isNode(target, 'TSTypeReference') && target.typeArguments === undefined) {
          const [start, end] = target.range;
          const data = { name: node.id.name, target: context.sourceCode.text.slice(start, end) };
          context.report({ loc: node.id.loc, messageId: 'typeAlias', data });
        }
      },
      ExportNamedDeclaration(node) {
        const specifier = sourceSpecifier(node.source);
        if (specifier !== undefined && !isOwnOrWorkspace(specifier)) {
          return;
        }
        for (const exported of node.specifiers) {
          checkRename(exported.loc, moduleExportName(exported.local), moduleExportName(exported.exported));
        }
      },
      ImportDeclaration(node) {
        const specifier = sourceSpecifier(node.source);
        if (specifier === undefined || !isOwnOrWorkspace(specifier) || GENERATED_FOLDER.test(specifier)) {
          return;
        }
        for (const imported of node.specifiers) {
          if (imported.type === 'ImportSpecifier') {
            checkRename(imported.loc, moduleExportName(imported.imported), imported.local.name);
          }
        }
      },
    };
  },
};
