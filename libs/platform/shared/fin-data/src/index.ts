import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getTableName } from 'drizzle-orm';
import { isRecordTable } from 'platform-shared-iam-data';
import { datasetMetadata, describeDomain, type DomainDescriptor } from 'platform-shared-iam-data/schema';
import type { DatasetMetadata } from 'runtime-agnostic-shared-data-contracts';
import { fin } from './schema/domain.ts';
import * as schema from './schema/index.ts';

export { auditFin } from './audit-fin.ts';
export { finDefaultMessages, finMessageKeys } from './fin-messages.ts';
export { addExpense, expenseValues, softDeleteExpense, updateExpense, type CommandOptions } from './operations/expense-commands.ts';
// Moved to iam-data (#222); kept here for the data service until #241 hands it its domains
export { failureFields, type FailureFields } from 'platform-shared-iam-data';
export { listDataset, type ReadOptions } from './operations/list.ts';
export { changesSince, recordHistory } from './operations/record-history.ts';
export { summarizeDataset } from './operations/summary.ts';
export { ROLE_KEYS, roleAccessOf, type ResolvedAccess } from './role-access-of.ts';
export { FIN_READER, FIN_WRITER } from './schema/domain.ts';
export { categories, categoryChanges, expenseChanges, expenses } from './schema/index.ts';

/**
 * Schema-derived descriptor for `fin` (name, `dependsOn`, source migrations folder, granted group roles, user-data
 * tables, and matched columns). Built with path functions, not `new URL(…, import.meta.url)`, which bundlers treat
 * as an asset.
 */
export const finDomain: DomainDescriptor = describeDomain(
  fin,
  join(dirname(fileURLToPath(import.meta.url)), '..', 'migrations'),
  schema,
);

type Datasets = Readonly<Record<string, DatasetMetadata>>;

function datasets(exported: Record<string, unknown>): Datasets {
  const tables = Object.values(exported).filter(isRecordTable);
  return Object.fromEntries(tables.map((table) => [getTableName(table), datasetMetadata(table)]));
}

/**
 * Each fin dataset's columns and published actions as plain data, no Drizzle types (contracts/schema-dsl.md
 * "Metadata"; spec 012 contracts/mcp-server.md `describe_datasets`).
 */
export const finDatasets: Datasets = datasets(schema);
