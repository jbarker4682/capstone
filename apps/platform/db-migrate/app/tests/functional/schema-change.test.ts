import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LOCAL_USER_ID, SYSTEM_DB_MIGRATE_USER_ID } from 'platform-shared-iam-data';
import { describeDomain, domainHelperObjects, helperObjects, type HelperObject } from 'platform-shared-iam-data/schema';
import { roleBase, sql, withSettings, type Database, type Queryable } from 'platform-shared-postgres';
import { APP_ID } from '../../src/commands.ts';
import * as fxt from './fixtures/src/schema/index.ts';
import {
  APP_VERSION,
  AUDITOR,
  cleanUp,
  INSTALLED_DOMAINS,
  login,
  migrateFixtureDomain,
  migrateTenant,
  newTenant,
  newTraceId,
  open,
  stageMigrations,
  type Installed,
} from './installed-tenant.ts';
import { schemaRules } from './schema-rules.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const FXT_MIGRATIONS = join(HERE, 'fixtures', 'migrations');
const V1_FILE = '0000_create_fxt_notes_table.sql';
const V2_FILE = '0001_add_topic_column_to_fxt_notes_table_and_alter_fxt_notes_table.sql';

const FXT_DOMAIN = describeDomain(fxt.fxt, FXT_MIGRATIONS, fxt);
const ALL_DOMAINS = [...INSTALLED_DOMAINS, FXT_DOMAIN];

function sha256(text: string): string {
  return createHash('sha256').update(text).digest('hex');
}

function fingerprints(objects: readonly HelperObject[]): { key: unknown; sha256: string }[] {
  return objects.map((object) => ({ key: object.key, sha256: sha256(object.sql) }));
}

function asUser<T>(db: Database, userId: string, work: (tx: Queryable) => Promise<T>): Promise<T> {
  return withSettings(
    db,
    {
      'ctx.user_id': userId,
      'ctx.app_id': APP_ID,
      'ctx.app_version': APP_VERSION,
      'ctx.trace_id': newTraceId(),
    },
    work,
  );
}

interface NoteRow {
  readonly id: string;
  readonly body: string;
  readonly topic: string | null;
}

interface ChangeRow {
  readonly kind: string;
  readonly topic: string | null;
}

function noteRow(row: unknown): NoteRow {
  if (typeof row !== 'object' || row === null) throw new TypeError('expected note row');
  const id: unknown = Reflect.get(row, 'id');
  const body: unknown = Reflect.get(row, 'body');
  const topic: unknown = Reflect.get(row, 'topic');
  if (typeof id !== 'string' || typeof body !== 'string' || (topic !== null && typeof topic !== 'string')) {
    throw new TypeError('unexpected note row shape');
  }
  return { id, body, topic };
}

function changeRow(row: unknown): ChangeRow {
  if (typeof row !== 'object' || row === null) throw new TypeError('expected change row');
  const kind: unknown = Reflect.get(row, 'kind');
  const topic: unknown = Reflect.get(row, 'topic');
  if (typeof kind !== 'string' || (topic !== null && typeof topic !== 'string')) {
    throw new TypeError('unexpected change row shape');
  }
  return { kind, topic };
}

let installedTenant: Promise<Installed> | undefined;
let firstApplied: string[];
let secondApplied: string[];
let keptBeforeUpdate: NoteRow[];
let afterUpdate: NoteRow[];
let changes: ChangeRow[];

