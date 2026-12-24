import { createHash } from 'node:crypto';
import { MigrationError } from '../errors.ts';
import { compareHistory, parseMigrations, type AppliedMigration, type MigrationFile } from '../migration-files.ts';

function migrationError(run: () => unknown): MigrationError {
  try {
    run();
  } catch (error) {
    if (error instanceof MigrationError) {return error;}
    throw error;
  }
  throw new Error('expected a MigrationError');
}

function entry(fileName: string, content = `-- ${fileName}`): { fileName: string; content: string } {
  return { fileName, content };
}

function appliedFrom(file: MigrationFile): AppliedMigration {
  return { version: file.version, name: file.name, checksum: file.checksum };
}

describe('parseMigrations', () => {
  it('parses version, name, and checksum, sorted by version', () => {
    const files = parseMigrations([entry('0002_add_v2_column.sql', 'SELECT 2;'), entry('0001_create.sql', 'SELECT 1;')]);
    expect(files.map(({ fileName, version, name }) => ({ fileName, version, name }))).toEqual([
      { fileName: '0001_create.sql', version: 1, name: 'create' },
      { fileName: '0002_add_v2_column.sql', version: 2, name: 'add_v2_column' },
    ]);
    expect(files[0]?.checksum).toBe(createHash('sha256').update('SELECT 1;').digest('hex'));
  });

  it('ignores files that are not .sql', () => {
    expect(parseMigrations([entry('README.md'), entry('0001_create.sql')]).map((file) => file.fileName)).toEqual([
      '0001_create.sql',
    ]);
  });

  it.each(['1_create.sql', '0001-create.sql', '0001_Create.sql', '0001_.sql', '0001_create__table.sql'])(
    'rejects a .sql file named %s',
    (fileName) => {
      expect(migrationError(() => parseMigrations([entry(fileName)])).migration).toBe(fileName);
    },
  );

  it('rejects a repeated version', () => {
    const error = migrationError(() => parseMigrations([entry('0001_create.sql'), entry('0001_other.sql')]));
    expect(error.migration).toBe('0001_other.sql');
  });
});

describe('compareHistory', () => {
  const [first, second, third] = parseMigrations([
    entry('0001_create.sql'),
    entry('0002_add.sql'),
    entry('0003_more.sql'),
  ]);
  if (!first || !second || !third) {throw new Error('fixture files did not parse');}

  it('returns every file when nothing is applied', () => {
    expect(compareHistory([first, second], [])).toEqual([first, second]);
  });

  it('returns only the files not yet applied', () => {
    expect(compareHistory([first, second, third], [appliedFrom(first)])).toEqual([second, third]);
  });

  it('names a recorded migration that is missing from the folder', () => {
    expect(migrationError(() => compareHistory([second], [appliedFrom(first)])).migration).toBe('0001_create.sql');
  });

  it('names an applied file whose content changed', () => {
    const changed = { ...appliedFrom(first), checksum: 'different' };
    expect(migrationError(() => compareHistory([first], [changed])).migration).toBe('0001_create.sql');
  });

  it('names a pending file older than an applied one', () => {
    const error = migrationError(() => compareHistory([first, second, third], [appliedFrom(first), appliedFrom(third)]));
    expect(error.migration).toBe('0002_add.sql');
  });
});
