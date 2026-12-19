import { z } from 'zod';
import { ADMIN_MIGRATE_FUNCTION_NAME, MIGRATE_FUNCTION_NAME } from './names.ts';

// The form of a command name only: each migration function's handler checks it against the job's command registry,
// refusing the other function's commands, and checks the tenant name, so this tool holds no list of the job's commands
// (ADR 0095, ADR 0098). deploy.yml runs only migrate and seed, never --admin (ADR 0064, deploy-workflow.unit.ts)
const migrateEvent = z.object({
  command: z.string().regex(/^[a-z][a-z0-9-]*$/),
  tenant: z.string().min(1),
});

export type MigrateEvent = z.infer<typeof migrateEvent>;

/** What `Invoke` returned: the status, the function error kind when it threw, and the response body. */
export interface InvokeReply {
  readonly statusCode: number | undefined;
  readonly functionError: string | undefined;
  readonly payload: string;
}

const okReply = z.object({ status: z.literal('ok'), traceId: z.string().optional(), output: z.array(z.string()) });

export interface InvokeResult {
  readonly ok: boolean;
  readonly lines: readonly string[];
}

/** Checks the flags before anything is invoked. */
export function parseMigrateEvent(input: { command: unknown; tenant: unknown }): MigrateEvent {
  const parsed = migrateEvent.safeParse(input);
  if (!parsed.success) {throw new Error('invoke-migrate: --command must be a command name (lowercase letters, digits and hyphens) and --tenant must be set');}
  return parsed.data;
}

/**
 * The function to invoke: the routine one, or with `--admin` the break-glass admin one, which only the owner runs
 * (ADR 0098). After 14 idle days the admin function's first run may fail while Lambda readies it; run it again.
 */
export function migrateFunctionName(admin: boolean): string {
  return admin ? ADMIN_MIGRATE_FUNCTION_NAME : MIGRATE_FUNCTION_NAME;
}

/**
 * Runs one migration command on the deployed Lambda (contract CI 3.2, T024): fails on a status other than 200 or on
 * any function error, printing the error payload; otherwise prints the job's output lines and the run's trace id.
 */
export async function invokeMigrate(invoke: (event: MigrateEvent) => Promise<InvokeReply>, event: MigrateEvent): Promise<InvokeResult> {
  const reply = await invoke(event);
  if (reply.statusCode !== 200 || reply.functionError !== undefined) {
    return { ok: false, lines: [`${event.command} failed (status ${reply.statusCode ?? 'none'}, ${reply.functionError ?? 'no function error'}): ${reply.payload}`] };
  }
  const body = okReply.safeParse(JSON.parse(reply.payload));
  if (!body.success) {return { ok: false, lines: [`${event.command} returned an unexpected body: ${reply.payload}`] };}
  return { ok: true, lines: [...body.data.output, `${event.command} ok, trace ${body.data.traceId ?? 'none'}`] };
}
