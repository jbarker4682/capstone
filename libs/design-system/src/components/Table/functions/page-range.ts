import type { TablePage } from '../types.ts';

/** The rows a page shows, as "1-20 of 57"; "0 of 0" when nothing matched. */
export function pageRange({ index, size, total }: TablePage): string {
  if (total === 0) {
    return '0 of 0';
  }

  const first = index * size + 1;

  return `${first}-${Math.min(first + size - 1, total)} of ${total}`;
}
