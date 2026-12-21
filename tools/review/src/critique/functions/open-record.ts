import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { git } from '../../governance-root/functions/git.ts';
import type { Io } from '../../types.ts';
import { CONSTITUTION, DESIGN_DOCUMENTS, STANDING_RULES } from '../constants.ts';
import { specArtifacts } from './spec-artifacts.ts';
import { recordFolder } from '../../governance-root/functions/record-folder.ts';
import type { Opened } from '../types.ts';

const BASELINE_FILES = [CONSTITUTION, STANDING_RULES] as const;

async function uncommitted(io: Io, dir: string, capstoneRoot?: string): Promise<string[]> {
  // A design document deleted from the working folder is no longer on disk, so git names it too: the index
  // holds an unstaged deletion, HEAD a staged one. -z keeps names unquoted (core.quotePath).
  const names = (output: string) => output.split('\0').filter((name) => name.endsWith('.md'));
  const indexed = names(await git(io, ['ls-files', '-z', '--', ...DESIGN_DOCUMENTS, 'contracts/*.md'], dir));
  const committed = names(await git(io, ['ls-tree', '-r', '-z', '--name-only', 'HEAD', '--', ...DESIGN_DOCUMENTS, 'contracts'], dir));
  const problems: string[] = [];
  for (const name of new Set([...specArtifacts(dir), ...indexed, ...committed])) {
    const missing = !existsSync(join(dir, name));
    if (missing || (await git(io, ['status', '--porcelain', '--', name], dir)) !== '') {
      problems.push(`commit the artifacts first: ${name}`);
    }
  }
  if (capstoneRoot !== undefined) {
    for (const baseline of BASELINE_FILES) {
      const missing = !existsSync(join(capstoneRoot, baseline));
      if (missing || (await git(io, ['status', '--porcelain', '--', baseline], capstoneRoot)) !== '') {
        problems.push(`commit the artifacts first: ${baseline}`);
      }
    }
  }
  return problems;
}

// Before critique-run or critique-skip reads or writes anything: where the record lives, which fails fast without a
// governance root, then the artifacts, which must be committed in capstone; a round also sends the baseline files,
// so critique-run checks those too, while critique-skip sends nothing and does not.
export async function openRecord(io: Io, dir: string, checkBaselines = false): Promise<Opened> {
  const place = await recordFolder(io, dir);
  if (!place.ok) {return { ok: false, problems: [place.problem] };}
  const problems = await uncommitted(io, dir, checkBaselines ? place.capstoneRoot : undefined);
  return problems.length > 0 ? { ok: false, problems } : { ok: true, place };
}
