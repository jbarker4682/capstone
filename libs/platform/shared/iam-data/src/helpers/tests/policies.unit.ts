import { getTableConfig, PgDialect, type PgPolicy, type PgPolicyToOption } from 'drizzle-orm/pg-core';
import { AUDIT_READER, DB_MIGRATOR_GROUP } from 'platform-shared-postgres';
import { generatedDomain, generatedNames, SEEDS } from '../../../tests/functional/support/generated-domain.ts';
import { bigint, table, type Grants, type Privilege } from '../index.ts';
import { changePolicies } from '../policies.ts';

const dialect = new PgDialect();

function roleNames(to: PgPolicyToOption | undefined): string[] {
  if (to === undefined) {return [];}
  if (Array.isArray(to)) {return to.flatMap((item) => roleNames(item));}
  return [typeof to === 'string' ? to : to.name];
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

// The row-owner condition every policy of contracts/roles.md uses
const ACCESSIBLE = "owner_user_id = current_setting('ctx.user_id')::uuid";
const identity = () => ({ id: bigint('id', { mode: 'bigint' }).primaryKey().generatedAlwaysAsIdentity() });

describe.each(SEEDS)('row-level security policies, seed %i', (seed) => {
  const names = generatedNames(seed);
  const owner = generatedDomain(names);
  const { reader, writer } = owner;
  // A group of the domain's own naming, granted update without soft delete
  const editor = `${owner.domain.name}_${names.word()}`;

  function described(softDelete: boolean) {
    const writes: Privilege[] = softDelete ? ['select', 'insert', 'soft-delete'] : ['select', 'insert'];
    const grants: Grants = { [reader]: ['select'], [writer]: writes, [AUDIT_READER]: ['select'] };
    const defined = softDelete
      ? table(owner.domain, names.table(), { kind: 'user-data', owner: () => owner.users.id, softDelete: true, grants, columns: identity() })
      : table(owner.domain, names.table(), { kind: 'user-data', owner: () => owner.users.id, grants, columns: identity() });
    return getTableConfig(defined).policies.map(shape);
  }

  it('generates the policies of contracts/roles.md from the grants', () => {
    expect(described(true)).toEqual([
      { name: 'read_accessible_non_deleted', for: 'select', to: [reader], using: `${ACCESSIBLE} AND deleted_at IS NULL`, withCheck: undefined },
      { name: 'read_accessible_all', for: 'select', to: [writer], using: ACCESSIBLE, withCheck: undefined },
      { name: 'insert_own', for: 'insert', to: [writer], using: undefined, withCheck: ACCESSIBLE },
      { name: 'update_accessible', for: 'update', to: [writer], using: ACCESSIBLE, withCheck: ACCESSIBLE },
      { name: 'audit_read_every_user', for: 'select', to: [AUDIT_READER], using: 'true', withCheck: undefined },
    ]);
  });

  it('drops the deleted filter for a table without soft delete', () => {
    expect(described(false)[0]).toMatchObject({ name: 'read_accessible_non_deleted', using: ACCESSIBLE });
  });

  it('gives update_accessible to a role granted update without soft delete', () => {
    const grants: Grants = { [editor]: ['select', 'update'] };
    const defined = table(owner.domain, names.table(), { kind: 'user-data', owner: () => owner.users.id, grants, columns: identity() });
    expect(getTableConfig(defined).policies.map(shape)).toEqual([
      { name: 'read_accessible_non_deleted', for: 'select', to: [editor], using: ACCESSIBLE, withCheck: undefined },
      { name: 'update_accessible', for: 'update', to: [editor], using: ACCESSIBLE, withCheck: ACCESSIBLE },
    ]);
  });

  it('lets the audit reader read every change, the migrator insert changes to accessible rows, and readers read their own', () => {
    const grants: Grants = { [reader]: ['select'], [writer]: ['select', 'insert', 'update'], [AUDIT_READER]: ['select'] };
    expect(changePolicies(grants).map(shape)).toEqual([
      { name: 'audit_read_every_user', for: 'select', to: [AUDIT_READER], using: 'true', withCheck: undefined },
      { name: 'history_insert', for: 'insert', to: [DB_MIGRATOR_GROUP], using: undefined, withCheck: ACCESSIBLE },
      { name: 'read_accessible_changes', for: 'select', to: [reader], using: ACCESSIBLE, withCheck: undefined },
    ]);
  });

  it('adds no policies to reference or system tables', () => {
    expect(getTableConfig(owner.users).policies).toEqual([]);
  });
});
