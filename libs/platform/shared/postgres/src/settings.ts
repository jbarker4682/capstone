import type { Database, Queryable } from './database.ts';
import { compiledStatement } from './sql.ts';

/** Request-context settings, e.g. `{ 'ctx.user_id': '…' }`; read in SQL with `current_setting`. */
export type Settings = Readonly<Record<string, string>>;

const SETTING_NAME = /^ctx\.[a-z_]+$/;

function checkNames(settings: Settings): [string, string][] {
  const entries = Object.entries(settings);
  for (const [name] of entries) {
    if (!SETTING_NAME.test(name)) {throw new TypeError(`setting name ${name} must match ^ctx\\.[a-z_]+$`);}
  }
  return entries;
}

/**
 * Sets each setting for the open transaction only (`set_config(…, true)`), all in one statement, so a unit of work
 * costs one round trip for its context (spec 011 T049). Names are checked first; the text holds only placeholders
 * and every name and value is a parameter.
 */
export async function setSettings(tx: Queryable, settings: Settings): Promise<void> {
  const entries = checkNames(settings);
  if (entries.length === 0) {return;}
  const calls = entries.map((_entry, index) => `set_config($${2 * index + 1}, $${2 * index + 2}, true)`);
  await tx.execute(compiledStatement(`SELECT ${calls.join(', ')}`, entries.flat()));
}

/**
 * Runs `work` in a transaction that first sets each setting for that transaction only, so a pooled connection never
 * carries them into the next one (spec 011 FR-058). Names are checked before connecting.
 */
export function withSettings<T>(db: Database, settings: Settings, work: (tx: Queryable) => Promise<T>): Promise<T> {
  checkNames(settings);
  return db.transaction(async (tx) => {
    await setSettings(tx, settings);
    return work(tx);
  });
}
