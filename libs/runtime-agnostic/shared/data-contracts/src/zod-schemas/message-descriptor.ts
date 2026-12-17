import { z } from 'zod';
import type { MessageDescriptor } from '../types.ts';

/** A `MessageDescriptor` on the wire, a value of which may be another descriptor. */
export const messageDescriptor: z.ZodType<MessageDescriptor> = z.strictObject({
  id: z.string().min(1),
  values: z.record(z.string(), z.union([z.string(), z.number(), z.lazy(() => messageDescriptor)])).optional(),
  defaultMessage: z.string().optional(),
});