async function setupUpgradedTenant(): Promise<Installed> {
  const current = await newTenant(ALL_DOMAINS);
  await migrateTenant(current);

  // Stage 0000 alone first so the initial row is inserted before 0001 adds the topic column
  const stagedV1 = await stageMigrations(FXT_MIGRATIONS, [V1_FILE]);
  firstApplied = await migrateFixtureDomain(current, FXT_DOMAIN.name, stagedV1);

  const writer = open(login(current.tenant, roleBase(FXT_DOMAIN.name, 'writer')));
  await asUser(writer, LOCAL_USER_ID, (tx) =>
    tx.execute(sql`INSERT INTO fxt.notes (body) VALUES ('before upgrade')`),
  );

  // Stage 0000 and 0001 together so compareHistory verifies 0000 and applies only 0001
  const stagedV2 = await stageMigrations(FXT_MIGRATIONS, [V1_FILE, V2_FILE]);
  secondApplied = await migrateFixtureDomain(current, FXT_DOMAIN.name, stagedV2);

  keptBeforeUpdate = await asUser(writer, LOCAL_USER_ID, (tx) =>
    tx.query(sql`SELECT id::text AS id, body, topic FROM fxt.notes`, noteRow),
  );
  const [existing] = keptBeforeUpdate;
  await asUser(writer, LOCAL_USER_ID, (tx) =>
    tx.execute(sql`UPDATE fxt.notes SET topic = 'travel' WHERE id = ${existing?.id ?? '0'}::bigint`),
  );
  afterUpdate = await asUser(writer, LOCAL_USER_ID, (tx) =>
    tx.query(sql`SELECT id::text AS id, body, topic FROM fxt.notes`, noteRow),
  );

  const auditor = open(login(current.tenant, AUDITOR));
  changes = await auditor.query(
    sql`SELECT kind, after ->> 'topic' AS topic FROM fxt.note_changes ORDER BY id`,
    changeRow,
  );
  return current;
}

function upgradedTenant(): Promise<Installed> {
  installedTenant ??= setupUpgradedTenant();
  return installedTenant;
}

afterAll(cleanUp);

describe('schema change on an installed tenant (T059)', () => {
  beforeAll(async () => {
    await upgradedTenant();
  });

  test('the committed fixture migrations match the current schema helpers in tables.json', async () => {
    const raw: unknown = JSON.parse(await readFile(join(FXT_MIGRATIONS, 'tables.json'), 'utf8'));
    if (typeof raw !== 'object' || raw === null) throw new TypeError('expected object in tables.json');
    const tables: unknown = Reflect.get(raw, 'tables');
    if (!Array.isArray(tables)) throw new TypeError('expected tables array in tables.json');
    const byName = new Map(
      tables.flatMap((entry: unknown) => {
        if (typeof entry !== 'object' || entry === null) return [];
        const name: unknown = Reflect.get(entry, 'name');
        const helpers: unknown = Reflect.get(entry, 'helpers');
        return typeof name === 'string' ? [[name, helpers]] : [];
      }),
    );
    expect(Reflect.get(raw, 'helpers')).toEqual(fingerprints(domainHelperObjects([fxt.notes, fxt.noteChanges])));
    expect(byName.get('fxt.notes')).toEqual(fingerprints(helperObjects(fxt.notes)));
    expect(byName.get('fxt.note_changes')).toEqual(fingerprints(helperObjects(fxt.noteChanges)));
  });

  test('applies 0000 before rows exist and only 0001 on the upgrade run, recorded as the migration job', async () => {
    expect(firstApplied).toEqual([`fxt/${V1_FILE}`]);
    expect(secondApplied).toEqual([`fxt/${V2_FILE}`]);
    const current = await upgradedTenant();
    const auditor = open(login(current.tenant, AUDITOR));
    // version is an integer; padded like the file names' prefix
    const recorded = await auditor.query(
      sql`SELECT lpad(version::text, 4, '0') || ' ' || created_by_user_id::text || ' ' || created_by_app_id AS entry
        FROM sys.schema_migrations WHERE domain = 'fxt' ORDER BY version`,
      (row) => String(typeof row === 'object' && row !== null ? Reflect.get(row, 'entry') : ''),
    );
    expect(recorded).toEqual([
      `0000 ${SYSTEM_DB_MIGRATE_USER_ID} ${APP_ID}`,
      `0001 ${SYSTEM_DB_MIGRATE_USER_ID} ${APP_ID}`,
    ]);
  });

  test('keeps existing rows across the column migration and records updates to the new column in note_changes', () => {
    expect(keptBeforeUpdate).toEqual([{ id: '1', body: 'before upgrade', topic: null }]);
    expect(afterUpdate).toEqual([{ id: '1', body: 'before upgrade', topic: 'travel' }]);
    expect(changes).toEqual([
      { kind: 'created', topic: null },
      { kind: 'updated', topic: 'travel' },
    ]);
  });
});

describe('T054 whole-schema catalog rules after the fxt upgrade', () => {
  schemaRules(ALL_DOMAINS, upgradedTenant);
});
