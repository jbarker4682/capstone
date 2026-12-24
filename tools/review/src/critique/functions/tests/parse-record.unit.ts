import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { skipRecord } from '../skip-record.ts';
import { addRound } from '../add-round.ts';
import { roundReviewers } from '../round-reviewers.ts';
import { setStatus } from '../set-status.ts';
import { renderRecord } from '../render-record.ts';
import { field } from '../field.ts';
import { parseRecord } from '../parse-record.ts';
import { gitBlobHash } from '../git-blob-hash.ts';
import type { NewRound } from '../../types.ts';

const fixture = readFileSync(join(import.meta.dirname, '../../../../tests/unit/fixtures/critique-008-round5.md'), 'utf8');

const HASHES = { 'spec.md': 'a'.repeat(40), 'plan.md': 'b'.repeat(40), 'tasks.md': 'c'.repeat(40) };

function newRound(findings: NewRound['findings']): NewRound {
  return {
    reviewer: 'Grok Build (xAI), grok CLI 1.0.62, via tools-review',
    model: 'grok-4.6-build',
    date: '2026-10-22',
    reviewedCommit: 'd'.repeat(40),
    inputs: 'spec.md, plan.md, tasks.md (full text), constitution 1.7.0',
    hashes: HASHES,
    verdict: 'needs-attention',
    summary: 'One finding.',
    findings,
  };
}

