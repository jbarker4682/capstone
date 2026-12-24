import type { ParsedNode } from '../types.ts';

// The parser's node objects carry the fields their `type` declares (types.ts), so a node is narrowed on that
// discriminant alone; anything else, including undefined and null children, is not a node
export function isNode<K extends ParsedNode['type']>(value: unknown, type: K): value is Extract<ParsedNode, { readonly type: K }> {
  return typeof value === 'object' && value !== null && 'type' in value && value.type === type;
}
