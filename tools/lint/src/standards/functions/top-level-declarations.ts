import type { AST } from 'eslint';
import type { VariableDeclaration } from '../types.ts';

// The module's own variable declarations: top-level statements and those under `export`
export function topLevelDeclarations(program: AST.Program): readonly VariableDeclaration[] {
  return program.body.flatMap((statement) => {
    if (statement.type === 'VariableDeclaration') {
      return [statement];
    }
    if (statement.type === 'ExportNamedDeclaration' && statement.declaration?.type === 'VariableDeclaration') {
      return [statement.declaration];
    }
    return [];
  });
}
