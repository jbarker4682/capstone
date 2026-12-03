// Drizzle's column builders, so a domain's schema module imports everything it needs from one place
export { bigint, boolean, date, integer, jsonb, numeric, smallint, text, timestamp, uuid, type PgColumn } from 'drizzle-orm/pg-core';
export { auditDomain, AuditQueryError, auditQuery, type AuditProfiles, type AuditQuery, type AuditSource } from './audit-domain.ts';
export { column, type ColumnMeta, type ColumnOptions, type ColumnRules, type ValueBound } from './column.ts';
export {
  describeDomain,
  groupsOf,
  orchestrationsOf,
  orderDomains,
  type DomainDescriptor,
  type Orchestration,
} from './describe-domain.ts';
export { domain, type Domain, type RoleAccess } from './domain.ts';
export { type HelperKey, type HelperObject } from './helper-objects.ts';
export { domainHelperObjects, helperObjects, readHelperObjects } from './helper-sql.ts';
export { lookup, lookupRows, lookupSql, type LookupDiff, type LookupKey, type LookupKeys, type LookupOptions } from './lookup.ts';
export { matchedColumns } from './matched-columns.ts';
export { matcher, type Matcher } from './matcher.ts';
export { datasetMetadata } from './metadata.ts';
export { columnRoles, writableColumns, type ColumnInfo } from './roles.ts';
export { insertSchema, valueSchema, type ValueSchema } from './value-schema.ts';
export { type Grants, type Privilege, type TableRead } from './grants.ts';
export { changesOf, isChangeTable, requiredTables } from './history.ts';
export { type ActionDeclaration } from './records.ts';
export {
  recordInfo,
  table,
  type DomainTable,
  type LookupRow,
  type SharedOptions,
  type TableKind,
  type TableOptions,
  type UserDataOptions,
} from './table.ts';
