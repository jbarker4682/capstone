import { auditChat } from 'platform-shared-chat-data';
import { auditFin } from 'platform-shared-fin-data';
import { auditIam } from 'platform-shared-iam-data';
import type { Queryable } from 'platform-shared-postgres';
import type { ExportArgs } from './args.ts';

/** One event of the export, as the domain readers return it. */
export type AuditEvent = Awaited<ReturnType<typeof auditFin>>[number];

/**
 * The trail the export writes (FR-054): each domain's part from its own reader, in time order, then by table. The
 * sort is stable, so events of one table in the same instant keep their change-row order.
 */
export async function exportTrail(tx: Queryable, args: ExportArgs): Promise<AuditEvent[]> {
  if (args.by === 'expense') {
    // A record id can match a row of another fin table too; --expense names an expense
    return (await auditFin(tx, args.selector)).filter((event) => event.table === 'expenses');
  }
  // A conversation and its turns are chat's records only, as an expense is fin's
  if (args.by === 'conversation') {return auditChat(tx, args.selector);}
  const events = [...(await auditIam(tx, args.selector)), ...(await auditFin(tx, args.selector)), ...(await auditChat(tx, args.selector))];
  const tableOf = (event: AuditEvent) => `${event.schema}.${event.table}`;
  return events.sort((a, b) => Date.parse(a.at) - Date.parse(b.at) || tableOf(a).localeCompare(tableOf(b)));
}
