import { Button } from '../../../Button/Button.tsx';
import { recordCount } from '../../functions/record-count.ts';
import type { PagerProps } from './types.ts';

// A named group, not a navigation landmark: it belongs to its table, and a page can show many tables with one title
// (a chat's answers), while landmarks are the page's own areas, each named once (axe landmark-unique). Every table
// shows its count; the page buttons only when there is another page to go to
export function Pager({ title, page, onPageChange }: PagerProps) {
  const lastPage = Math.max(0, Math.ceil(page.total / page.size) - 1);
  const turn = page.total > page.size ? onPageChange : undefined;

  return (
    <div role="group" aria-label={`${title} pages`} className="ds-data-table-pager">
      {turn && (
        <Button variant="secondary" isDisabled={page.index <= 0} onPress={() => turn(page.index - 1)}>
          Previous page
        </Button>
      )}
      <span>{recordCount(page)}</span>
      {turn && (
        <Button variant="secondary" isDisabled={page.index >= lastPage} onPress={() => turn(page.index + 1)}>
          Next page
        </Button>
      )}
    </div>
  );
}
