import { z } from 'zod';
import type { AuditValue } from '../types.ts';

/** Change-row kinds (data-model.md "Change tables"). */
export const auditAction = z.enum(['created', 'updated', 'soft_deleted']);
export type AuditAction = z.infer<typeof auditAction>;

/** A stored value as the audit export carries it: text, null, or an object of them (`AuditValue`). */
export const auditValue: z.ZodType<AuditValue> = z.lazy(() => z.union([z.string(), z.null(), z.record(z.string(), auditValue)]));

/** One event of the audit export (contracts/cli.md "platform-audit-app"). */
export const auditEvent = z.strictObject({
  at: z.iso.datetime({ offset: true }),
  schema: z.string().regex(/^[a-z]{3,4}$/),
  table: z.string().min(1),
  recordId: z.string().min(1),
  action: auditAction,
  identity: z.strictObject({
    userId: z.uuid(),
    /** The display name from `iam.user_profiles`, beside the stable id. */
    userName: z.string().min(1),
    appId: z.string().min(1),
    appVersion: z.string().min(1),
    dbRole: z.string().min(1),
  }),
  traceId: z.string().regex(/^[0-9a-f]{32}$/),
  spanId: z.string().regex(/^[0-9a-f]{16}$/).nullable(),
  values: z.record(z.string(), auditValue),
});
export type AuditEvent = z.infer<typeof auditEvent>;
