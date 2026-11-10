import { diffHelpers, duplicateKeys, helperStatements, type Dropped, type OwnedObject } from '../helper-changes.ts';
import type { HelperKey } from '../helper-objects.ts';
import { sha256 } from '../record.ts';

const fn = (name: string, sql = `CREATE OR REPLACE FUNCTION "fx"."${name}"() -- v1`): OwnedObject => ({
  key: { kind: 'function', schema: 'fx', name },
  sql,
  owner: 'fx.items',
});
const trigger = (name: string, calls: string): OwnedObject => ({
  key: { kind: 'trigger', schema: 'fx', table: 'items', name },
  sql: `CREATE OR REPLACE TRIGGER ${name} BEFORE UPDATE ON "fx"."items" FOR EACH ROW EXECUTE FUNCTION "fx"."${calls}"();`,
  owner: 'fx.items',
});
const tableGrant = (role: string): OwnedObject => ({
  key: { kind: 'table-grant', schema: 'fx', table: 'items', role, privilege: 'select' },
  sql: `GRANT SELECT ON "fx"."items" TO "${role}";`,
  owner: 'fx.items',
});
const columnGrant = (role: string, privilege: 'select' | 'update', column: string): OwnedObject => ({
  key: { kind: 'column-grant', schema: 'fx', table: 'items', role, privilege, column },
  sql: `GRANT ${privilege.toUpperCase()} ("${column}") ON "fx"."items" TO "${role}";`,
  owner: 'fx.items',
});
const usage = (schema: string, role: string): OwnedObject => ({
  key: { kind: 'schema-usage', schema, role },
  sql: `GRANT USAGE ON SCHEMA "${schema}" TO "${role}";`,
  owner: undefined,
});

const recordOf = (objects: readonly OwnedObject[]) => [
  { owner: 'fx.items', helpers: objects.filter((o) => o.owner !== undefined).map((o) => ({ key: o.key, sha256: sha256(o.sql) })) },
  { owner: undefined, helpers: objects.filter((o) => o.owner === undefined).map((o) => ({ key: o.key, sha256: sha256(o.sql) })) },
];
const none: Dropped = { tables: new Set(), columns: new Map() };
const own = new Set(['fx']);

function statements(before: readonly OwnedObject[], after: readonly OwnedObject[], dropped = none): string[] {
  return helperStatements(diffHelpers(recordOf(before), after), after, dropped, own);
}

describe('diffHelpers', () => {
  it('finds the added, changed, and removed objects by key, and nothing when all are the same', () => {
    const before = [fn('items_a'), fn('items_b'), tableGrant('fx_reader')];
    const after = [fn('items_a', 'CREATE OR REPLACE FUNCTION "fx"."items_a"() -- v2'), tableGrant('fx_reader'), tableGrant('fx_writer')];
    const changes = diffHelpers(recordOf(before), after);
    expect(changes.added.map((o) => o.key)).toEqual([tableGrant('fx_writer').key]);
    expect(changes.changed.map((o) => o.key)).toEqual([fn('items_a').key]);
    expect(changes.removed.map((o) => o.key)).toEqual([fn('items_b').key]);
    expect(diffHelpers(recordOf(after), after)).toEqual({ added: [], changed: [], removed: [] });
  });
});

describe('duplicateKeys', () => {
  it('names a key two objects share', () => {
    expect(duplicateKeys([tableGrant('fx_reader'), tableGrant('fx_reader'), tableGrant('fx_writer')])).toEqual([
      'table-grant fx items fx_reader select',
    ]);
  });
});

describe('helperStatements', () => {
  it('replaces functions, then triggers, drops old triggers, then old functions, then revokes, then grants (experiments.md 4)', () => {
    const before = [fn('items_old'), trigger('set_old', 'items_old'), trigger('set_updated', 'items_old'), tableGrant('fx_writer')];
    const after = [fn('items_new'), trigger('set_updated', 'items_new'), tableGrant('fx_reader')];
    expect(statements(before, after)).toEqual([
      fn('items_new').sql,
      trigger('set_updated', 'items_new').sql,
      'DROP TRIGGER "set_old" ON "fx"."items";',
      'DROP FUNCTION "fx"."items_old"();',
      'REVOKE SELECT ON "fx"."items" FROM "fx_writer";',
      'GRANT SELECT ON "fx"."items" TO "fx_reader";',
    ]);
  });

  it("grants a role's unchanged column grants again after revoking its table-wide privilege (experiments.md 5)", () => {
    const before = [tableGrant('fx_reader'), columnGrant('fx_reader', 'select', 'label'), columnGrant('fx_reader', 'update', 'label')];
    const after = before.slice(1);
    expect(statements(before, after)).toEqual(['REVOKE SELECT ON "fx"."items" FROM "fx_reader";', 'GRANT SELECT ("label") ON "fx"."items" TO "fx_reader";']);
  });

  it('writes no removal for what drizzle-kit drops with its table or column, but drops the functions', () => {
    const before = [fn('items_set_identity'), trigger('set_identity', 'items_set_identity'), tableGrant('fx_reader')];
    expect(statements(before, [], { tables: new Set(['fx.items']), columns: new Map() })).toEqual(['DROP FUNCTION "fx"."items_set_identity"();']);
    const columns = [columnGrant('fx_writer', 'update', 'label'), columnGrant('fx_writer', 'update', 'note')];
    expect(statements(columns, columns.slice(0, 1), { tables: new Set(), columns: new Map([['fx.items', new Set(['note'])]]) })).toEqual([]);
  });

  it("revokes usage on the domain's own schema, never on another such as sys", () => {
    expect(statements([usage('fx', 'fx_reader'), usage('sys', 'fx_reader')], [])).toEqual(['REVOKE USAGE ON SCHEMA "fx" FROM "fx_reader";']);
  });

  it('writes NO FORCE for a removed FORCE and FORCE with the grants', () => {
    const force = (table: string): OwnedObject => ({
      key: { kind: 'force-rls', schema: 'fx', table } satisfies HelperKey,
      sql: `ALTER TABLE "fx"."${table}" FORCE ROW LEVEL SECURITY;`,
      owner: `fx.${table}`,
    });
    expect(statements([force('items')], [force('notes')])).toEqual([
      'ALTER TABLE "fx"."items" NO FORCE ROW LEVEL SECURITY;',
      'ALTER TABLE "fx"."notes" FORCE ROW LEVEL SECURITY;',
    ]);
  });
});
