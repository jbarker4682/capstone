import { formatAsOf } from '../../features/a2ui/format-value.ts';
import { TURN_TIME_STYLE } from '../styles.ts';
import type { TurnTimeProps } from '../types.ts';

/**
 * Displays when the service recorded a turn in the reader's local date and time,
 * or nothing when the turn was never recorded.
 */
export function TurnTime({ at }: TurnTimeProps) {
  if (at === undefined) {
    return null;
  }

  return (
    <p style={TURN_TIME_STYLE}>
      <time dateTime={at}>{formatAsOf(at)}</time>
    </p>
  );
}
