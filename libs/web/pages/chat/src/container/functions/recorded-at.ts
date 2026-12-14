import type { TurnEntry } from '../types.ts';

/**
 * Returns the ISO-8601 timestamp when the service recorded a turn entry,
 * or `undefined` while it is pending or when its request failed before recording.
 */
export function recordedAt(entry: TurnEntry): string | undefined {
  switch (entry.state) {
    case 'answered': {
      return entry.turn.createdAt;
    }

    case 'failed': {
      return entry.createdAt;
    }

    case 'pending': {
      return undefined;
    }
  }
}
