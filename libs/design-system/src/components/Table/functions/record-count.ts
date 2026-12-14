import type { TablePage } from '../types.ts';
import { pageRange } from './page-range.ts';

/** The range and what it counts, as "1-4 of 4 records", plus "(filtered from 9)" while the filter hides rows. */
export function recordCount(page: TablePage): string {
  const noun = page.total === 1 ? 'record' : 'records';
  const filtered = page.unfiltered !== undefined && page.unfiltered > page.total ? ` (filtered from ${page.unfiltered})` : '';

  return `${pageRange(page)} ${noun}${filtered}`;
}
