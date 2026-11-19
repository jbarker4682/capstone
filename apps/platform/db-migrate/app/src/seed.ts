import { addExpense, FIN_WRITER, listDataset, softDeleteExpense } from 'platform-shared-fin-data';
import { LOCAL_USER_ID, withDataContext } from 'platform-shared-iam-data';
import { baseOfGroup, createDatabase, type Queryable } from 'platform-shared-postgres';
import { APP_ID, loginUrl } from './commands.ts';
import { loginPasswordFile } from './secrets.ts';

// The sample data goes in as the chat app writes: through the writer login, in a request context, by the domain
// library, so identity columns and change rows fill as in real use (critique R6-C5, spec 013 FR-015)
const WRITER = baseOfGroup(FIN_WRITER);

/** Marks the rows as sample data, not a release of the job (spec 013 contracts/aws-infra-and-cli.md). */
export const SAMPLE_APP_VERSION = '0.0.0-sample';
export const SAMPLE_COUNT = 60;

const DESCRIPTIONS = ['Groceries', 'Bus pass', 'Rent share', 'Electricity bill', 'Cinema tickets', 'Pharmacy', 'Gift'];
const CATEGORIES = ['Food', 'Transport', 'Housing', 'Utilities', 'Entertainment', 'Health', 'Other'];
const PAGE_SIZE = 200;
const DAY_MS = 86_400_000;

export interface SampleExpense {
  spentOn: string;
  description: string;
  categoryId: string;
  amount: string;
}

function nth(list: readonly string[], n: number): string {
  const value = list[n % list.length];
  if (value === undefined) throw new Error('an empty sample list');
  return value;
}

/**
 * The sample expenses for the 90 days up to `today` (`YYYY-MM-DD`): one category in turn, amounts from 1 to 200,
 * never in the future. The same rows the earlier `dev/sample-expenses.sql` inserted.
 */
export function sampleExpenses(today: string): SampleExpense[] {
  const base = Date.parse(`${today}T00:00:00Z`);
  return Array.from({ length: SAMPLE_COUNT }, (_unused, index) => {
    const n = index + 1;
    return {
      spentOn: new Date(base - ((n * 37) % 90) * DAY_MS).toISOString().slice(0, 10),
      description: nth(DESCRIPTIONS, n),
      categoryId: nth(CATEGORIES, n),
      amount: (1 + ((n * 7919) % 19900) / 100).toFixed(2),
    };
  });
}

export const seededMessage = (count: number): string => `seeded ${count}`;
export const alreadySeededMessage = (active: number): string => `already seeded (${active} active rows)`;
export const resetMessage = (inserted: number, softDeleted: number): string => `reset ${inserted} (soft-deleted ${softDeleted})`;

export interface SeedInput {
  adminUrl: string;
  tenant: string;
  secretsDir: string;
  traceId: string;
  /** The clock, for tests. */
  now?: Date;
}

const pageQuery = (after: string | null, size: number) => ({ dataset: 'expenses', filters: [], sort: [], page: { size, after } });

// Row-level security shows the writer only the acting user's rows, so these count and list that user's live expenses
async function activeCount(tx: Queryable): Promise<number> {
  return (await listDataset(tx, pageQuery(null, 1))).totalRows;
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

async function insertSamples(tx: Queryable, now: Date): Promise<number> {
  const options = { timeZone: 'UTC', now };
  for (const values of sampleExpenses(now.toISOString().slice(0, 10))) await addExpense(tx, values, options);
  return SAMPLE_COUNT;
}

async function asSampleWriter<T>(input: SeedInput, work: (tx: Queryable) => Promise<T>): Promise<T> {
  const database = createDatabase({
    url: loginUrl(input.adminUrl, input.tenant, WRITER),
    passwordFile: loginPasswordFile(input.secretsDir, input.tenant, WRITER),
  });
  const context = { userId: LOCAL_USER_ID, appId: APP_ID, appVersion: SAMPLE_APP_VERSION, traceId: input.traceId };
  try {
    return await withDataContext(database, context, work);
  } finally {
    await database.close();
  }
}

/** Adds the sample expenses unless the user has live ones; returns the line to print. Running it again adds nothing. */
export function runSeed(input: SeedInput): Promise<string> {
  return asSampleWriter(input, async (tx) => {
    const active = await activeCount(tx);
    if (active > 0) return alreadySeededMessage(active);
    return seededMessage(await insertSamples(tx, input.now ?? new Date()));
  });
}

/**
 * Soft-deletes every live expense of the user, then adds the samples, in one transaction; returns the line to print.
 * Rows are never deleted: the trigger keeps each as a change row (Principle VI).
 */
export function runReset(input: SeedInput): Promise<string> {
  return asSampleWriter(input, async (tx) => {
    const refs = await activeRefs(tx);
    for (const ref of refs) await softDeleteExpense(tx, ref);
    return resetMessage(await insertSamples(tx, input.now ?? new Date()), refs.length);
  });
}
