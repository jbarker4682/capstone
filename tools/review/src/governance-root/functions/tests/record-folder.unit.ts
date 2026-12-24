import { join } from 'node:path';
import { setup, OVERRIDE } from '../../tests/mocks/governance-root.mock.ts';
import { recordFolder } from '../record-folder.ts';

const SPEC_DIR = 'specs/015-sample';

describe('recordFolder', () => {
  // Post-migration (T024a): the record folder is always in the governance root, even if a stale critique.md exists in
  // capstone.
  const places: [string, { governance: boolean; capstone: boolean }][] = [
    ['no record exists yet', { governance: false, capstone: false }],
    ['only the governance root holds a record', { governance: true, capstone: false }],
    ['both hold a record', { governance: true, capstone: true }],
    ['only capstone holds a stale record', { governance: false, capstone: true }],
  ];

  it.each(places)('when %s, the record folder is always in the governance root', async (_case, holds) => {
    const t = setup();
    const specDir = join(t.capstone, SPEC_DIR);
    const governed = join(t.nested, SPEC_DIR);
    if (holds.governance) {t.writeRecord(governed);}
    if (holds.capstone) {t.writeRecord(specDir);}
    expect(await recordFolder(t.io(), specDir)).toEqual({ ok: true, capstoneRoot: t.capstone, dir: governed, root: t.nested });
  });

  it('puts the record under an override root', async () => {
    const t = setup();
    const found = await recordFolder(t.io({ [OVERRIDE]: t.outside }), join(t.capstone, SPEC_DIR));
    expect(found).toEqual({ ok: true, capstoneRoot: t.capstone, dir: join(t.outside, SPEC_DIR), root: t.outside });
  });

  it('refuses a folder that is not under specs/', async () => {
    const t = setup();
    const folder = join(t.capstone, 'docs/015-sample');
    expect(await recordFolder(t.io(), folder)).toEqual({ ok: false, problem: `${folder} is not a spec folder under ${join(t.capstone, 'specs')}` });
  });
});
