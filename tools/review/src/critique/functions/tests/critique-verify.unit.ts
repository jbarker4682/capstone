import { writeFileSync, rmSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { run } from '../../../review-cli.ts';
import { setup, recordText, round, addDesignDocuments, DESIGN_FILES } from '../../tests/mocks/critique.mock.ts';
import { field } from '../field.ts';
import { parseRecord } from '../parse-record.ts';

describe('critique-verify', () => {
  it('fails without a record from spec 008 on, and passes for earlier specs', async () => {
    const t = setup('008-sample');
    expect(await run(['critique-verify', t.dirArg], t.io)).toBe(1);
    expect(t.err).toEqual([`No critique for ${t.dirArg}; run /review-critique ${t.dirArg} first`]);

    const old = setup('007-sample');
    expect(await run(['critique-verify', old.dirArg], old.io)).toBe(0);
  });

  it('fails when an artifact changed since the critique', async () => {
    const t = setup();
    t.writeRecord(recordText(t.dir, { rounds: [round(1, ['kept'])] }));
    writeFileSync(join(t.dir, 'tasks.md'), '# Tasks, edited\n');
    expect(await run(['critique-verify', t.dirArg], t.io)).toBe(1);
    expect(t.err).toEqual(['tasks.md changed since the critique; run a new round']);
  });

  it('fails when a design document changed since the critique', async () => {
    const t = setup();
    addDesignDocuments(t);
    t.writeRecord(recordText(t.dir, { design: DESIGN_FILES, rounds: [round(1, ['kept'])] }));
    t.writeSpecFile('contracts/a.md', '# A, edited\n');
    expect(await run(['critique-verify', t.dirArg], t.io)).toBe(1);
    expect(t.err).toEqual(['contracts/a.md changed since the critique; run a new round']);
  });

  it.each([
    ['is added after the round', 'spec.md, plan.md, tasks.md, data-model.md, contracts/a.md, contracts/b.md (full text), constitution 1.7.0'],
    ['predates design document review', 'spec.md, plan.md, tasks.md (full text), constitution 1.7.0'],
  ])('fails when a design document is not covered: the record %s', async (_case, inputs) => {
    const t = setup();
    addDesignDocuments(t);
    t.writeRecord(recordText(t.dir, { design: ['data-model.md', 'contracts/b.md'], rounds: [round(1, ['kept'])] }).replace(/^- \*\*Inputs\*\*: .*$/m, `- **Inputs**: ${inputs}`));
    expect(await run(['critique-verify', t.dirArg], t.io)).toBe(1);
    expect(t.err).toEqual(['contracts/a.md is not covered by the critique; run a new round']);
  });

  it('fails when a design document was removed since the critique', async () => {
    const t = setup();
    addDesignDocuments(t);
    t.writeRecord(recordText(t.dir, { design: DESIGN_FILES, rounds: [round(1, ['kept'])] }));
    rmSync(join(t.dir, 'contracts/b.md'));
    expect(await run(['critique-verify', t.dirArg], t.io)).toBe(1);
    expect(t.err).toEqual(['contracts/b.md was removed since the critique; run a new round']);
  });

  it('ignores checklists and the hand-off', async () => {
    const t = setup();
    addDesignDocuments(t);
    t.writeRecord(recordText(t.dir, { design: DESIGN_FILES, rounds: [round(1, ['kept'])] }));
    t.writeSpecFile('checklists/requirements.md', '# Checklist, edited\n');
    t.writeSpecFile('handoff.md', '# Hand-off, edited\n');
    expect(await run(['critique-verify', t.dirArg], t.io)).toBe(0);
  });

  it('ignores ticked tasks', async () => {
    const t = setup();
    writeFileSync(join(t.dir, 'tasks.md'), '# Tasks\n\n- [ ] T001 Do it\n');
    t.writeRecord(recordText(t.dir, { rounds: [round(1, ['kept'])] }));
    writeFileSync(join(t.dir, 'tasks.md'), '# Tasks\n\n- [X] T001 Do it\n');
    expect(await run(['critique-verify', t.dirArg], t.io)).toBe(0);
  });

  it('still fails when a ticked task also changes text', async () => {
    const t = setup();
    writeFileSync(join(t.dir, 'tasks.md'), '# Tasks\n\n- [ ] T001 Do it\n');
    t.writeRecord(recordText(t.dir, { rounds: [round(1, ['kept'])] }));
    writeFileSync(join(t.dir, 'tasks.md'), '# Tasks\n\n- [x] T001 Do it differently\n');
    expect(await run(['critique-verify', t.dirArg], t.io)).toBe(1);
    expect(t.err).toEqual(['tasks.md changed since the critique; run a new round']);
  });

  it('passes a skip record that covers the current files', async () => {
    const t = setup();
    expect(await run(['critique-skip', t.dirArg, '--reason', 'reviewer down'], t.io)).toBe(0);
    expect(await run(['critique-verify', t.dirArg, '--update-status'], t.io)).toBe(0);
    expect(t.out).toContain('critique skipped by owner: reviewer down');
    expect(field(parseRecord(t.record()), 'Status')).toBe('skipped');
  });

  it('needs a tool-made latest round from spec 008 on', async () => {
    const t = setup('008-sample');
    t.writeRecord(recordText(t.dir, { reviewer: 'Grok Build (xAI), plugin grok-build 0.2.1', rounds: [round(1, ['kept'])] }));
    expect(await run(['critique-verify', t.dirArg], t.io)).toBe(1);
    expect(t.err).toEqual([`round 1 was not run by tools-review; run /review-critique ${t.dirArg}`]);
  });

  it('fails when the constitution changed since the critique', async () => {
    const t = setup();
    t.writeRecord(recordText(t.dir, { rounds: [round(1, ['kept'])] }).replace('constitution 1.7.0', 'constitution 1.6.0'));
    expect(await run(['critique-verify', t.dirArg], t.io)).toBe(1);
    expect(t.err).toEqual(['constitution changed since the critique; run a new round']);
  });

  it('blocks on a ? in an earlier round even when the latest round is empty', async () => {
    const t = setup();
    t.writeRecord(recordText(t.dir, { rounds: ['## Round 2\n\nNothing new.\n\nNo findings.', round(1, ['kept', '?'])] }));
    expect(await run(['critique-verify', t.dirArg, '--update-status'], t.io)).toBe(1);
    expect(t.err).toEqual(['unresolved findings: R1-C2']);
    expect(field(parseRecord(t.record()), 'Status')).toBe('open');
  });

  it('fails a record with no rounds', async () => {
    const t = setup();
    t.writeRecord(recordText(t.dir, { rounds: [] }));
    expect(await run(['critique-verify', t.dirArg], t.io)).toBe(1);
    expect(t.err).toEqual([`critique.md has no rounds; run /review-critique ${t.dirArg}`]);
  });

  it('treats a resolution without a reason as unresolved', async () => {
    const t = setup();
    t.writeRecord(recordText(t.dir, { rounds: [round(1, ['kept', 'kept'])] }).replace('| kept | Note (rule 1): why |', '| kept |  |'));
    expect(await run(['critique-verify', t.dirArg], t.io)).toBe(1);
    expect(t.err).toEqual(['unresolved findings: R1-C1']);
  });

  it('accepts a backlog resolution only with the issue that holds it', async () => {
    const t = setup();
    t.writeRecord(recordText(t.dir, { rounds: [round(1, ['backlog', 'backlog'])] }).replace('| R1-C1 | high | T | plan.md:1-1 | backlog | why |', '| R1-C1 | high | T | plan.md:1-1 | backlog | #120 (high), raised by Grok and Gemini |'));
    expect(await run(['critique-verify', t.dirArg], t.io)).toBe(1);
    expect(t.err).toEqual(['unresolved findings: R1-C2']);
  });

  it('needs every kept reason in the latest round to name the triage test it fails or its contention record', async () => {
    const t = setup();
    const text = recordText(t.dir, { rounds: [round(2, ['kept', 'kept', 'kept']), round(1, ['changed'])] })
      .replace('| R2-C2 | high | T | plan.md:1-1 | kept | Note (rule 1): why |', '| R2-C2 | high | T | plan.md:1-1 | kept | Contention (reviews/round-2-contentions-grok.md, R2-C2): why |')
      .replace('| R2-C3 | high | T | plan.md:1-1 | kept | Note (rule 1): why |', '| R2-C3 | high | T | plan.md:1-1 | kept | minor |');
    t.writeRecord(text);
    expect(await run(['critique-verify', t.dirArg, '--update-status'], t.io)).toBe(1);
    expect(t.err).toEqual(['kept reasons in round 2 must start with "Note (rule N): " or "Contention (<record file>, <finding id>): ": R2-C3']);
    expect(field(parseRecord(t.record()), 'Status')).toBe('open');
  });

  it('refuses a kept reason that only starts like the format', async () => {
    const t = setup();
    const malformed = ['Note (rule 10): why', 'Note (rule 1 why', 'Note (rule 1 and): why', 'Contention (', 'Contention (grok, R2-C1): why'];
    const accepted = ['Note (rule 4 and rule 3): why', 'Contention (reviews/round-2-contentions-grok.md, R2-C7), partly: why'];
    const reasons = [...malformed, ...accepted];
    let text = recordText(t.dir, { rounds: [round(2, reasons.map(() => 'kept')), round(1, ['changed'])] });
    reasons.forEach((reason, index) => {
      text = text.replace(`| R2-C${index + 1} | high | T | plan.md:1-1 | kept | Note (rule 1): why |`, `| R2-C${index + 1} | high | T | plan.md:1-1 | kept | ${reason} |`);
    });
    t.writeRecord(text);
    expect(await run(['critique-verify', t.dirArg], t.io)).toBe(1);
    expect(t.err).toEqual(['kept reasons in round 2 must start with "Note (rule N): " or "Contention (<record file>, <finding id>): ": R2-C1, R2-C2, R2-C3, R2-C4, R2-C5']);
  });

  it('does not check the kept reasons of earlier rounds', async () => {
    const t = setup();
    t.writeRecord(recordText(t.dir, { rounds: [round(2, ['kept']), round(1, ['kept'])] }).replace('| R1-C1 | high | T | plan.md:1-1 | kept | Note (rule 1): why |', '| R1-C1 | high | T | plan.md:1-1 | kept | minor |'));
    expect(await run(['critique-verify', t.dirArg], t.io)).toBe(0);
  });

  it('needs another round when the latest round changed the artifacts', async () => {
    const t = setup();
    t.writeRecord(recordText(t.dir, { rounds: [round(2, ['changed']), round(1, ['kept'])] }));
    expect(await run(['critique-verify', t.dirArg], t.io)).toBe(1);
    expect(t.err).toEqual(['Critique round 2 changed the artifacts; run the next round']);
  });

  it('marks a resolved, current record complete', async () => {
    const t = setup();
    t.writeRecord(recordText(t.dir, { rounds: [round(2, ['kept']), round(1, ['changed'])] }));
    expect(await run(['critique-verify', t.dirArg, '--update-status'], t.io)).toBe(0);
    expect(field(parseRecord(t.record()), 'Status')).toBe('complete');
  });

  it('refuses a record with uncommitted changes in its own repository', async () => {
    const t = setup();
    t.writeRecord(recordText(t.dir, { rounds: [round(1, ['kept'])] }));
    t.state.dirty.add(join(t.recordDir, 'critique.md'));
    expect(await run(['critique-verify', t.dirArg], t.io)).toBe(1);
    expect(t.err).toEqual([`commit the critique record first: ${t.dirArg}/critique.md has uncommitted changes in ${t.governance}`]);
  });

  it('writes the status of a record with uncommitted changes, for the commit that follows --update-status', async () => {
    const t = setup();
    t.writeRecord(recordText(t.dir, { rounds: [round(1, ['kept'])] }));
    t.state.dirty.add(join(t.recordDir, 'critique.md'));
    expect(await run(['critique-verify', t.dirArg, '--update-status'], t.io)).toBe(0);
    expect(field(parseRecord(t.record()), 'Status')).toBe('complete');
  });

  it('refuses --update-status when the governance root is not a Git repository of its own, and writes no status', async () => {
    const t = setup();
    t.writeRecord(recordText(t.dir, { rounds: [round(1, ['kept'])] }));
    t.state.governanceRepository = false;
    expect(await run(['critique-verify', t.dirArg, '--update-status'], t.io)).toBe(1);
    expect(t.err).toEqual([`${t.governance} is not a Git repository of its own: the critique record is committed there`]);
    expect(field(parseRecord(t.record()), 'Status')).toBe('open');
  });

  it('ignores a stale record in the spec folder and requires a record under the governance root', async () => {
    const t = setup();
    const legacy = join(t.dir, 'critique.md');
    writeFileSync(legacy, recordText(t.dir, { rounds: [round(1, ['kept'])] }));
    expect(await run(['critique-verify', t.dirArg, '--update-status'], t.io)).toBe(1);
    expect(t.err).toEqual([`No critique for ${t.dirArg}; run /review-critique ${t.dirArg} first`]);
    expect(field(parseRecord(readFileSync(legacy, 'utf8')), 'Status')).toBe('open');
    expect(existsSync(t.recordDir)).toBe(false);
  });
});
