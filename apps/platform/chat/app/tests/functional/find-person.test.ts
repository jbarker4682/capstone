import { randomBytes, randomUUID } from 'node:crypto';
import { ROLE_KEYS } from 'platform-shared-fin-data';
import { roles, SYSTEM_DB_MIGRATE_USER_ID, titles } from 'platform-shared-iam-data';
import { lookupRows } from 'platform-shared-iam-data/schema';
import { createDatabase, DB_MIGRATOR_BASE, sql, withSettings, type Database } from 'platform-shared-postgres';
import { randomSource } from 'tools-test-isolated/generate';
import { z } from 'zod';
import { findPerson, listPeople } from '../../src/auth/find-person.ts';
import { chatTenant, type ChatTenant } from './chat-server.ts';

// The active-person lookup both sign-in options end with, read through the fin reader's login as cli.ts reads it
// (spec 014): every person here is generated, so the lookup is shown to work for anyone, never for one persona

let chat: ChatTenant;
let migrator: Database;
const random = randomSource(Date.now() % 100_000);

const asMigration = () => ({
  'ctx.user_id': SYSTEM_DB_MIGRATE_USER_ID,
  'ctx.app_id': 'platform-db-migrate-app',
  'ctx.app_version': '0.1.0',
  'ctx.trace_id': randomBytes(16).toString('hex'),
});

const migration = (statement: ReturnType<typeof sql>) => withSettings(migrator, asMigration(), (tx) => tx.execute(statement));

interface Person {
  readonly userId: string;
  readonly login: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly role: string;
  readonly titleId: string;
}

/**
 * A new person with a generated login and names, a role with access in fin, and any declared title. `blankNames`
 * stores that value (missing or empty) in both name columns instead.
 */
async function insertPerson(changes: { role?: string; titleId?: string; blankNames?: null | '' } = {}): Promise<Person> {
  const person: Person = {
    userId: randomUUID(),
    login: `p.${randomBytes(6).toString('hex')}`,
    firstName: random.word(3, 10),
    lastName: random.word(3, 10),
    role: changes.role ?? random.pick(ROLE_KEYS),
    titleId: changes.titleId ?? random.pick(lookupRows(titles)).key,
  };
  const named = changes.blankNames === undefined;
  const blank = changes.blankNames ?? null;
  await withSettings(migrator, asMigration(), async (tx) => {
    await tx.execute(sql`INSERT INTO iam.users (id, kind) VALUES (${person.userId}::uuid, 'person')`);
    await tx.execute(
      sql`INSERT INTO iam.user_profiles (user_id, display_name, login, role_id, title_id, first_name, last_name)
        VALUES (${person.userId}::uuid, ${person.login}, ${person.login}, ${person.role}, ${person.titleId},
          ${named ? person.firstName : blank}, ${named ? person.lastName : blank})`,
    );
  });
  return person;
}

const titleLabel = async (titleId: string): Promise<string> => {
  const [row] = await migrator.query(sql`SELECT label FROM iam.titles WHERE id = ${titleId}`, (value) => z.object({ label: z.string() }).parse(value));
  if (row === undefined) {throw new Error('no such title');}
  return row.label;
};

beforeAll(async () => {
  chat = await chatTenant();
  const login = chat.tenant.logins[DB_MIGRATOR_BASE];
  if (login === undefined) {throw new Error('the test tenant lacks the migrator login');}
  migrator = createDatabase(login);
});

afterAll(async () => {
  await migrator.close();
  await chat.close();
});

test(`a person resolves with their role key and their title's label (seed ${random.seed})`, async () => {
  const person = await insertPerson();

  await expect(findPerson(chat.finReader, person.login)).resolves.toEqual({
    userId: person.userId,
    login: person.login,
    firstName: person.firstName,
    lastName: person.lastName,
    role: person.role,
    title: await titleLabel(person.titleId),
  });
});

test('a soft-deleted user is no active person', async () => {
  const person = await insertPerson();
  await migration(sql`UPDATE iam.users SET deleted_at = now() WHERE id = ${person.userId}::uuid`);

  await expect(findPerson(chat.finReader, person.login)).resolves.toBeUndefined();
});

