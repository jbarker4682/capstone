import { existsSync } from 'node:fs';
import { join, relative } from 'node:path';
import type { GitIo, RecordFolder } from '../types.ts';
import { git } from './git.ts';

const RECORD = 'critique.md';

// The record as its own repository sees it: a problem when critique.md is there with changes no commit holds.
// --ignored, so a record its repository ignores, which no commit can hold, is refused too.
export async function uncommittedRecord(io: GitIo, record: RecordFolder): Promise<string | undefined> {
  const file = join(record.dir, RECORD);
  if (!existsSync(file)) {return undefined;}
  const path = relative(record.root, file);
  const status = await git(io, ['status', '--porcelain', '--ignored', '--', path], record.root);
  return status === '' ? undefined : `commit the critique record first: ${path} has uncommitted changes in ${record.root}`;
}
