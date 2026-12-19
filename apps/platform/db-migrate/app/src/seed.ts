import { addExpense, FIN_WRITER, listDataset, softDeleteExpense } from 'platform-shared-fin-data';
import { withDataContext } from 'platform-shared-iam-data';
import { baseOfGroup, createDatabase, sql, type Database, type Queryable } from 'platform-shared-postgres';
import { APP_ID, loginUrl } from './commands.ts';
import type { JobSecrets } from './login-secrets.ts';
import { PERSONA_LOGINS, personaOf, type PersonaLogin, type SampleSet } from './personas.ts';

// The sample data goes in as the chat app writes: through the writer login, in a request context, by the domain
// library, so identity columns and change rows fill as in real use (critique R6-C5, spec 013 FR-015)
const WRITER = baseOfGroup(FIN_WRITER);

/** Marks the rows as sample data, not a release of the job (spec 013 contracts/aws-infra-and-cli.md). */
export const SAMPLE_APP_VERSION = '0.0.0-sample';

const PAGE_SIZE = 200;
const DAY_MS = 86_400_000;

export interface SampleExpense {
  spentOn: string;
  description: string;
  categoryId: string;
  amount: string;
}

/**
 * A persona's sample expenses for the 90 days up to `today` (`YYYY-MM-DD`): the set's items in turn, amounts in the
 * set's range, never in the future. With `local.developer`'s set, the same rows the earlier `dev/sample-expenses.sql`
 * inserted.
 */
export function sampleExpenses(today: string, set: SampleSet): SampleExpense[] {
  const base = Date.parse(`${today}T00:00:00Z`);
  return Array.from({ length: set.count }, (_unused, index) => {
    const n = index + 1;
    const item = set.items[n % set.items.length];
    if (item === undefined) {throw new Error('a sample set with no items');}
    return {
      spentOn: new Date(base - ((n * 37) % 90) * DAY_MS).toISOString().slice(0, 10),
      description: item.description,
      categoryId: item.category,
      amount: ((set.minCents + ((n * 7919) % (set.maxCents - set.minCents))) / 100).toFixed(2),
    };
  });
}

export const seededMessage = (login: string, count: number): string => `${login}: seeded ${count}`;
export const alreadySeededMessage = (login: string, live: number): string => `${login}: already seeded (${live} live sample rows)`;
export const resetMessage = (login: string, inserted: number, softDeleted: number): string =>
  `${login}: reset ${inserted} (soft-deleted ${softDeleted})`;

export interface SeedInput {
  /** The base URL the sample writer's login goes in (ADR 0098). */
  databaseUrl: string;
  tenant: string;
  secrets: JobSecrets;
  traceId: string;
  /** The clock, for tests. */
  now?: Date;
}

const pageQuery = (after: string | null, size: number) => ({ dataset: 'expenses', filters: [], sort: [], page: { size, after } });

function count(row: unknown): number {
  const value: unknown = typeof row === 'object' && row !== null ? Reflect.get(row, 'n') : undefined;
  if (typeof value !== 'number') {throw new TypeError('expected a count');}
  return value;
}

// Row-level security shows the writer only the acting user's rows, so these count and list that user's live expenses.
// The marker column is internal, so listDataset cannot filter on it; the writer group has table SELECT
async function liveSampleCount(tx: Queryable): Promise<number> {
  const [n] = await tx.query(
    sql`SELECT count(*)::integer AS n FROM fin.expenses WHERE deleted_at IS NULL AND created_by_app_version = ${SAMPLE_APP_VERSION}`,
    count,
  );
  return n ?? 0;
}

async function activeRefs(tx: Queryable): Promise<string[]> {
  const refs: string[] = [];
  let after: string | null = null;
  do {
    const page = await listDataset(tx, pageQuery(after, PAGE_SIZE));
    refs.push(...page.rows.map((row) => row.ref));
    after = page.nextCursor;
  } while (after !== null);
  return refs;
}

async function insertSamples(tx: Queryable, set: SampleSet, now: Date): Promise<number> {
  const options = { timeZone: 'UTC', now };
  const rows = sampleExpenses(now.toISOString().slice(0, 10), set);
  for (const values of rows) {await addExpense(tx, values, options);}
  return rows.length;
}

/** Runs `step` as the user, in one transaction of its own. */
type AsUser = <R>(userId: string, step: (tx: Queryable) => Promise<R>) => Promise<R>;

/** Opens the writer login once for the run; each persona's work is then its own transaction in its own context. */
async function asSampleWriter<T>(input: SeedInput, work: (forPersona: AsUser) => Promise<T>): Promise<T> {
  const database: Database = createDatabase({ url: loginUrl(input.databaseUrl, input.tenant, WRITER), password: await input.secrets.login(WRITER) });
  const forPersona: AsUser = (userId, step) =>
    withDataContext(database, { userId, appId: APP_ID, appVersion: SAMPLE_APP_VERSION, traceId: input.traceId }, step);
  try {
    return await work(forPersona);
  } finally {
    await database.close();
  }
}

/**
 * For each persona with a sample set, in registry order: adds the set when the persona has no live sample rows, else
 * adds nothing and says how many there are (a partial set comes back whole only through `reset --persona`). Rows the
 * persona added themselves do not count. Returns one line per persona; running it again adds nothing.
 */
export function runSeed(input: SeedInput): Promise<string[]> {
  return asSampleWriter(input, async (forPersona) => {
    const lines: string[] = [];
    for (const login of PERSONA_LOGINS) {
      const { userId, samples } = personaOf(login);
      if (samples === undefined) {continue;}
      lines.push(
        await forPersona(userId, async (tx) => {
          const live = await liveSampleCount(tx);
          if (live > 0) {return alreadySeededMessage(login, live);}
          return seededMessage(login, await insertSamples(tx, samples, input.now ?? new Date()));
        }),
      );
    }
    return lines;
  });
}

/**
 * Resets `persona`, else every persona reset by default: in one transaction each, soft-deletes every live expense the
 * persona owns, sample or not, then adds the persona's sample set, if it has one. Returns one line per persona. Rows
 * are never deleted: the trigger keeps each as a change row (Principle VI).
 */
export function runReset(input: SeedInput, persona?: PersonaLogin): Promise<string[]> {
  const logins = persona === undefined ? PERSONA_LOGINS.filter((login) => personaOf(login).resetByDefault) : [persona];
  return asSampleWriter(input, async (forPersona) => {
    const lines: string[] = [];
    for (const login of logins) {
      const { userId, samples } = personaOf(login);
      lines.push(
        await forPersona(userId, async (tx) => {
          const refs = await activeRefs(tx);
          for (const ref of refs) {await softDeleteExpense(tx, ref);}
          const inserted = samples === undefined ? 0 : await insertSamples(tx, samples, input.now ?? new Date());
          return resetMessage(login, inserted, refs.length);
        }),
      );
    }
    return lines;
  });
}
