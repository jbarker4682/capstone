import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { recordFolder, resolveGovernanceRoot } from '../governance-root.ts';

const OVERRIDE = 'CAPSTONE_GOVERNANCE_DIR';
const SPEC = 'specs/015-sample';

// A capstone checkout with its nested governance folder, and a second governance folder outside it.
function setup() {
  const base = realpathSync(mkdtempSync(join(tmpdir(), 'governance-root-')));
  const capstone = join(base, 'capstone');
  const nested = join(capstone, '.governance');
  const outside = join(base, 'governance');
  mkdirSync(nested, { recursive: true });
  mkdirSync(outside);
  // git rev-parse --show-toplevel, the one git call recordFolder makes: the spec folder is in the capstone checkout.
  const io = (env: NodeJS.ProcessEnv = {}) => ({ env, run: () => Promise.resolve({ code: 0, stdout: `${capstone}\n`, stderr: '' }) });
  const writeRecord = (folder: string) => {
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, 'critique.md'), '# Critique: Sample\n');
  };
  return { base, capstone, nested, outside, io, writeRecord };
}

describe('resolveGovernanceRoot', () => {
  const unset: [string, NodeJS.ProcessEnv][] = [
    ['is not set', {}],
    ['is empty', { [OVERRIDE]: '' }],
  ];

  it.each(unset)('is .governance in the capstone checkout when the override %s', (_case, env) => {
    const t = setup();
    expect(resolveGovernanceRoot(t.capstone, { env })).toEqual({ ok: true, root: t.nested, explicit: false });
  });

  it('is the override when it is an absolute path', () => {
    const t = setup();
    expect(resolveGovernanceRoot(t.capstone, { env: { [OVERRIDE]: t.outside } })).toEqual({ ok: true, root: t.outside, explicit: true });
  });

  it('reads a relative override from the capstone root', () => {
    const t = setup();
    expect(resolveGovernanceRoot(t.capstone, { env: { [OVERRIDE]: relative(t.capstone, t.outside) } })).toEqual({ ok: true, root: t.outside, explicit: true });
  });

  it('names the missing default folder and the override a linked worktree must set', () => {
    const t = setup();
    rmSync(t.nested, { recursive: true });
    const found = resolveGovernanceRoot(t.capstone, { env: {} });
    expect(found).toEqual({ ok: false, problem: expect.stringContaining(`the governance root ${t.nested} is not a folder`) });
    expect(found).toEqual({ ok: false, problem: expect.stringContaining(`a linked worktree has no .governance/ of its own and must set ${OVERRIDE}`) });
  });

  it('names a missing override folder and the variable that names it, and does not fall back to the default', () => {
    const t = setup();
    const missing = join(t.base, 'missing');
    const found = resolveGovernanceRoot(t.capstone, { env: { [OVERRIDE]: missing } });
    expect(found).toEqual({ ok: false, problem: expect.stringContaining(`the governance root ${missing} is not a folder`) });
    expect(found).toEqual({ ok: false, problem: expect.stringContaining(OVERRIDE) });
  });

  it('returns the canonical realpath when the governance root is reached through a symlink', () => {
    const t = setup();
    const link = join(t.base, 'governance-link');
    symlinkSync(t.outside, link);
    expect(resolveGovernanceRoot(t.capstone, { env: { [OVERRIDE]: link } })).toEqual({
      ok: true,
      root: realpathSync(t.outside),
      explicit: true,
    });
  });
});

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
    const specDir = join(t.capstone, SPEC);
    const governed = join(t.nested, SPEC);
    if (holds.governance) {t.writeRecord(governed);}
    if (holds.capstone) {t.writeRecord(specDir);}
    expect(await recordFolder(t.io(), specDir)).toEqual({ ok: true, capstoneRoot: t.capstone, dir: governed, root: t.nested });
  });

  it('puts the record under an override root', async () => {
    const t = setup();
    const found = await recordFolder(t.io({ [OVERRIDE]: t.outside }), join(t.capstone, SPEC));
    expect(found).toEqual({ ok: true, capstoneRoot: t.capstone, dir: join(t.outside, SPEC), root: t.outside });
  });

  it('refuses a folder that is not under specs/', async () => {
    const t = setup();
    const folder = join(t.capstone, 'docs/015-sample');
    expect(await recordFolder(t.io(), folder)).toEqual({ ok: false, problem: `${folder} is not a spec folder under ${join(t.capstone, 'specs')}` });
  });
});
