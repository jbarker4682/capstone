import { posix } from 'node:path';
import type { AST, Rule } from 'eslint';
import { COMPOSITION_FILE, TEST_FILE_SUFFIXES, UPPER_CASE_NAME } from '../constants.ts';
import { isNode } from '../functions/is-node.ts';
import { isRelativeSpecifier } from '../functions/is-relative-specifier.ts';
import { projectPath } from '../functions/project-path.ts';

// Spec 016 contracts/enforcement-matrix.md section 3.7, with the phase 5 plan's C6 additions (the vendors folder, the
// Vendor selector and *-cli.ts composition modules), and the pre-PR review's auth option kind. A concrete option lives
// in a sub-folder of an option-kind folder; a role folder there (vendors/functions/) holds generic code shared by the
// options, so it is not an option.
const OPTION_FOLDER = /\/(providers|accounts|sources|vendors|auth)\/(?!(functions|tests|mocks|components|containers|hooks|errors|zod-schemas)\/)[^/]+\//;
const CONCRETE_FOLDER = /\/generated\/systems\//;
const SELECTOR = /(Provider|Source|Strategy|Harness|Vendor|AI_PROVIDER|SECRET_SOURCE)/i;
const COMPARISONS = new Set(['===', '!==']);

function isInOption(path: string): boolean {
  return OPTION_FOLDER.test(path) || CONCRETE_FOLDER.test(path);
}

// The target of a relative import, as a project path; a folder import (no extension) is tested as a folder
function importTarget(path: string, specifier: string): string {
  const target = posix.join(posix.dirname(path), specifier);
  return posix.extname(target) === '' ? `${target}/` : target;
}

// The module a test file tests, by the tests-beside-their-files layout: src/foo/tests/bar.unit.ts tests src/foo/bar.ts
const TEST_FILE = new RegExp(String.raw`\/tests\/([^/]+)\.(${TEST_FILE_SUFFIXES})(\.tsx?)$`);

// A composition module, or a test of one: concrete data belongs in tests of the composition module that binds it
// (standing rules, agnostic-tests-generated-data)
function isComposition(path: string): boolean {
  return COMPOSITION_FILE.test(path.replace(TEST_FILE, '/$1$3'));
}

// `Record<...>`, or `Readonly<Record<...>>`
function isRecordType(node: unknown): boolean {
  if (!isNode(node, 'TSTypeReference') || !isNode(node.typeName, 'Identifier')) {
    return false;
  }
  if (node.typeName.name === 'Record') {
    return true;
  }
  const { typeArguments } = node;
  return node.typeName.name === 'Readonly' && isNode(typeArguments, 'TSTypeParameterInstantiation') && isRecordType(typeArguments.params[0]);
}

// An option registry: an UPPER_CASE object literal, `as const` or not, that `satisfies Record<...>` or
// `Readonly<Record<...>>` (standing rules, Option registry)
function declaresRegistry(program: AST.Program): boolean {
  return program.body.some((statement) => {
    const declaration = statement.type === 'ExportNamedDeclaration' ? statement.declaration : statement;
    if (declaration?.type !== 'VariableDeclaration') {
      return false;
    }
    return declaration.declarations.some(({ id, init }) => {
      const value: unknown = init;
      if (id.type !== 'Identifier' || !UPPER_CASE_NAME.test(id.name) || !isNode(value, 'TSSatisfiesExpression')) {
        return false;
      }
      const { expression } = value;
      const object = isNode(expression, 'TSAsExpression') ? expression.expression : expression;
      return isNode(object, 'ObjectExpression') && isRecordType(value.typeAnnotation);
    });
  });
}

// The selector a comparison reads: a name like `provider`, `settings.AI_PROVIDER` or `env['SECRET_SOURCE']`
function selectorName(node: unknown): string | undefined {
  if (isNode(node, 'Identifier')) {
    return SELECTOR.test(node.name) ? node.name : undefined;
  }
  if (!isNode(node, 'MemberExpression')) {
    return undefined;
  }
  const { property } = node;
  if (isNode(property, 'Identifier') && !node.computed) {
    return SELECTOR.test(property.name) ? property.name : undefined;
  }
  const key = stringLiteral(property);
  return key !== undefined && SELECTOR.test(key) ? key : undefined;
}

function stringLiteral(node: unknown): string | undefined {
  return isNode(node, 'Literal') && typeof node.value === 'string' ? node.value : undefined;
}

export const NO_OPTION_BRANCHING: Rule.RuleModule = {
  meta: {
    type: 'problem',
    docs: { description: 'Generic code never imports a concrete option or branches on an option name' },
    schema: [],
    messages: {
      branch: "Generic code compares '{{name}}' to the option name '{{value}}': inject the option instead (ADR 0081).",
      optionImport: "Generic code imports the concrete option '{{specifier}}': only a composition module may (ADR 0081).",
    },
  },
  create(context) {
    const path = projectPath(context);
    let isGeneric = path.startsWith('/src/') && !isInOption(path) && !isComposition(path);

    function checkComparison(node: Rule.Node, selector: unknown, other: unknown): void {
      const name = selectorName(selector);
      const value = stringLiteral(other);
      if (name !== undefined && value !== undefined) {
        context.report({ node, messageId: 'branch', data: { name, value } });
      }
    }

    return {
      Program(program) {
        isGeneric &&= !declaresRegistry(program);
      },
      ImportDeclaration(node) {
        const specifier = node.source.value;
        if (isGeneric && typeof specifier === 'string' && isRelativeSpecifier(specifier) && isInOption(importTarget(path, specifier))) {
          context.report({ node, messageId: 'optionImport', data: { specifier } });
        }
      },
      BinaryExpression(node) {
        if (isGeneric && COMPARISONS.has(node.operator)) {
          checkComparison(node, node.left, node.right);
          checkComparison(node, node.right, node.left);
        }
      },
      SwitchStatement(node) {
        if (!isGeneric) {
          return;
        }
        for (const switchCase of node.cases) {
          checkComparison(node, node.discriminant, switchCase.test);
        }
      },
    };
  },
};
