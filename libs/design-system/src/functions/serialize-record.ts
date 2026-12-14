import { isRecord } from './is-record.ts';
import { serializeDeclarations } from './serialize-declarations.ts';

export function serializeRecord(rules: Readonly<Record<string, unknown>>): string {
  const blocks: string[] = [];

  for (const [key, value] of Object.entries(rules)) {
    if (!isRecord(value)) {
      continue;
    }

    if (key.startsWith('@')) {
      const inner = serializeRecord(value);

      if (inner.length > 0) {
        blocks.push(`${key} {\n${inner}\n}`);
      }
    } else {
      const declarations = serializeDeclarations(value);

      if (declarations.length > 0) {
        blocks.push(`${key} { ${declarations} }`);
      }
    }
  }

  return blocks.join('\n');
}
