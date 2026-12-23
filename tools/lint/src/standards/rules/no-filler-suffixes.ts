import type { AST, Rule } from 'eslint';
import { UPPER_CASE_NAME } from '../constants.ts';
import { isNode } from '../functions/is-node.ts';
import { topLevelDeclarations } from '../functions/top-level-declarations.ts';

// The filler suffixes and the Model exceptions of spec 016 contracts/enforcement-matrix.md section 3.4; *Item is not
// filler (D1), and prefixes, file names and project names are not judged
const FILLER_SUFFIX = /(Entry|Data|Info|Helper|Manager|Util|Spec|Parts)$/;
// A filler word alone is filler too (`PARTS`, as `Parts` is): spec 016 phase 6 recall, Wave 2 BOM N3
const UPPER_FILLER_SUFFIX = /(^|_)(ENTRY|DATA|INFO|HELPER|MANAGER|UTIL|SPEC|PARTS)$/;
const MODEL_SUFFIX = /Model$/;
const LANGUAGE_MODEL_SUFFIX = /LanguageModel$/;
const UPPER_MODEL_SUFFIX = /(^|_)MODEL$/;
const UPPER_LANGUAGE_MODEL_SUFFIX = /(^|_)LANGUAGE_MODEL$/;
// The setting ADR 0088 names
const AI_MODEL_SETTING = 'AI_MODEL';
const COMPONENT_SUFFIX = /Component$/;

function isModelAlone(name: string): boolean {
  if (UPPER_CASE_NAME.test(name)) {
    return UPPER_MODEL_SUFFIX.test(name) && !UPPER_LANGUAGE_MODEL_SUFFIX.test(name) && name !== AI_MODEL_SETTING;
  }
  return MODEL_SUFFIX.test(name) && !LANGUAGE_MODEL_SUFFIX.test(name);
}

function fillerSuffix(name: string): string | undefined {
  return (UPPER_CASE_NAME.test(name) ? UPPER_FILLER_SUFFIX : FILLER_SUFFIX).exec(name)?.[0];
}

export const NO_FILLER_SUFFIXES: Rule.RuleModule = {
  meta: {
    type: 'suggestion',
    docs: { description: 'Declared names carry no filler suffix and no bare Model' },
    schema: [],
    messages: {
      filler: "'{{name}}' ends in the filler '{{suffix}}': name what it is (standing rules, Pillar 6).",
      model:
        "'{{name}}': Model alone means an AI language model; write LanguageModel, or name a data or view model by its domain noun (standing rules, Pillar 6).",
      component: "'{{name}}' is not a React component: a wire type in a .ts file drops the Component suffix (standing rules, Pillar 6).",
    },
  },
  create(context) {
    const isTypeScriptOnly = context.filename.endsWith('.ts');

    function check(loc: AST.SourceLocation | null | undefined, name: string, isType: boolean): void {
      if (!loc) {
        return;
      }
      const suffix = fillerSuffix(name);
      if (suffix !== undefined) {
        context.report({ loc, messageId: 'filler', data: { name, suffix } });
      } else if (isModelAlone(name)) {
        context.report({ loc, messageId: 'model', data: { name } });
      } else if (isType && isTypeScriptOnly && COMPONENT_SUFFIX.test(name)) {
        context.report({ loc, messageId: 'component', data: { name } });
      }
    }

    function checkTypeDeclaration(node: unknown): void {
      if (isNode(node, 'TSInterfaceDeclaration') || isNode(node, 'TSTypeAliasDeclaration')) {
        check(node.id.loc, node.id.name, true);
      }
    }

    return {
      TSInterfaceDeclaration: checkTypeDeclaration,
      TSTypeAliasDeclaration: checkTypeDeclaration,
      ClassDeclaration(node) {
        if (node.id) {
          check(node.id.loc, node.id.name, false);
        }
      },
      FunctionDeclaration(node) {
        if (node.id) {
          check(node.id.loc, node.id.name, false);
        }
      },
      Program(program) {
        for (const declaration of topLevelDeclarations(program)) {
          for (const { id } of declaration.declarations) {
            if (id.type === 'Identifier') {
              check(id.loc, id.name, false);
            }
          }
        }
      },
    };
  },
};
