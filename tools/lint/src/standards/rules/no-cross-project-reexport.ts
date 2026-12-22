import type { Rule } from 'eslint';
import { PROJECTS_SCHEMA } from '../constants.ts';
import { isNode } from '../functions/is-node.ts';
import { isWorkspaceSpecifier } from '../functions/is-workspace-specifier.ts';
import { projectPath } from '../functions/project-path.ts';
import { projectsOption } from '../functions/projects-option.ts';

// The one generator-entry exception (spec 016 contracts/enforcement-matrix.md section 3.2, item 3): tools-schema loads
// each domain library's own src/schema/index.ts (tools/schema/src/load-schema.ts:9) and reads the shared helper
// exports from it, and a tool never depends on a library, so the domain entry re-exports them
const SCHEMA_INDEX = '/src/schema/index.ts';
const SCHEMA_HELPERS = 'platform-shared-iam-data/schema';

export const NO_CROSS_PROJECT_REEXPORT: Rule.RuleModule = {
  meta: {
    type: 'problem',
    docs: { description: 'A project never re-exports another workspace project' },
    schema: PROJECTS_SCHEMA,
    messages: {
      reexport:
        "Re-exports '{{specifier}}', another workspace project: consumers import it from its home project (standing rules, Home project & Entry point).",
    },
  },
  create(context) {
    const projects = projectsOption(context);
    const isSchemaEntry = projectPath(context).endsWith(SCHEMA_INDEX);

    function check(node: Rule.Node, source: unknown): void {
      if (!isNode(source, 'Literal') || typeof source.value !== 'string') {
        return;
      }
      const specifier = source.value;
      if (!isWorkspaceSpecifier(specifier, projects) || (isSchemaEntry && specifier === SCHEMA_HELPERS)) {
        return;
      }
      context.report({ node, messageId: 'reexport', data: { specifier } });
    }

    return {
      ExportNamedDeclaration(node) {
        check(node, node.source);
      },
      ExportAllDeclaration(node) {
        check(node, node.source);
      },
    };
  },
};
