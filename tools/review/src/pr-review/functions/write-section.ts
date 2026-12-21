import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Io } from '../../types.ts';
import { CLOSES } from '../constants.ts';
import { gh } from './gh.ts';
import { replaceSection } from './replace-section.ts';

export async function writeSection(io: Io, pr: string, body: string, heading: string, content: string): Promise<number> {
  const updated = replaceSection(body, heading, content);
  if (!CLOSES.test(updated)) {
    io.err('refusing to edit: Closes #<issue> would be missing');
    return 1;
  }
  const work = mkdtempSync(join(tmpdir(), 'review-pr-'));
  try {
    const file = join(work, 'body.md');
    writeFileSync(file, updated);
    await gh(io, ['pr', 'edit', pr, '--body-file', file]);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
  io.out(`updated ## ${heading} on PR ${pr}`);
  return 0;
}
