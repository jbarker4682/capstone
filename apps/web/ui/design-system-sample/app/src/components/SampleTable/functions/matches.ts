import type { MockRow } from '../mocks/types.ts';

export function matches(row: MockRow, query: string): boolean {
  return [row.name, row.owner, row.status].some((field) => field.toLocaleLowerCase().includes(query));
}
