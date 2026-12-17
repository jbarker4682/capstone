import { z } from 'zod';
import type { MessageDescriptor } from '../types.ts';
import { messageDescriptor } from '../zod-schemas/message-descriptor.ts';

const refusalParams = z.object({ message: messageDescriptor });

/** The descriptor a `fieldSchema` issue carries, or undefined for an issue some other schema raised. */
export function fieldRefusal(issue: z.core.$ZodIssue): MessageDescriptor | undefined {
  if (issue.code !== 'custom') {
    return undefined;
  }
  const parsed = refusalParams.safeParse(issue.params);
  return parsed.success ? parsed.data.message : undefined;
}
