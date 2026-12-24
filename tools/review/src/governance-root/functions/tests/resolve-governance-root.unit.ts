import { realpathSync, rmSync, symlinkSync } from 'node:fs';
import { join, relative } from 'node:path';
import { resolveGovernanceRoot } from '../resolve-governance-root.ts';
import { OVERRIDE, setup } from '../../tests/mocks/governance-root.mock.ts';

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
