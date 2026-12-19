import { parseArgs } from 'node:util';
import type { ChatAuditQuery } from 'platform-shared-chat-data';
import type { AuditQuery } from 'platform-shared-iam-data/schema';

export const USAGE = 'usage: node main.js export --expense <id> | --conversation <uuid> | --user <uuid> | --trace <trace id>';

const EXPENSE_ID = /^[1-9]\d*$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const TRACE_ID = /^[0-9a-f]{32}$/;

/** What to export, as the command's result names it, and the readers' query for it. */
export type ExportArgs =
  | { readonly by: 'expense'; readonly query: { readonly expense: string }; readonly selector: AuditQuery }
  | { readonly by: 'conversation'; readonly query: { readonly conversation: string }; readonly selector: ChatAuditQuery }
  | { readonly by: 'user'; readonly query: { readonly user: string }; readonly selector: AuditQuery }
  | { readonly by: 'trace'; readonly query: { readonly trace: string }; readonly selector: AuditQuery };

function refused(reason: string): Error {
  return new Error(`${reason}\n${USAGE}`);
}

/** `export` with exactly one of `--expense`, `--conversation`, `--user`, or `--trace`; anything else is refused with the usage line. */
export function parseExportArgs(argv: readonly string[]): ExportArgs {
  const [command, ...rest] = argv;
  if (command !== 'export') {throw new Error(USAGE);}
  let values: Record<string, string | boolean | undefined>;
  try {
    ({ values } = parseArgs({
      args: rest,
      options: { expense: { type: 'string' }, conversation: { type: 'string' }, user: { type: 'string' }, trace: { type: 'string' } },
      strict: true,
      allowPositionals: false,
    }));
  } catch (error) {
    // Node's message repeats the unexpected argument, which may be a person's name; only the cause keeps it
    throw new Error(`export takes only --expense, --conversation, --user, or --trace, each with a value\n${USAGE}`, { cause: error });
  }
  const given = Object.entries(values).filter((entry): entry is [string, string] => typeof entry[1] === 'string');
  const [first] = given;
  if (given.length !== 1 || first === undefined) {throw refused('export needs exactly one of --expense, --conversation, --user, or --trace');}
  // An id is not personal data, but the messages still name only the option
  const [option, value] = first;
  if (option === 'expense') {
    if (!EXPENSE_ID.test(value)) {throw refused('--expense must be a positive whole number');}
    return { by: 'expense', query: { expense: value }, selector: { recordId: value } };
  }
  if (option === 'conversation') {
    if (!UUID.test(value)) {throw refused('--conversation must be a lowercase uuid');}
    return { by: 'conversation', query: { conversation: value }, selector: { conversationId: value } };
  }
  if (option === 'user') {
    if (!UUID.test(value)) {throw refused('--user must be a lowercase uuid');}
    return { by: 'user', query: { user: value }, selector: { userId: value } };
  }
  if (!TRACE_ID.test(value)) {throw refused('--trace must be 32 lowercase hex characters');}
  return { by: 'trace', query: { trace: value }, selector: { traceId: value } };
}
