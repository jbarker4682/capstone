import { HASHES_KEY } from '../constants.ts';
import type { ParsedRecord, Hashes } from '../types.ts';
import { escapeCell } from './escape-cell.ts';
import { withLatestHeader } from './with-latest-header.ts';

export function skipRecord(record: ParsedRecord | undefined, title: string, skip: { reason: string; date: string; hashes: Hashes }): ParsedRecord {
  return {
    title: record?.title ?? title,
    header: [
      ['Status', 'skipped'],
      ['Reason', escapeCell(skip.reason)],
      ['Date', skip.date],
      [HASHES_KEY, ''],
    ],
    hashes: skip.hashes,
    preamble: record?.preamble ?? '',
    rounds: withLatestHeader(record),
  };
}
