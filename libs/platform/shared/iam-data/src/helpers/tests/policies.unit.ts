import { getTableConfig, PgDialect, type PgPolicy, type PgPolicyToOption } from 'drizzle-orm/pg-core';
import { bigint, domain, table, uuid, type Grants, type Privilege } from '../index.ts';
import { changePolicies } from '../policies.ts';

const dialect = new PgDialect();
const fxt = domain('fxt');
const users = table(fxt, 'users', { kind: 'system', users: true, grants: {}, columns: { id: uuid('id').primaryKey() } });

function roleNames(to: PgPolicyToOption | undefined): string[] {
  if (to === undefined) return [];
  if (Array.isArray(to)) return to.flatMap((item) => roleNames(item));
  return [typeof to === 'string' ? to : to.name];
}

function described(softDelete: boolean) {
  const writer: Privilege[] = softDelete ? ['select', 'insert', 'soft-delete'] : ['select', 'insert'];
  const grants: Grants = { fxt_reader: ['select'], fxt_writer: writer, audit_reader: ['select'] };
  const columns = { id: bigint('id', { mode: 'bigint' }).primaryKey().generatedAlwaysAsIdentity() };
  const defined = softDelete
    ? table(fxt, 'entries', { kind: 'user-data', owner: () => users.id, softDelete: true, grants, columns })
    : table(fxt, 'entries', { kind: 'user-data', owner: () => users.id, grants, columns });
  return getTableConfig(defined).policies.map(shape);
}

function shape(policy: PgPolicy) {
  return {
    name: policy.name,
    for: policy.for,
    to: roleNames(policy.to),
    using: policy.using === undefined ? undefined : dialect.sqlToQuery(policy.using).sql,
    withCheck: policy.withCheck === undefined ? undefined : dialect.sqlToQuery(policy.withCheck).sql,
  };
}

const ACCESSIBLE = "owner_user_id = current_setting('ctx.user_id')::uuid";

describe('row-level security policies', () => {
  it('generates the policies of contracts/roles.md from the grants', () => {
    expect(described(true)).toEqual([
      { name: 'read_accessible_non_deleted', for: 'select', to: ['fxt_reader'], using: `${ACCESSIBLE} AND deleted_at IS NULL`, withCheck: undefined },
      { name: 'read_accessible_all', for: 'select', to: ['fxt_writer'], using: ACCESSIBLE, withCheck: undefined },
      { name: 'insert_own', for: 'insert', to: ['fxt_writer'], using: undefined, withCheck: ACCESSIBLE },
      { name: 'update_accessible', for: 'update', to: ['fxt_writer'], using: ACCESSIBLE, withCheck: ACCESSIBLE },
      { name: 'audit_read_every_user', for: 'select', to: ['audit_reader'], using: 'true', withCheck: undefined },
    ]);
  });

  it('drops the deleted filter for a table without soft delete', () => {
    expect(described(false)[0]).toMatchObject({ name: 'read_accessible_non_deleted', using: ACCESSIBLE });
  });

  it('gives update_accessible to a role granted update without soft delete', () => {
    const grants: Grants = { fxt_editor: ['select', 'update'] };
    const columns = { id: bigint('id', { mode: 'bigint' }).primaryKey().generatedAlwaysAsIdentity() };
    const defined = table(fxt, 'entries', { kind: 'user-data', owner: () => users.id, grants, columns });
    expect(getTableConfig(defined).policies.map(shape)).toEqual([
      { name: 'read_accessible_non_deleted', for: 'select', to: ['fxt_editor'], using: ACCESSIBLE, withCheck: undefined },
      { name: 'update_accessible', for: 'update', to: ['fxt_editor'], using: ACCESSIBLE, withCheck: ACCESSIBLE },
    ]);
  });

  it('lets audit_reader read every change, the migrator insert changes to accessible rows, and readers read their own', () => {
    const grants: Grants = { fxt_reader: ['select'], fxt_writer: ['select', 'insert', 'update'], audit_reader: ['select'] };
    expect(changePolicies(grants).map(shape)).toEqual([
      { name: 'audit_read_every_user', for: 'select', to: ['audit_reader'], using: 'true', withCheck: undefined },
      { name: 'history_insert', for: 'insert', to: ['db_migrator'], using: undefined, withCheck: ACCESSIBLE },
      { name: 'read_accessible_changes', for: 'select', to: ['fxt_reader'], using: ACCESSIBLE, withCheck: undefined },
    ]);
  });

  it('adds no policies to reference or system tables', () => {
    expect(getTableConfig(users).policies).toEqual([]);
  });
});
