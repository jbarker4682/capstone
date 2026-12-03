import type { Change } from '../compare.ts';
import { helperMigrationName, lookupMigrationName, MAX_NAME_LENGTH, migrationName } from '../name.ts';

const create = (table: string): Change => ({ kind: 'create-table', table });

describe('migrationName', () => {
  it('names created tables, grouped by schema', () => {
    expect(migrationName([create('fin.expenses')])).toBe('create_fin_expenses_table');
    expect(migrationName([create('fin.categories'), create('fin.expenses')])).toBe(
      'create_fin_categories_and_expenses_tables',
    );
  });

  it('names column changes after the table they belong to', () => {
    expect(migrationName([{ kind: 'add-columns', table: 'fin.expenses', columns: ['note'] }])).toBe(
      'add_note_column_to_fin_expenses_table',
    );
    expect(migrationName([{ kind: 'alter-columns', table: 'fin.expenses', columns: ['amount'] }])).toBe(
      'alter_amount_column_in_fin_expenses_table',
    );
    expect(migrationName([{ kind: 'drop-columns', table: 'fin.expenses', columns: ['memo', 'tag'] }])).toBe(
      'drop_memo_and_tag_columns_from_fin_expenses_table',
    );
  });

  it('names a change to indexes, keys, or policies after the table', () => {
    expect(migrationName([{ kind: 'alter-table', table: 'fin.expenses' }])).toBe('alter_fin_expenses_table');
  });

  it('names dropped tables', () => {
    expect(migrationName([{ kind: 'drop-table', table: 'fin.budgets' }])).toBe('drop_fin_budgets_table');
  });

  it('joins several changes with _and_', () => {
    expect(
      migrationName([
        create('fin.tags'),
        { kind: 'add-columns', table: 'fin.expenses', columns: ['note'] },
      ]),
    ).toBe('create_fin_tags_table_and_add_note_column_to_fin_expenses_table');
  });

  it('lists only the tables touched when the full name is too long', () => {
    const name = migrationName([
      create('fin.budgets'),
      { kind: 'add-columns', table: 'fin.expenses', columns: ['approved_by_user_id', 'budget_id'] },
    ]);
    expect(name).toBe('update_fin_budgets_and_expenses_tables');
  });

  it('counts the tables when even the list is too long', () => {
    const tables = ['alpha', 'bravo', 'charlie', 'delta', 'echo', 'foxtrot', 'golf', 'hotel'].map((t) => `fin.${t}_records`);
    const name = migrationName(tables.map((table) => ({ kind: 'alter-table', table })));
    expect(name).toBe('update_fin_8_tables');
  });

  it('never returns a name longer than the limit for these shapes', () => {
    const name = migrationName([{ kind: 'add-columns', table: 'fin.expenses', columns: ['a'.repeat(90)] }]);
    expect(name.length).toBeLessThanOrEqual(MAX_NAME_LENGTH);
  });

  it('refuses a name migrate() would reject', () => {
    expect(() => migrationName([create('fin.Expenses')])).toThrow(RangeError);
  });

  it('refuses an empty change list', () => {
    expect(() => migrationName([])).toThrow(RangeError);
  });
});

describe('helperMigrationName', () => {
  it('names a helper-only migration after the tables whose objects changed, each once', () => {
    expect(helperMigrationName(['fin.expenses', 'fin.expenses'], ['fin'])).toBe('update_fin_expenses_table_helpers');
    expect(helperMigrationName(['fin.expenses', 'fin.categories'], ['fin'])).toBe('update_fin_categories_and_expenses_tables_helpers');
  });

  it("names it after the schema when only the domain's own objects changed", () => {
    expect(helperMigrationName([], ['fin', 'sys', 'fin'])).toBe('update_fin_and_sys_schema_helpers');
  });

  it('counts the tables when their names are too long', () => {
    const many = Array.from({ length: 12 }, (_, index) => `fin.table_number_${index}`);
    const name = helperMigrationName(many, ['fin']);
    expect(name).toBe('update_fin_12_tables_helpers');
    expect(name.length).toBeLessThanOrEqual(MAX_NAME_LENGTH);
  });
});

describe('lookupMigrationName', () => {
  it('names a lookup-only migration after the lookups whose rows changed, each once', () => {
    expect(lookupMigrationName(['iam.roles', 'iam.roles'])).toBe('update_iam_roles_table_lookup');
    expect(lookupMigrationName(['iam.titles', 'iam.roles'])).toBe('update_iam_roles_and_titles_tables_lookup');
  });

  it('counts the lookups when their names are too long', () => {
    const many = Array.from({ length: 12 }, (_, index) => `iam.lookup_number_${index}`);
    const name = lookupMigrationName(many);
    expect(name).toBe('update_iam_12_tables_lookup');
    expect(name.length).toBeLessThanOrEqual(MAX_NAME_LENGTH);
  });

  it('refuses an empty lookup list', () => {
    expect(() => lookupMigrationName([])).toThrow('no lookups to name');
  });
});
