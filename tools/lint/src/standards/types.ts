import type { AST, Rule } from 'eslint';

// ESLint types every rule listener's node as an ESTree node (eslint/lib/types/index.d.ts:681-683, 710-718), which has
// no TypeScript nodes, and typescript-eslint publishes its node types only in @typescript-eslint/types, which is not a
// dependency of tools-lint (spec 016 contracts/enforcement-matrix.md section 1). Standard nodes keep ESLint's ESTree
// types; these are the fields the capstone rules read from TypeScript nodes, copied from @typescript-eslint/types
// 8.74.0 dist/generated/ast-spec.d.ts at the line each cites. Every child node is left as an AstNode and narrowed with
// isNode() where a rule reads it.

/** ast-spec.d.ts:1123-1132 (NodeOrTokenData) and 275-277 (BaseNode). */
interface AstNode {
  readonly type: string;
  readonly loc: AST.SourceLocation;
  readonly range: AST.Range;
}

/** ast-spec.d.ts:778-784: an identifier in TypeScript-only positions, which ESLint's ESTree types do not reach. */
interface AstIdentifier extends AstNode {
  readonly type: 'Identifier';
  readonly name: string;
}

/** ast-spec.d.ts:1531-1534 */
export interface TSArrayType extends AstNode {
  readonly type: 'TSArrayType';
}

/** ast-spec.d.ts:1535-1539 */
interface TSAsExpression extends AstNode {
  readonly type: 'TSAsExpression';
  readonly expression: AstNode;
}

/** ast-spec.d.ts:1772-1775 */
interface TSInterfaceBody extends AstNode {
  readonly type: 'TSInterfaceBody';
  readonly body: readonly AstNode[];
}

/** ast-spec.d.ts:1776-1799 */
interface TSInterfaceDeclaration extends AstNode {
  readonly type: 'TSInterfaceDeclaration';
  readonly body: TSInterfaceBody;
  readonly id: AstIdentifier;
}

/** ast-spec.d.ts:2095-2098 */
interface TSTypeAnnotation extends AstNode {
  readonly type: 'TSTypeAnnotation';
  readonly typeAnnotation: AstNode;
}

/** ast-spec.d.ts:2009-2018 (TSPropertySignatureBase) */
interface TSPropertySignature extends AstNode {
  readonly type: 'TSPropertySignature';
  readonly readonly: boolean;
  readonly typeAnnotation: TSTypeAnnotation | undefined;
}

/** ast-spec.d.ts:2045-2049 */
interface TSSatisfiesExpression extends AstNode {
  readonly type: 'TSSatisfiesExpression';
  readonly expression: AstNode;
  readonly typeAnnotation: AstNode;
}

/** ast-spec.d.ts:2067-2070 */
export interface TSTupleType extends AstNode {
  readonly type: 'TSTupleType';
}

/** ast-spec.d.ts:2071-2094 */
interface TSTypeAliasDeclaration extends AstNode {
  readonly type: 'TSTypeAliasDeclaration';
  readonly id: AstIdentifier;
  readonly typeAnnotation: AstNode;
}

/** ast-spec.d.ts:2104-2107 */
interface TSTypeLiteral extends AstNode {
  readonly type: 'TSTypeLiteral';
  readonly members: readonly AstNode[];
}

/** ast-spec.d.ts:2126-2129 */
interface TSTypeParameterInstantiation extends AstNode {
  readonly type: 'TSTypeParameterInstantiation';
  readonly params: readonly AstNode[];
}

/** ast-spec.d.ts:2149-2153 */
interface TSTypeReference extends AstNode {
  readonly type: 'TSTypeReference';
  readonly typeArguments: AstNode | undefined;
  readonly typeName: AstNode;
}

/** ast-spec.d.ts:2158-2161 */
interface TSUnionType extends AstNode {
  readonly type: 'TSUnionType';
  readonly types: readonly AstNode[];
}

/** A top-level `const`, `let` or `var` statement, as ESLint's ESTree types declare it. */
export type VariableDeclaration = Extract<AST.Program['body'][number], { readonly type: 'VariableDeclaration' }>;

/** Every node the capstone rules narrow to, by its `type`: ESLint's ESTree nodes and the TypeScript nodes above. */
export type ParsedNode =
  | Rule.Node
  | TSArrayType
  | TSAsExpression
  | TSInterfaceBody
  | TSInterfaceDeclaration
  | TSPropertySignature
  | TSSatisfiesExpression
  | TSTupleType
  | TSTypeAliasDeclaration
  | TSTypeAnnotation
  | TSTypeLiteral
  | TSTypeParameterInstantiation
  | TSTypeReference
  | TSUnionType;
