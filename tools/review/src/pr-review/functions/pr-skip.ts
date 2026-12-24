import type { Io } from '../../types.ts';
import { SKIP } from '../constants.ts';
import { readPr } from './read-pr.ts';
import { writeSection } from './write-section.ts';

export async function prSkip(pr: string, reason: string, io: Io): Promise<number> {
  const { head, body } = await readPr(io, pr);
  return writeSection(io, pr, body, SKIP, `Skipped by owner at ${head}: ${reason.trim()}`);
}
