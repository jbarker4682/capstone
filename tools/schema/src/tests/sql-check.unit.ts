import { sqlProblems } from '../sql-check.ts';

const generated = { schemas: new Set(['fin']), tables: new Set(['fin.expenses', 'fin.categories']) };

describe('sqlProblems', () => {
  it('accepts seed rows, a backfill, and grants on objects no generator writes', async () => {
    const sql = [
      "INSERT INTO fin.categories (id, label) VALUES ('food', 'Food');",
      "UPDATE fin.expenses SET note = '' WHERE note IS NULL;",
      'GRANT USAGE ON SCHEMA sys TO audit_reader;',
      'GRANT SELECT ON sys.schema_migrations TO audit_reader;',
    ].join('\n');
    expect(await sqlProblems(sql, generated)).toEqual([]);
  });

  it("refuses SQL PostgreSQL's parser rejects, with the line", async () => {
    const [problem, ...rest] = await sqlProblems('SELECT 1;\nINSERT INTO;', generated);
    expect(rest).toEqual([]);
    expect(problem).toContain('does not parse');
    expect(problem).toContain('line 2');
  });

  it('refuses a file with no statement', async () => {
    expect(await sqlProblems('-- nothing here\n', generated)).toEqual(['the file holds no statement']);
  });

  it.each([
    ['CREATE TABLE fin.notes (id int);', 'creates a table'],
    ['ALTER TABLE fin.expenses ADD COLUMN topic text;', 'alters a table'],
    ['ALTER TABLE fin.expenses RENAME TO costs;', 'renames an object'],
    ['CREATE INDEX expenses_note_idx ON fin.expenses (note);', 'creates an index'],
    ['CREATE SCHEMA other;', 'creates a schema'],
    ['DROP TABLE fin.expenses;', 'drops a table'],
    ['CREATE POLICY p ON fin.expenses USING (true);', 'creates a policy'],
    ['CREATE TRIGGER t BEFORE INSERT ON fin.expenses FOR EACH ROW EXECUTE FUNCTION f();', 'creates a trigger on fin.expenses'],
    ['DROP TRIGGER set_updated ON fin.expenses;', 'drops a trigger on fin.expenses'],
    ['CREATE FUNCTION fin.f() RETURNS int LANGUAGE sql AS $$ SELECT 1 $$;', 'creates a function in fin'],
    ['CREATE FUNCTION f() RETURNS int LANGUAGE sql AS $$ SELECT 1 $$;', 'without naming its schema'],
    ['DROP FUNCTION fin.expenses_set_updated();', 'drops a function in fin'],
    ['GRANT SELECT ON fin.expenses TO fin_reader;', 'grants or revokes on fin.expenses'],
    ['REVOKE UPDATE (note) ON fin.expenses FROM fin_writer;', 'grants or revokes on fin.expenses'],
    ['GRANT USAGE ON SCHEMA fin TO fin_reader;', 'grants or revokes on schema fin'],
    ['DO $$ BEGIN CREATE TABLE fin.x (id int); END $$;', 'is a DO block'],
    // Without a schema the table resolves through search_path, so it may be a generated one (PR #141 review)
    ['REVOKE SELECT ON categories FROM fin_reader;', 'grants or revokes on categories without naming its schema'],
    ['CREATE TRIGGER t BEFORE INSERT ON categories FOR EACH ROW EXECUTE FUNCTION sys.f();', 'creates a trigger on categories without naming its schema'],
    ['DROP TRIGGER set_updated ON categories;', 'drops a trigger on categories without naming its schema'],
    ['REVOKE SELECT ON ALL TABLES IN SCHEMA fin FROM fin_reader;', 'grants or revokes on every table in schema fin'],
  ])('refuses %s, which the generators own', async (sql, reason) => {
    const problems = await sqlProblems(`SELECT 1;\n${sql}`, generated);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('statement 2 (line 2)');
    expect(problems[0]).toContain(reason);
  });

  it('allows a trigger or grant on a table the domain does not generate', async () => {
    expect(await sqlProblems('GRANT SELECT ON sys.schema_migrations TO fin_reader;', generated)).toEqual([]);
    expect(await sqlProblems('GRANT SELECT ON ALL TABLES IN SCHEMA sys TO audit_reader;', generated)).toEqual([]);
  });
});
