import { ciBase, type CiBaseDeps } from '../ci-base.ts';

// The CI base is the newest passing run HEAD contains, else the merge base (contract CI 3.1 step 4, Phase 4 plan P2)
const MERGE_BASE = 'm'.repeat(40);

function deps(passing: readonly string[], ancestors: readonly string[]): CiBaseDeps & { asked: string[] } {
  const asked: string[] = [];
  return {
    asked,
    listPassingHeads: (branch) => {
      asked.push(`list ${branch}`);
      return Promise.resolve(passing);
    },
    isAncestor: (sha) => {
      asked.push(`ancestor ${sha}`);
      return Promise.resolve(ancestors.includes(sha));
    },
    mergeBase: () => Promise.resolve(MERGE_BASE),
  };
}

describe('ciBase', () => {
  it('takes the newest passing run that HEAD contains, and stops looking there', async () => {
    const reads = deps(['c3', 'c2', 'c1'], ['c2', 'c1']);
    await expect(ciBase(reads, '013-ci-deploy')).resolves.toEqual({ sha: 'c2', reason: 'last passing run c2' });
    expect(reads.asked).toEqual(['list 013-ci-deploy', 'ancestor c3', 'ancestor c2']);
  });

  it('skips a passing run that is no longer in the branch history (or that git does not know)', async () => {
    await expect(ciBase(deps(['rewritten', 'c1'], ['c1']), 'b')).resolves.toMatchObject({ sha: 'c1' });
  });

  it('falls back to the merge base with main when no passing run qualifies', async () => {
    await expect(ciBase(deps([], []), 'b')).resolves.toEqual({
      sha: MERGE_BASE,
      reason: 'no passing run on b that HEAD contains: merge base with main',
    });
    await expect(ciBase(deps(['gone'], []), 'b')).resolves.toMatchObject({ sha: MERGE_BASE });
  });
});
