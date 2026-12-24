import type { ParsedRecord } from '../types.ts';

export function field(record: ParsedRecord, key: string): string | undefined {
  return record.header.find(([name]) => name === key)?.[1];
}
