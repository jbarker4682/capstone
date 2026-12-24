import type { ParsedRecord } from '../types.ts';

export function setStatus(record: ParsedRecord, status: string): ParsedRecord {
  return { ...record, header: record.header.map(([key, value]) => [key, key === 'Status' ? status : value]) };
}
