import type { DatabaseConfig } from './config.ts';
import { createDatabase, type Database } from './database.ts';

/** A pool made on first use from a config read then, such as one whose password comes from a secret source. */
export interface LazyDatabase {
  /** The pool; the first call reads the config and makes it, and later calls share it. */
  get(): Promise<Database>;
  /** Closes the pool if one was made. */
  close(): Promise<void>;
}

/**
 * Makes the pool on the first `get`, so a service starts (and answers `/health`) before its secrets are reachable. A
 * failed read or a refused config is not kept, so the next `get` tries again (ADR 0089).
 */
export function lazyDatabase(configOf: () => Promise<DatabaseConfig>): LazyDatabase {
  let made: Promise<Database> | undefined;
  return {
    get() {
      made ??= configOf()
        .then(createDatabase)
        .catch((error: unknown) => {
          made = undefined;
          throw error;
        });
      return made;
    },
    async close() {
      const pending = made;
      made = undefined;
      if (pending === undefined) {return;}
      const database = await pending.catch(() => undefined);
      await database?.close();
    },
  };
}
