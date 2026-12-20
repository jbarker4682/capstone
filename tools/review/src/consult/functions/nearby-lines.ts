import type { Manifest } from '../../types.ts';
import type { Anchor } from '../types.ts';
import { foundOn } from './found-on.ts';

// The Grok calibration (2026-11-08) had 9 verbatim quotes cited 1 or 2 lines off: 6 cited a later line of the
// same hard-wrapped bullet or sentence, 2 cited the next bullet (+1), and 1 cited the previous bullet (-1).
// A quote within 2 lines of the cited range is accepted and recorded in `notes` with both `cited` and `found_on`,
// while its cited `line_start` and `line_end` stay unchanged (#134, owner decision D2 / 5B).
const LINE_TOLERANCE = 2;

export function nearbyLines(manifest: Manifest, anchor: Anchor): number[] {
  return foundOn(manifest, anchor).filter((line) => line >= anchor.line_start - LINE_TOLERANCE && line <= anchor.line_end + LINE_TOLERANCE);
}
