import { z } from 'zod';

// The commands the migration Lambda accepts; its own handler checks the tenant name. reset and recreate are the
// owner's; deploy.yml runs only install and seed (ADR 0064 item 6, deploy-workflow.unit.ts)
const migrateEvent = z.object({
  command: z.enum(['bootstrap', 'migrate', 'install', 'seed', 'reset', 'recreate']),
  tenant: z.string().min(1),
});

export const MIGRATE_COMMANDS: readonly string[] = migrateEvent.shape.command.options;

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
  if (!parsed.success) throw new Error(`invoke-migrate: --command must be one of ${MIGRATE_COMMANDS.join(', ')} and --tenant must be set`);
  return parsed.data;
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
  if (!body.success) return { ok: false, lines: [`${event.command} returned an unexpected body: ${reply.payload}`] };
  return { ok: true, lines: [...body.data.output, `${event.command} ok, trace ${body.data.traceId ?? 'none'}`] };
}
