import type { Rule } from 'eslint';
import { isNode } from '../functions/is-node.ts';
import type { TSArrayType, TSTupleType } from '../types.ts';

// A property's own array or tuple type, also as a union member (`T[] | undefined`); `readonly T[]` and
// `ReadonlyArray<T>` are other node types and pass
function mutableCollections(type: unknown): readonly (TSArrayType | TSTupleType)[] {
  const members: readonly unknown[] = isNode(type, 'TSUnionType') ? type.types : [type];
  return members.flatMap((member) => (isNode(member, 'TSArrayType') || isNode(member, 'TSTupleType') ? [member] : []));
}

// Spec 016 contracts/enforcement-matrix.md section 3.5, readonly only (JSDoc and member-ordering checks dropped by owner
// decision): every property of an interface or of a type alias's object literal is readonly, and so is its array or
// tuple type. Both fixes insert `readonly `, so `eslint --fix` applies them.
export const INTERFACE_HYGIENE: Rule.RuleModule = {
  meta: {
    type: 'suggestion',
    docs: { description: 'Interface and object-type properties, and their arrays and tuples, are readonly' },
    fixable: 'code',
    schema: [],
    messages: {
      readonlyProperty: 'Properties are readonly unless the shape is mutable by design (standing rules, Pillar 7).',
      readonlyCollection: 'An array or tuple property type is readonly (standing rules, Pillar 7).',
    },
  },
  create(context) {
    function checkMembers(members: readonly unknown[]): void {
      for (const member of members) {
        if (!isNode(member, 'TSPropertySignature')) {
          continue;
        }
        const { range } = member;
        if (!member.readonly) {
          context.report({ loc: member.loc, messageId: 'readonlyProperty', fix: (fixer) => fixer.insertTextBeforeRange(range, 'readonly ') });
        }
        for (const collection of mutableCollections(member.typeAnnotation?.typeAnnotation)) {
          const fix = (fixer: Rule.RuleFixer): Rule.Fix => fixer.insertTextBeforeRange(collection.range, 'readonly ');
          context.report({ loc: collection.loc, messageId: 'readonlyCollection', fix });
        }
      }
    }

    return {
      TSInterfaceDeclaration(node: unknown) {
        if (isNode(node, 'TSInterfaceDeclaration')) {
          checkMembers(node.body.body);
        }
      },
      TSTypeAliasDeclaration(node: unknown) {
        if (isNode(node, 'TSTypeAliasDeclaration') && isNode(node.typeAnnotation, 'TSTypeLiteral')) {
          checkMembers(node.typeAnnotation.members);
        }
      },
    };
  },
};
