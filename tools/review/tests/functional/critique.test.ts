import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { critiqueRun } from '../../src/critique/functions/critique-run.ts';
import { critiqueSkip } from '../../src/critique/functions/critique-skip.ts';
import { critiqueVerify } from '../../src/critique/functions/critique-verify.ts';
import { addRound } from '../../src/critique/functions/add-round.ts';
import { renderRecord } from '../../src/critique/functions/render-record.ts';
import { field } from '../../src/critique/functions/field.ts';
import { parseRecord } from '../../src/critique/functions/parse-record.ts';
import { artifactHash } from '../../src/critique/functions/artifact-hash.ts';
import type { Hashes } from '../../src/critique/types.ts';
import { ARTIFACTS } from '../../src/critique/constants.ts';
import { CONSTITUTION_VERSION, createRepositories, testIo } from './git-fixtures.ts';

// What real Git adds to the unit tests: the artifacts are checked in capstone and the record in the governance
// repository nested in it, each by its own repository's status.

const SPEC_DIR = 'specs/900-sample';
const RECORD = `${SPEC_DIR}/critique.md`;

function setup() {
  const repositories = createRepositories();
  for (const name of ARTIFACTS) {repositories.write(repositories.capstone, `${SPEC_DIR}/${name}`, `# ${name}\n`);}
  repositories.commit(repositories.capstone);
  const specDir = join(repositories.capstone, SPEC_DIR);
  // The artifacts' hashes as a record holds them, from the files as they are now.
  const hashes = (): Hashes => Object.fromEntries(ARTIFACTS.map((name) => [name, artifactHash(name, readFileSync(join(specDir, name), 'utf8'))]));
  // A record of one finished round with no findings, which critique-verify passes: rendered by the tool itself.
  const finishedRound = (): string =>
    renderRecord(
      addRound(undefined, 'Sample', {
        reviewer: 'A test seat, via tools-review',
        model: 'none',
        date: '2026-12-05',
        reviewedCommit: repositories.git(repositories.capstone, 'rev-parse', 'HEAD'),
        inputs: `${ARTIFACTS.join(', ')} (full text inline), constitution ${CONSTITUTION_VERSION}`,
        hashes: hashes(),
        verdict: 'approve',
        summary: 'Nothing found.',
        findings: [],
      }),
    );
  return { ...repositories, ...testIo(repositories), hashes, finishedRound };
}

type Setup = ReturnType<typeof setup>;

describe('the critique commands across the capstone and governance repositories', () => {
  it('critique-skip writes its record in the governance repository, from artifacts committed in capstone', async () => {
    const t = setup();
    expect(await critiqueSkip(SPEC_DIR, 'reviewer down', t.io)).toBe(0);
    const record = parseRecord(readFileSync(join(t.governance, RECORD), 'utf8'));
    expect(field(record, 'Reason')).toBe('reviewer down');
    expect(record.hashes).toEqual(t.hashes());
    expect(existsSync(join(t.capstone, RECORD))).toBe(false);
    // The record is in the checkout capstone ignores, so capstone has nothing to commit.
    expect(t.git(t.capstone, 'status', '--porcelain')).toBe('');
    expect(t.err).toEqual([]);
  });

  it('critique-verify passes a record committed in the governance repository, read against the artifacts in capstone', async () => {
    const t = setup();
    t.write(t.governance, RECORD, t.finishedRound());
    t.commit(t.governance);
    expect(await critiqueVerify(SPEC_DIR, false, t.io)).toBe(0);
    expect(t.out).toEqual([`critique complete for ${SPEC_DIR} (round 1)`]);

    t.write(t.capstone, `${SPEC_DIR}/plan.md`, '# plan.md, edited\n');
    expect(await critiqueVerify(SPEC_DIR, false, t.io)).toBe(1);
    expect(t.err).toEqual(['plan.md changed since the critique; run a new round']);
  });

  const uncommittedRecords: [string, (t: Setup) => void][] = [
    ['never committed', (t) => t.write(t.governance, RECORD, t.finishedRound())],
    [
      'changed since its commit',
      (t) => {
        t.write(t.governance, RECORD, t.finishedRound());
        t.commit(t.governance);
        t.write(t.governance, RECORD, `${t.finishedRound()}\nAn edit no commit holds.\n`);
      },
    ],
  ];

  it.each(uncommittedRecords)('critique-verify refuses a record %s in the governance repository', async (_case, change) => {
    const t = setup();
    change(t);
    expect(await critiqueVerify(SPEC_DIR, false, t.io)).toBe(1);
    expect(t.err).toEqual([`commit the critique record first: ${RECORD} has uncommitted changes in ${t.governance}`]);
    expect(t.out).toEqual([]);
  });

  it('critique-verify ignores a stale record only in capstone and requires a record in the governance repository', async () => {
    const t = setup();
    t.write(t.capstone, RECORD, t.finishedRound());
    t.commit(t.capstone);
    expect(await critiqueVerify(SPEC_DIR, false, t.io)).toBe(1);
    expect(t.err).toEqual([`No critique for ${SPEC_DIR}; run /review-critique ${SPEC_DIR} first`]);
    expect(t.out).toEqual([]);
    expect(existsSync(join(t.governance, SPEC_DIR))).toBe(false);
  });

  // The baseline files every round sends, edited in capstone without a commit: testIo shuts bws, post and claude, so a
  // run that got past the check would fail on them instead.
  it.each(['docs/ai-workflow/standing-rules.md', '.specify/memory/constitution.md'])(
    'critique-run refuses %s with uncommitted changes in capstone before any seat is called',
    async (baseline) => {
      const t = setup();
      t.write(t.capstone, baseline, '# Edited, never committed\n');
      expect(await critiqueRun(SPEC_DIR, t.io)).toBe(1);
      expect(t.err).toEqual([`commit the artifacts first: ${baseline}`]);
      expect(t.out).toEqual([]);
    },
  );

  it('critique-verify --update-status writes the status in a governance repository that has no commit yet', async () => {
    const t = setup();
    t.write(t.governance, RECORD, t.finishedRound());
    expect(await critiqueVerify(SPEC_DIR, true, t.io)).toBe(0);
    expect(field(parseRecord(readFileSync(join(t.governance, RECORD), 'utf8')), 'Status')).toBe('complete');
    expect(t.err).toEqual([]);
  });
});