describe('critique record', () => {
  it('reads the spec 008 record and writes it back unchanged', () => {
    const record = parseRecord(fixture);
    expect(record.rounds.map((round) => round.number)).toEqual([5, 4, 3, 2, 1]);
    expect(record.rounds.flatMap((round) => round.findings)).toHaveLength(22);
    expect(record.rounds.flatMap((round) => round.findings).every((f) => f.resolution === 'changed' || f.resolution === 'kept')).toBe(true);
    expect(record.hashes['plan.md']).toBe('fa30124396c7c8e8483405d1461922000c7c150e');
    expect(renderRecord(record)).toBe(fixture);
  });

  it.each(['contracts/review-cli.md', 'contracts/API_v1.2.md'])('reads the design document hash %s and writes it back in place', (name) => {
    const text = fixture.replace(/^( {2}- tasks\.md: [0-9a-f]+)$/m, `$1\n  - ${name}: ${'e'.repeat(40)}`);
    const record = parseRecord(text);
    expect(record.hashes[name]).toBe('e'.repeat(40));
    expect(field(record, 'Verdict')).toBe(field(parseRecord(fixture), 'Verdict'));
    expect(renderRecord(record)).toBe(text);
  });

  it('adds a round with ? cells and keeps every earlier table', () => {
    const before = parseRecord(fixture);
    const after = parseRecord(renderRecord(addRound(before, 'unused', newRound([{ reviewer: 'Grok', severity: 'high', title: 'Gap', location: 'plan.md:1-2' }]))));

    expect(after.rounds.map((round) => round.number)).toEqual([6, 5, 4, 3, 2, 1]);
    expect(after.rounds[0]?.findings).toEqual([
      { id: 'R6-C1', reviewer: 'Grok', severity: 'high', title: 'Gap', location: 'plan.md:1-2', resolution: '?', reason: '?' },
    ]);
    expect(after.rounds.slice(1).map((round) => round.findings)).toEqual(before.rounds.map((round) => round.findings));
    expect(after.rounds[1]?.text).toContain('- **Model**: grok-4.7-build **Date**: 2026-10-22');
    expect(field(after, 'Status')).toBe('open');
    expect(field(after, 'Reviewer')).toMatch(/via tools-review$/);
    expect(after.hashes).toEqual(HASHES);
  });

  it('writes No findings. for an empty round, and the earlier ? cells stay', () => {
    const first = addRound(undefined, 'AI review agents', newRound([{ reviewer: 'Gemini', severity: 'low', title: 'Open', location: 'spec.md:3-3' }]));
    const second = parseRecord(renderRecord(addRound(parseRecord(renderRecord(first)), 'unused', newRound([]))));

    expect(second.rounds[0]?.text).toContain('No findings.');
    expect(second.rounds[1]?.findings[0]?.resolution).toBe('?');
  });

  it('keeps a title with | and a newline in one cell', () => {
    const record = parseRecord(renderRecord(addRound(undefined, 'T', newRound([{ reviewer: 'Grok', severity: 'medium', title: 'Handle A | B\nand C', location: 'tasks.md:4-5' }]))));
    expect(record.rounds[0]?.findings[0]).toMatchObject({ title: 'Handle A | B and C', location: 'tasks.md:4-5', resolution: '?' });
  });

  it('writes a skip record with its reason and hashes', () => {
    const record = parseRecord(renderRecord(skipRecord(undefined, 'T', { reason: 'reviewer down', date: '2026-10-22', hashes: HASHES })));
    expect(field(record, 'Status')).toBe('skipped');
    expect(field(record, 'Reason')).toBe('reviewer down');
    expect(record.hashes).toEqual(HASHES);
  });

  it('keeps the latest round details when a skip replaces the header', () => {
    const record = parseRecord(renderRecord(skipRecord(parseRecord(fixture), 'unused', { reason: 'reviewer down', date: '2026-10-23', hashes: HASHES })));
    expect(record.rounds[0]?.text).toContain('- **Model**: grok-4.7-build **Date**: 2026-10-22');
  });

  it('writes the reviewer of each finding and reads it back', () => {
    const record = parseRecord(renderRecord(addRound(undefined, 'T', newRound([
      { reviewer: 'Grok', severity: 'high', title: 'A', location: 'plan.md:1-1' },
      { reviewer: 'Gemini', severity: 'low', title: 'B', location: 'spec.md:2-3' },
    ]))));
    expect(record.rounds[0]?.text).toContain('| ID | Reviewer | Severity | Title | Location | Resolution | Reason |');
    expect(record.rounds[0]?.findings.map((f) => [f.id, f.reviewer, f.title])).toEqual([['R1-C1', 'Grok', 'A'], ['R1-C2', 'Gemini', 'B']]);
  });

  it("writes a round's notes under ### Notes, never as findings, and reads the record back unchanged", () => {
    const notes = [{ reviewer: 'Grok', text: 'A wording point.' }, { reviewer: 'Gemini', text: 'Two\nlines.' }];
    const text = renderRecord(addRound(parseRecord(fixture), 'unused', { ...newRound([{ reviewer: 'Grok', severity: 'high', title: 'Gap', location: 'plan.md:1-2' }]), notes }));
    const record = parseRecord(text);

    expect(record.rounds[0]?.text).toContain('### Notes\n\n- (Grok) A wording point.\n- (Gemini) Two lines.');
    expect(record.rounds[0]?.findings.map((f) => f.title)).toEqual(['Gap']);
    expect(renderRecord(record)).toBe(text);
    // The next round leaves the notes in the round that had them.
    const next = parseRecord(renderRecord(addRound(record, 'unused', newRound([]))));
    expect(next.rounds[1]?.text).toContain('### Notes');
    expect(next.rounds[1]?.findings).toEqual(record.rounds[0]?.findings);
  });

  it('reads rows from before the Reviewer column with an empty reviewer', () => {
    expect(parseRecord(fixture).rounds[0]?.findings[0]).toMatchObject({ id: 'R5-C1', reviewer: '' });
  });

  it('names who reviewed each round, newest first', () => {
    const first = addRound(parseRecord(fixture), 'unused', { ...newRound([]), reviewer: 'Grok (xAI API), Gemini (Google API), via tools-review' });
    const second = parseRecord(renderRecord(addRound(parseRecord(renderRecord(first)), 'unused', { ...newRound([]), reviewer: 'Gemini (Google API), via tools-review' })));
    // Round 5 gained its one-line header (with the Reviewer field) when round 6 was added; round 4's predates it.
    expect(roundReviewers(second).slice(0, 4)).toEqual([
      'Gemini (Google API), via tools-review',
      'Grok (xAI API), Gemini (Google API), via tools-review',
      field(parseRecord(fixture), 'Reviewer'),
      '',
    ]);

    const skipped = parseRecord(renderRecord(skipRecord(second, 'unused', { reason: 'down', date: '2026-11-03', hashes: HASHES })));
    expect(roundReviewers(skipped)[0]).toBe('Gemini (Google API), via tools-review');
  });

  it('rejects a finding row it cannot read', () => {
    const indented = fixture.replace(/^\| R5-C1 \|/m, '  | R5-C1 |');
    expect(() => parseRecord(indented)).toThrow(/^unrecognized finding row: {3}\| R5-C1 \|/);
  });

  it('changes only the status line', () => {
    const updated = renderRecord(setStatus(parseRecord(fixture), 'complete'));
    expect(updated).toBe(fixture.replace('- **Status**: open', '- **Status**: complete'));
  });

  it('hashes a file the way git hash-object does', () => {
    const file = join(mkdtempSync(join(tmpdir(), 'review-hash-')), 'plan.md');
    writeFileSync(file, '# Plan\n\nline | two\n');
    expect(gitBlobHash(readFileSync(file))).toBe(execFileSync('git', ['hash-object', file], { encoding: 'utf8' }).trim());
  });
});
