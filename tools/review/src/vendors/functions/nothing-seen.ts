import { NO_USAGE } from '../constants.ts';
import type { Seen } from '../types.ts';

export function nothingSeen(id: string | undefined): Seen {
  return { usage: NO_USAGE, rawUsage: undefined, id };
}
