import { CONSULT_SEATS } from '../../consult/constants.ts';
import type { ParsedRecord } from '../types.ts';
import { closes } from './closes.ts';
import { roundReviewers } from './round-reviewers.ts';

// The rounds in the latest review cycle. A round continues the cycle when the round before it left findings
// changed or open; after a round that closed its cycle, a new round reviews a later approved change and starts
// at 1, so the cap bounds the fix-and-review loop, not the spec's life (#116). Rounds from before ADR 0047 do
// not count.
export function cycleRounds(record: ParsedRecord | undefined): number {
  if (record === undefined) {return 0;}
  const reviewers = roundReviewers(record);
  let rounds = 0;
  for (const [index, reviewer] of reviewers.entries()) {
    // Rounds recorded before #134 name the chat-endpoint Gemini as Gemini (Google API).
    if (!CONSULT_SEATS.some((known) => reviewer.includes(known.label)) && !reviewer.includes('Gemini (Google API)')) {break;}
    rounds += 1;
    const older = record.rounds[index + 1];
    if (older === undefined || closes(older)) {break;}
  }
  return rounds;
}
