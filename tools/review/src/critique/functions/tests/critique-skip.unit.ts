import { existsSync, writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { run } from '../../../review-cli.ts';
import { setup, recordText, round } from '../../tests/mocks/critique.mock.ts';
import { field } from '../field.ts';
import { gitBlobHash } from '../git-blob-hash.ts';
import { parseRecord } from '../parse-record.ts';

describe('critique-skip', () => {
  it('records the reason and the current hashes', async () => {
    const t = setup();
    expect(await run(['critique-skip', t.dirArg, '--reason', 'reviewer down'], t.io)).toBe(0);
    const record = parseRecord(t.record());
    expect(field(record, 'Reason')).toBe('reviewer down');
    expect(record.hashes['spec.md']).toBe(gitBlobHash('# Feature Specification: Sample\n'));
  });

  it('refuses uncommitted artifacts', async () => {
    const t = setup();
    t.state.dirty.add('spec.md');
    expect(await run(['critique-skip', t.dirArg, '--reason', 'x'], t.io)).toBe(1);
    expect(t.err).toEqual(['commit the artifacts first: spec.md']);
  });

  it('writes its record under the governance root, not in the spec folder', async () => {
    const t = setup();
    expect(await run(['critique-skip', t.dirArg, '--reason', 'reviewer down'], t.io)).toBe(0);
    expect(existsSync(join(t.recordDir, 'critique.md'))).toBe(true);
    expect(existsSync(join(t.dir, 'critique.md'))).toBe(false);
  });

  it('ignores a stale record in the spec folder and writes the skip under the governance root', async () => {
    const t = setup();
    const legacy = join(t.dir, 'critique.md');
    writeFileSync(legacy, recordText(t.dir, { rounds: [round(1, ['kept'])] }));
    expect(await run(['critique-skip', t.dirArg, '--reason', 'reviewer down'], t.io)).toBe(0);
    const record = parseRecord(t.record());
    expect(field(record, 'Status')).toBe('skipped');
    expect(field(record, 'Reason')).toBe('reviewer down');
    expect(field(parseRecord(readFileSync(legacy, 'utf8')), 'Status')).toBe('open');
  });

  it('does not need the record to be committed', async () => {
    const t = setup();
    t.writeRecord(recordText(t.dir, { rounds: [round(1, ['kept'])] }));
    t.state.dirty.add(join(t.recordDir, 'critique.md'));
    expect(await run(['critique-skip', t.dirArg, '--reason', 'reviewer down'], t.io)).toBe(0);
    expect(field(parseRecord(t.record()), 'Status')).toBe('skipped');
  });

  it('needs a reason', async () => {
    const t = setup();
    expect(await run(['critique-skip', t.dirArg], t.io)).toBe(2);
  });
});
