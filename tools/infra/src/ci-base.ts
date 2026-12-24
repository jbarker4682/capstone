/** The git and GitHub reads the CI base needs; the bin passes real ones, tests pass fakes. */
export interface CiBaseDeps {
  /** Head commits of the passing ci.yml runs on the branch, newest first. */
  readonly listPassingHeads: (branch: string) => Promise<readonly string[]>;
  /** Whether the commit is an ancestor of HEAD; false for a commit git does not know. */
  readonly isAncestor: (sha: string) => Promise<boolean>;
  /** `git merge-base origin/main HEAD`. */
  readonly mergeBase: () => Promise<string>;
}

export interface CiBase {
  readonly sha: string;
  /** Why this commit, for the run's log. */
  readonly reason: string;
}

/**
 * The commit CI compares HEAD with (contract CI 3.1 step 4, Phase 4 plan P2): the newest commit on the branch whose
 * ci.yml run passed and which HEAD still contains, else the merge base with main. Last passing, not last run: a
 * base on a failed run would skip the failed project's tasks when it did not change again, and go green without
 * them ever passing.
 */
export async function ciBase(deps: CiBaseDeps, branch: string): Promise<CiBase> {
  for (const sha of await deps.listPassingHeads(branch)) {
    if (await deps.isAncestor(sha)) {return { sha, reason: `last passing run ${sha}` };}
  }
  return { sha: await deps.mergeBase(), reason: `no passing run on ${branch} that HEAD contains: merge base with main` };
}