test('a soft-deleted profile is no active person', async () => {
  const person = await insertPerson();
  await migration(sql`UPDATE iam.user_profiles SET deleted_at = now() WHERE user_id = ${person.userId}::uuid`);

  await expect(findPerson(chat.finReader, person.login)).resolves.toBeUndefined();
});

test('a person whose title is soft-deleted is no active person', async () => {
  const titleId = `t_${randomBytes(4).toString('hex')}`;
  await migration(sql`INSERT INTO iam.titles (id, label) VALUES (${titleId}, ${`Title ${titleId}`})`);
  const person = await insertPerson({ titleId });
  await migration(sql`UPDATE iam.titles SET deleted_at = now() WHERE id = ${titleId}`);

  await expect(findPerson(chat.finReader, person.login)).resolves.toBeUndefined();
});

const blankNameCases: ReadonlyArray<readonly [string, null | '']> = [
  ['missing', null],
  ['empty', ''],
];

test.each(blankNameCases)('a person whose names are %s is no active person', async (_kind, blankNames) => {
  const person = await insertPerson({ blankNames });

  await expect(findPerson(chat.finReader, person.login)).resolves.toBeUndefined();
});

// The roles iam declares that fin gives no access
const noAccessRoles = (): string[] =>
  lookupRows(roles)
    .map((row) => row.key)
    .filter((key) => !ROLE_KEYS.some((role) => role === key));

test(`a role with no access in fin is no active person (seed ${random.seed})`, async () => {
  const person = await insertPerson({ role: random.pick(noAccessRoles()) });

  await expect(findPerson(chat.finReader, person.login)).resolves.toBeUndefined();
});

test('a system user is no active person', async () => {
  const [system] = await migrator.query(sql`SELECT login FROM iam.user_profiles WHERE user_id = ${SYSTEM_DB_MIGRATE_USER_ID}::uuid`, (value) =>
    z.object({ login: z.string() }).parse(value),
  );
  if (system === undefined) {throw new Error('the migration user has no profile');}

  await expect(findPerson(chat.finReader, system.login)).resolves.toBeUndefined();
});

test('an unknown login is no active person', async () => {
  await expect(findPerson(chat.finReader, `unknown.${randomBytes(6).toString('hex')}`)).resolves.toBeUndefined();
});

test(`the person list holds each active person, ordered by login, and leaves out every inactive one (seed ${random.seed})`, async () => {
  const active = [await insertPerson(), await insertPerson()];
  const deletedUser = await insertPerson();
  await migration(sql`UPDATE iam.users SET deleted_at = now() WHERE id = ${deletedUser.userId}::uuid`);
  const deletedProfile = await insertPerson();
  await migration(sql`UPDATE iam.user_profiles SET deleted_at = now() WHERE user_id = ${deletedProfile.userId}::uuid`);
  const noAccess = await insertPerson({ role: random.pick(noAccessRoles()) });
  const unnamed = await insertPerson({ blankNames: '' });
  const system = await migrator.query(sql`SELECT login FROM iam.user_profiles p JOIN iam.users u ON u.id = p.user_id WHERE u.kind <> 'person'`, (value) =>
    z.object({ login: z.string() }).parse(value),
  );

  const listed = await listPeople(chat.finReader);
  const logins = listed.map((person) => person.login);

  for (const person of active) {expect(logins).toContain(person.login);}
  for (const login of [deletedUser, deletedProfile, noAccess, unnamed].map((person) => person.login)) {expect(logins).not.toContain(login);}
  expect(system).not.toEqual([]);
  for (const { login } of system) {expect(logins).not.toContain(login);}
  // Logins are unique, so no two compare equal
  expect(logins).toEqual([...logins].sort((left, right) => (left < right ? -1 : 1)));
  // The list and the sign-in lookup agree on everyone listed
  await expect(Promise.all(logins.map((login) => findPerson(chat.finReader, login)))).resolves.toEqual(listed);
});
