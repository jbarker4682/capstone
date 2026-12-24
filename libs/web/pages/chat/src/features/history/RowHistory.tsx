import { Alert, ProgressIndicator, vars } from 'design-system';
import { useEffect, useState } from 'react';
import type { Messages, RowHistoryResponse } from 'runtime-agnostic-chat-contracts';
import type { Fetched } from '../conversations/conversation-client.ts';
import { formatAsOf, NO_VALUE, type DataTableColumn } from '../a2ui/format-value.ts';
import { useFormatMessage, useFormatMessageParts } from '../a2ui/messages.ts';
import { renderValue } from '../a2ui/value-renderers.tsx';

export type HistoryResult = Fetched<RowHistoryResponse>;

/** Reads one row's history from the dataset the table names as its `historySource`. */
export type LoadHistory = (historySource: string, ref: string) => Promise<HistoryResult>;

type HistoryEvent = RowHistoryResponse['events'][number];

/** The keys of the panel's text, scoped as the owner's i18n design has them (#239). */
export const rowHistoryMessageKeys = {
  Components: {
    Chat: {
      History: {
        Loading: 'components.chat.history.loading',
        Failed: 'components.chat.history.failed',
        Label: 'components.chat.history.label',
        Created: 'components.chat.history.created',
        Updated: 'components.chat.history.updated',
        Deleted: 'components.chat.history.deleted',
        Added: 'components.chat.history.added',
        Changed: 'components.chat.history.changed',
      },
    },
  },
};

const KEYS = rowHistoryMessageKeys.Components.Chat.History;

/** The panel's `en-US` text; `{at}` and `{by}` are when and by whom, `{column}`, `{before}` and `{after}` a change. */
export const rowHistoryMessages: Messages = {
  [KEYS.Loading]: 'Loading the edit history',
  [KEYS.Failed]: "This row's history couldn't be loaded.",
  [KEYS.Label]: 'Edit history',
  [KEYS.Created]: 'Created {at} by {by}',
  [KEYS.Updated]: 'Updated {at} by {by}',
  [KEYS.Deleted]: 'Deleted {at} by {by}',
  [KEYS.Added]: '{column}: {after}',
  [KEYS.Changed]: '{column}: {before} → {after}',
};

const KIND_KEYS: Readonly<Record<HistoryEvent['kind'], string>> = { created: KEYS.Created, updated: KEYS.Updated, soft_deleted: KEYS.Deleted };

export interface RowHistoryProps {
  /** The dataset the table names as keeping a history, handed back unread. */
  historySource: string;
  /** The row's handle (`ref`). */
  rowRef: string;
  /** Reads a row's history; keep it stable across renders, since a new one reads again. */
  loadHistory: LoadHistory;
  /** The table's columns, for each change's label and value format. */
  columns: readonly DataTableColumn[];
  currency: string | undefined;
}

function ChangeLine({ change, columns, currency }: { change: HistoryEvent['changes'][number]; columns: RowHistoryProps['columns']; currency: string | undefined }) {
  const format = useFormatMessage();
  const formatParts = useFormatMessageParts();
  // Each value in its kind's element, as the table shows it (#349). A column the table doesn't show still has a
  // change: it reads by its key, its values as plain text
  const column = columns.find((item) => item.key === change.column);
  const label = column === undefined ? change.column : format(column.label);
  const shown = (value: HistoryEvent['changes'][number]['after']) => (column === undefined ? String(value ?? NO_VALUE) : renderValue(column, value, currency));
  return (
    <li>
      {change.before === null
        ? formatParts({ id: KEYS.Added }, { column: label, after: shown(change.after) })
        : formatParts({ id: KEYS.Changed }, { column: label, before: shown(change.before), after: shown(change.after) })}
    </li>
  );
}

/** One row's edit history (FR-007a): who changed what, when, oldest first. */
export function RowHistory({ historySource, rowRef, loadHistory, columns, currency }: RowHistoryProps) {
  const format = useFormatMessage();
  const [result, setResult] = useState<HistoryResult>();

  useEffect(() => {
    // A reply for a row the user has since left is dropped; the caller keys this by row, so a new row starts empty
    let current = true;
    void loadHistory(historySource, rowRef).then((loaded) => {
      if (current) {setResult(loaded);}
    });
    return () => {
      current = false;
    };
  }, [historySource, rowRef, loadHistory]);

  if (result === undefined) {return <ProgressIndicator label={format({ id: KEYS.Loading })} />;}
  // In place of the panel only, never the table or the answer (FR-009)
  if (result.kind === 'failed') {return <Alert tone="error">{format({ id: KEYS.Failed })}</Alert>;}
  return (
    <ol aria-label={format({ id: KEYS.Label })} style={{ margin: 0, paddingInlineStart: vars['space.4'], display: 'flex', flexDirection: 'column', gap: vars['space.2'] }}>
      {result.value.events.map((event) => (
        <li key={`${event.at}-${event.kind}`}>
          <p style={{ margin: 0 }}>{format({ id: KIND_KEYS[event.kind] }, { at: formatAsOf(event.at), by: event.by })}</p>
          {event.changes.length > 0 && (
            <ul style={{ margin: 0, paddingInlineStart: vars['space.4'] }}>
              {event.changes.map((change) => (
                <ChangeLine key={change.column} change={change} columns={columns} currency={currency} />
              ))}
            </ul>
          )}
        </li>
      ))}
    </ol>
  );
}
