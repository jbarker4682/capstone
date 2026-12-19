import type { CheckedLogin } from './check-logins.ts';

export interface Report {
  readonly ok: boolean;
  readonly text: string;
}

const two = (n: number): string => String(n).padStart(2, '0');

/** HH:MM today, else YYYY-MM-DD HH:MM, in local time */
function when(date: Date, now: Date): string {
  const time = `${two(date.getHours())}:${two(date.getMinutes())}`;
  return date.toDateString() === now.toDateString() ? time : `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())} ${time}`;
}

function lineOf(result: CheckedLogin, width: number, now: Date): string[] {
  const key = result.key.padEnd(width);
  if (!result.status.ok) {
    return [`FAIL  ${key}  ${result.account.title}: ${result.status.problem ?? 'check failed'}`, `      ${' '.repeat(width)}  fix: ${result.account.fix.say}`];
  }
  const how = result.fromCache ? 'cached' : 'checked now';
  const status = result.cachedUntil === undefined ? how : `${how}, until ${when(result.cachedUntil, now)}`;
  return [`ok    ${key}  ${result.status.identity}  (${status})`];
}

/**
 * The text for the owner and the agent hook: one line per account, and each invalid login's problem and fix.
 * Agents cannot finish an interactive login, so a refusal tells the owner to run the fix.
 */
export function report(results: readonly CheckedLogin[], options: { readonly refusing: boolean; readonly now: Date }): Report {
  const failed = results.filter((result) => !result.status.ok);
  const width = Math.max(0, ...results.map((result) => result.key.length));
  const lines = results.flatMap((result) => lineOf(result, width, options.now));
  if (failed.length === 0) {return { ok: true, text: lines.join('\n') };}
  const count = failed.length === 1 ? '1 login is' : `${failed.length} logins are`;
  const head = options.refusing ? `Login check refused this command (#288): ${count} not valid.` : `Login check: ${count} not valid.`;
  const tail = 'Run the fix in your terminal (in Claude Code: ! <fix>), then retry.';
  return { ok: false, text: [head, ...lines, tail].join('\n') };
}
