/**
 * The latest of ISO 8601 times as an instant, as it was written; null for none. Compared by `Date.parse`, as the stale
 * check compares them: the tool results and the database can write one instant with another offset or with fewer
 * fractional digits, so text order is not time order (#344).
 */
export function latestIso(times: readonly string[]): string | null {
  let latest: string | null = null;
  for (const time of times) {
    if (latest === null || Date.parse(time) > Date.parse(latest)) {latest = time;}
  }
  return latest;
}
