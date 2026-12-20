import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Io } from '../../types.ts';
import { ANSWER, FINDINGS } from '../constants.ts';
import { readPr } from './read-pr.ts';
import { writeSection } from './write-section.ts';

export async function prFindings(pr: string, from: string, io: Io): Promise<number> {
  const lines = readFileSync(resolve(io.cwd, from), 'utf8')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '');
  const incomplete = lines.filter((line) => !ANSWER.test(line));
  if (incomplete.length > 0) {
    incomplete.forEach((line) => io.err(`incomplete answer: ${line}`));
    return 1;
  }
  const { head, body } = await readPr(io, pr);
  return writeSection(io, pr, body, FINDINGS, [`Answered at ${head}`, '', ...lines].join('\n'));
}
