import { sql, type Queryable } from '../../../src/index.ts';

export interface SampleRecord {
  id: number;
  name: string;
  document: unknown;
  createdAt: Date;
}

/** Creates `sample_records` as data-model.md describes it, without the migration runner (User Story 2). */
export async function createSampleTable(db: Queryable): Promise<void> {
  await db.execute(sql`
    CREATE TABLE sample_records (
      id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      name text NOT NULL UNIQUE,
      document jsonb NOT NULL DEFAULT '{}',
      created_at timestamptz NOT NULL DEFAULT now()
    )
  `);
  await db.execute(sql`CREATE INDEX sample_records_document_idx ON sample_records USING gin (document)`);
}

export function parseSampleRecord(row: unknown): SampleRecord {
  if (
    typeof row === 'object' &&
    row !== null &&
    'id' in row &&
    typeof row.id === 'number' &&
    'name' in row &&
    typeof row.name === 'string' &&
    'document' in row &&
    'created_at' in row &&
    row.created_at instanceof Date
  ) {
    return { id: row.id, name: row.name, document: row.document, createdAt: row.created_at };
  }
  throw new TypeError('row is not a sample record');
}

/** Narrows a single-column row, e.g. `SELECT count(*)::int AS value`. */
export function parseValue(row: unknown): unknown {
  if (typeof row === 'object' && row !== null && 'value' in row) {return row.value;}
  throw new TypeError('row has no value column');
}
