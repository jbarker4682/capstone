import type { Rule } from 'eslint';
import { UPPER_CASE_NAME } from '../constants.ts';
import { isNode } from '../functions/is-node.ts';
import { topLevelDeclarations } from '../functions/top-level-declarations.ts';

const STATIC_CONSTRUCTORS = new Set(['Map', 'Set', 'RegExp']);

function isObjectFreeze(callee: unknown): boolean {
  return (
    isNode(callee, 'MemberExpression') &&
    !callee.computed &&
    isNode(callee.object, 'Identifier') &&
    callee.object.name === 'Object' &&
    isNode(callee.property, 'Identifier') &&
    callee.property.name === 'freeze'
  );
}

// A static value (spec 016 contracts/enforcement-matrix.md section 3.1): a literal, a template without calls, an object
// or array literal (also under `as const` or `satisfies`), new Map, Set or RegExp, or Object.freeze(...). Functions,
// classes and every other call (components, contexts, hooks, factories) are not
function isStaticValue(init: unknown): boolean {
  if (isNode(init, 'TSAsExpression') || isNode(init, 'TSSatisfiesExpression')) {
    return isStaticValue(init.expression);
  }
  if (isNode(init, 'TemplateLiteral')) {
    return !init.expressions.some((expression) => expression.type === 'CallExpression');
  }
  if (isNode(init, 'NewExpression')) {
    return isNode(init.callee, 'Identifier') && STATIC_CONSTRUCTORS.has(init.callee.name);
  }
  if (isNode(init, 'CallExpression')) {
    return isObjectFreeze(init.callee);
  }
  return isNode(init, 'Literal') || isNode(init, 'ObjectExpression') || isNode(init, 'ArrayExpression');
}

export const UPPER_CASE_CONSTANTS: Rule.RuleModule = {
  meta: {
    type: 'suggestion',
    docs: { description: 'Module-level constants that hold a static value are named UPPER_CASE' },
    schema: [],
    messages: {
      upperCase: "'{{name}}' holds a static value, so it is named UPPER_CASE (standing rules, Pillar 6).",
    },
  },
  create(context) {
    return {
      Program(program) {
        for (const declaration of topLevelDeclarations(program)) {
          if (declaration.kind !== 'const') {
            continue;
          }
          for (const declarator of declaration.declarations) {
            const { id } = declarator;
            if (id.type === 'Identifier' && isStaticValue(declarator.init) && !UPPER_CASE_NAME.test(id.name)) {
              context.report({ node: id, messageId: 'upperCase', data: { name: id.name } });
            }
          }
        }
      },
    };
  },
};
