import { roleAccessOf } from 'platform-shared-fin-data';
import { failureFields } from 'platform-shared-iam-data';
import type { Logger } from 'platform-shared-logging';
import { sql, type Queryable } from 'platform-shared-postgres';
import { z } from 'zod';
import type { Caller, Resolution } from './auth-strategy.ts';

const personRow = z.object({
  id: z.string(),
  login: z.string(),
  first_name: z.string(),
  last_name: z.string(),
  role_id: z.string(),
  label: z.string(),
});

/**
 * Every active person, or only the one `login` names when it is not null, ordered by login (spec 014): a person (not a
 * system user) whose user, profile and title are not soft-deleted, whose names are filled (`<> ''` also refuses NULL:
 * the columns allow both, and `GET /me` needs both names), and whose role has access in fin (`roleAccessOf`, so no role
 * is named here). Read through the fin reader login, whose iam column grants are `LOGIN_READS`; login orders the list
 * because it is granted and unique, where `created_at` is neither (the seeded personas share one insert's time). One
 * query for both lookups, so the list and the sign-in check never disagree on who is active.
 */
async function activePeople(database: Queryable, login: string | null): Promise<Caller[]> {
  const rows = await database.query(
    sql`SELECT u.id, p.login, p.first_name, p.last_name, p.role_id, t.label
      FROM iam.user_profiles p JOIN iam.users u ON u.id = p.user_id JOIN iam.titles t ON t.id = p.title_id
      WHERE (${login}::text IS NULL OR p.login = ${login}) AND u.kind = 'person' AND u.deleted_at IS NULL
        AND p.deleted_at IS NULL AND t.deleted_at IS NULL AND p.first_name <> '' AND p.last_name <> ''
      ORDER BY p.login`,
    (value) => personRow.parse(value),
  );
  return rows
    .filter((row) => roleAccessOf(row.role_id) !== undefined)
    .map((row) => ({ userId: row.id, login: row.login, firstName: row.first_name, lastName: row.last_name, role: row.role_id, title: row.label }));
}

/**
 * The active person `login` names, or undefined (`activePeople`'s rules). A database error is thrown: the caller turns
 * it into `unavailable`, so an outage never signs anyone out.
 */
export async function findPerson(database: Queryable, login: string): Promise<Caller | undefined> {
  const [person] = await activePeople(database, login);
  return person;
}

/** Every active person, ordered by login (`activePeople`'s rules), for a local run's person switcher. Errors are thrown. */
export function listPeople(database: Queryable): Promise<Caller[]> {
  return activePeople(database, null);
}

/**
 * `findPerson` as a resolution, the step both sign-in options end with: no active person is `unauthorized`, with the
 * login; a failed lookup is `unavailable`, logged by its failure fields only (a message may quote a value).
 */
export async function resolvePerson(people: () => Promise<Queryable>, login: string, logger: Logger): Promise<Resolution> {
  let caller: Caller | undefined;
  try {
    caller = await findPerson(await people(), login);
  } catch (error) {
    logger.warn('person lookup failed', { login, ...failureFields(error) });
    return { ok: false, refusal: { error: 'unavailable', reason: 'lookup_failed', login } };
  }
  if (caller === undefined) {return { ok: false, refusal: { error: 'unauthorized', reason: 'no_active_person', login } };}
  return { ok: true, caller };
}
