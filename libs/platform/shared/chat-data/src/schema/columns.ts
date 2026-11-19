import { column, text, type Grants } from 'platform-shared-iam-data/schema';
import { AUDIT_READER } from 'platform-shared-postgres';
import { CHAT_WRITER } from './domain.ts';

// W3C trace context ids, as every change row checks them (iam-data helpers/history.ts)
export const traceIdColumn = () => column(text('trace_id').notNull(), { rules: { pattern: '^[0-9a-f]{32}$' } });
export const spanIdColumn = () => column(text('span_id').notNull(), { rules: { pattern: '^[0-9a-f]{16}$' } });

/** The append-only tables' grants: the chat service reads and inserts its owner's rows; the audit reader reads every row. */
export const CHAT_GRANTS: Grants = { [CHAT_WRITER]: ['select', 'insert'], [AUDIT_READER]: ['select'] };
