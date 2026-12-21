import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { ARTIFACTS, CONSTITUTION, ROUND_CAP } from '../constants.ts';
import { notRepository } from '../../governance-root/functions/not-repository.ts';
import { recordFolder } from '../../governance-root/functions/record-folder.ts';
import { uncommittedRecord } from '../../governance-root/functions/uncommitted-record.ts';
import type { Io } from '../../types.ts';
import { cycleRounds } from './cycle-rounds.ts';
import { field } from './field.ts';
import { parseRecord } from './parse-record.ts';
import { renderRecord } from './render-record.ts';
import { resolved } from './resolved.ts';
import { setStatus } from './set-status.ts';
import { workingHashes } from './working-hashes.ts';

// "Note (rule 4): …", "Note (rule 4 and rule 3): …", "Contention (reviews/round-3-contentions-grok.md, R3-C5): …",
// "Contention (reviews/round-3-contentions-grok.md, R3-C10), partly: …". The four rules are numbered 1 to 4.
const KEPT_REASON = /^(Note \(rule [1-4](?: and rule [1-4])*\): |Contention \([^,()]+\.md, R\d+-C\d+\)[,:] )/;

function specNumber(dir: string): number | undefined {
  const match = /^(\d{3})-/.exec(basename(dir));
  return match?.[1] === undefined ? undefined : Number(match[1]);
}

// The constitution version a spec is checked against: the nearest .specify/memory/constitution.md above it.
function currentConstitutionVersion(dir: string): string | undefined {
  for (let folder = dir; ; folder = dirname(folder)) {
    const file = join(folder, CONSTITUTION);
    if (existsSync(file)) {return /\*\*Version\*\*: (\S+)/.exec(readFileSync(file, 'utf8'))?.[1];}
    if (dirname(folder) === folder) {return undefined;}
  }
}

function verifyRecord(dir: string, recordDir: string, dirArg: string): { lines: string[]; pass: boolean; skipped: boolean } {
  const recordFile = join(recordDir, 'critique.md');
  const number = specNumber(dir);
  if (!existsSync(recordFile)) {
    if (number !== undefined && number < 8) {return { lines: [`no critique required for ${dirArg}`], pass: true, skipped: false };}
    return { lines: [`No critique for ${dirArg}; run /review-critique ${dirArg} first`], pass: false, skipped: false };
  }

  const record = parseRecord(readFileSync(recordFile, 'utf8'));
  const now = workingHashes(dir);
  const stale = [
    ...Object.keys(now).flatMap((name) => {
      const recorded = record.hashes[name];
      // Records from before ADR 0044 hold only the three required hashes, so their design documents are not covered.
      if (recorded === undefined && !ARTIFACTS.some((artifact) => artifact === name)) {return [`${name} is not covered by the critique; run a new round`];}
      return recorded === now[name] ? [] : [`${name} changed since the critique; run a new round`];
    }),
    ...Object.keys(record.hashes)
      .filter((name) => now[name] === undefined)
      .map((name) => `${name} was removed since the critique; run a new round`),
  ];
  if (stale.length > 0) {return { lines: stale, pass: false, skipped: false };}

  const reviewedVersion = /constitution (\S+)/.exec(field(record, 'Inputs') ?? '')?.[1];
  if (reviewedVersion !== undefined && reviewedVersion !== currentConstitutionVersion(dir)) {
    return { lines: ['constitution changed since the critique; run a new round'], pass: false, skipped: false };
  }

  if (field(record, 'Status') === 'skipped') {
    return { lines: [`critique skipped by owner: ${field(record, 'Reason') ?? ''}`], pass: true, skipped: true };
  }
  if (record.rounds.length === 0) {
    return { lines: [`critique.md has no rounds; run /review-critique ${dirArg}`], pass: false, skipped: false };
  }

  const latest = record.rounds[0];
  if (number !== undefined && number >= 8 && !(field(record, 'Reviewer') ?? '').endsWith('via tools-review')) {
    return { lines: [`round ${latest?.number ?? '?'} was not run by tools-review; run /review-critique ${dirArg}`], pass: false, skipped: false };
  }

  // A resolution counts only with its reason (data-model.md: Reason is required); a backlog resolution only
  // with the issue that holds it.
  const unresolved = record.rounds.flatMap((round) => round.findings).filter((f) => !resolved(f.resolution, f.reason));
  if (unresolved.length > 0) {
    return { lines: [`unresolved findings: ${unresolved.map((f) => f.id).join(', ')}`], pass: false, skipped: false };
  }

  // A kept finding is a note naming the triage test it fails, or a contention naming its record
  // (docs/ai-workflow/owner-communication.md, ADR 0066). Rounds triaged before the rule are not checked.
  const unformatted = (latest?.findings ?? []).filter((f) => f.resolution === 'kept' && !KEPT_REASON.test(f.reason));
  if (unformatted.length > 0) {
    return {
      lines: [`kept reasons in round ${latest?.number ?? '?'} must start with "Note (rule N): " or "Contention (<record file>, <finding id>): ": ${unformatted.map((f) => f.id).join(', ')}`],
      pass: false,
      skipped: false,
    };
  }

  if (latest?.findings.some((f) => f.resolution === 'changed') === true) {
    if (cycleRounds(record) >= ROUND_CAP) {
      return { lines: [`round ${latest.number} is review round ${ROUND_CAP} of ${ROUND_CAP}: resolve its findings kept or backlog (with an issue), not changed`], pass: false, skipped: false };
    }
    return { lines: [`Critique round ${latest.number} changed the artifacts; run the next round`], pass: false, skipped: false };
  }

  return { lines: [`critique complete for ${dirArg} (round ${latest?.number ?? '?'})`], pass: true, skipped: false };
}

export async function critiqueVerify(dirArg: string, updateStatus: boolean, io: Io): Promise<number> {
  const dir = resolve(io.cwd, dirArg);
  const place = await recordFolder(io, dir);
  if (!place.ok) {
    io.err(place.problem);
    return 1;
  }
  // --update-status writes the status the review-critique skill commits next, so it needs a repository to commit to
  // and no clean record; every other verify reads the record as a gate, so it must be what its repository holds.
  const refused = updateStatus ? await notRepository(io, place.root) : await uncommittedRecord(io, place);
  if (refused !== undefined) {
    io.err(refused);
    return 1;
  }
  const { lines, pass, skipped } = verifyRecord(dir, place.dir, dirArg);
  lines.forEach((line) => (pass ? io.out(line) : io.err(line)));

  const recordFile = join(place.dir, 'critique.md');
  if (updateStatus && !skipped && existsSync(recordFile)) {
    const record = parseRecord(readFileSync(recordFile, 'utf8'));
    if (field(record, 'Status') !== 'skipped') {
      writeFileSync(recordFile, renderRecord(setStatus(record, pass ? 'complete' : 'open')));
    }
  }
  return pass ? 0 : 1;
}
