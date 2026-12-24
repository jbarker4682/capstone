import type { Io } from '../../types.ts';

export function today(io: Io): string {
  return io.now().toISOString().slice(0, 10);
}
