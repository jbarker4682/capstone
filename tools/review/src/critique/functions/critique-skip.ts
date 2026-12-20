import { existsSync, readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import type { Io } from '../../types.ts';
import { openRecord } from './open-record.ts';
import { parseRecord } from './parse-record.ts';
import { renderRecord } from './render-record.ts';
import { skipRecord } from './skip-record.ts';
import { specTitle } from './spec-title.ts';
import { today } from './today.ts';
import { workingHashes } from './working-hashes.ts';

export async function critiqueSkip(dirArg: string, reason: string, io: Io): Promise<number> {
  const dir = resolve(io.cwd, dirArg);
  const opened = await openRecord(io, dir);
  if (!opened.ok) {
    opened.problems.forEach((line) => io.err(line));
    return 1;
  }
  const recordFile = join(opened.place.dir, 'critique.md');
  const existing = existsSync(recordFile) ? parseRecord(readFileSync(recordFile, 'utf8')) : undefined;
  mkdirSync(opened.place.dir, { recursive: true });
  writeFileSync(recordFile, renderRecord(skipRecord(existing, specTitle(dir), { reason, date: today(io), hashes: workingHashes(dir) })));
  io.out(`critique skipped for ${dirArg}: ${reason}`);
  return 0;
}
