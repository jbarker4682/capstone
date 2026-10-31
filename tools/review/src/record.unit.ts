import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { addRound, field, gitBlobHash, parseRecord, renderRecord, setStatus, skipRecord, type NewRound } from './record.ts';

const fixture = readFileSync(join(import.meta.dirname, '../tests/unit/fixtures/critique-008-round5.md'), 'utf8');

const hashes = { 'spec.md': 'a'.repeat(40), 'plan.md': 'b'.repeat(40), 'tasks.md': 'c'.repeat(40) };

function newRound(findings: NewRound['findings']): NewRound {
  return {
    reviewer: 'Grok Build (xAI), grok CLI 1.0.62, via tools-review',
    model: 'grok-4.6-build',
    date: '2026-10-22',
    reviewedCommit: 'd'.repeat(40),
    inputs: 'spec.md, plan.md, tasks.md (full text), constitution 1.7.0',
    hashes,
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
    const after = parseRecord(renderRecord(addRound(before, 'unused', newRound([{ severity: 'high', title: 'Gap', location: 'plan.md:1-2' }]))));

    expect(after.rounds.map((round) => round.number)).toEqual([6, 5, 4, 3, 2, 1]);
    expect(after.rounds[0]?.findings).toEqual([
      { id: 'R6-C1', severity: 'high', title: 'Gap', location: 'plan.md:1-2', resolution: '?', reason: '?' },
    ]);
    expect(after.rounds.slice(1).map((round) => round.findings)).toEqual(before.rounds.map((round) => round.findings));
    expect(after.rounds[1]?.text).toContain('- **Model**: grok-4.7-build **Date**: 2026-10-22');
    expect(field(after, 'Status')).toBe('open');
    expect(field(after, 'Reviewer')).toMatch(/via tools-review$/);
    expect(after.hashes).toEqual(hashes);
  });

  it('writes No findings. for an empty round, and the earlier ? cells stay', () => {
    const first = addRound(undefined, 'AI review agents', newRound([{ severity: 'low', title: 'Open', location: 'spec.md:3-3' }]));
    const second = parseRecord(renderRecord(addRound(parseRecord(renderRecord(first)), 'unused', newRound([]))));

    expect(second.rounds[0]?.text).toContain('No findings.');
    expect(second.rounds[1]?.findings[0]?.resolution).toBe('?');
  });

  it('keeps a title with | and a newline in one cell', () => {
    const record = parseRecord(renderRecord(addRound(undefined, 'T', newRound([{ severity: 'medium', title: 'Handle A | B\nand C', location: 'tasks.md:4-5' }]))));
    expect(record.rounds[0]?.findings[0]).toMatchObject({ title: 'Handle A | B and C', location: 'tasks.md:4-5', resolution: '?' });
  });

  it('writes a skip record with its reason and hashes', () => {
    const record = parseRecord(renderRecord(skipRecord(undefined, 'T', { reason: 'reviewer down', date: '2026-10-22', hashes })));
    expect(field(record, 'Status')).toBe('skipped');
    expect(field(record, 'Reason')).toBe('reviewer down');
    expect(record.hashes).toEqual(hashes);
  });

  it('keeps the latest round details when a skip replaces the header', () => {
    const record = parseRecord(renderRecord(skipRecord(parseRecord(fixture), 'unused', { reason: 'reviewer down', date: '2026-10-23', hashes })));
    expect(record.rounds[0]?.text).toContain('- **Model**: grok-4.7-build **Date**: 2026-10-22');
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
