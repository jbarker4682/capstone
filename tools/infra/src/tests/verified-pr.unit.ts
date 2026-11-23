import { githubReads, verifiedPr, type CommitStatus, type PullRequestRef, type VerifiedPrDeps } from '../verified-pr.ts';

// A push to main skips its checks only when a merged pull request's head with the same files passed verify (ADR 0084)
const MERGE = 'a'.repeat(40);
const HEAD = 'b'.repeat(40);
const RUN_ID = '123456789';
const RUN_URL = `https://github.com/owner/repo/actions/runs/${RUN_ID}`;

interface Fixture {
  readonly pulls?: readonly PullRequestRef[];
  readonly trees?: Readonly<Record<string, string>>;
  /** 'none': the head has no verify status at all */
  readonly status?: CommitStatus | 'none';
}

const MERGED: PullRequestRef = { number: 7, headSha: HEAD, baseRef: 'main', merged: true };

function deps({ pulls = [MERGED], trees = { [MERGE]: 't1', [HEAD]: 't1' }, status = { state: 'success', targetUrl: RUN_URL } }: Fixture): VerifiedPrDeps & {
  statusAsked: string[];
} {
  const statusAsked: string[] = [];
  return {
    statusAsked,
    pullsForCommit: () => Promise.resolve(pulls),
    treeOf: (sha) => Promise.resolve(trees[sha] ?? `unknown ${sha}`),
    verifyStatus: (sha) => {
      statusAsked.push(sha);
      return Promise.resolve(status === 'none' ? undefined : status);
    },
  };
}

describe('verifiedPr', () => {
  it("is verified when the merged pull request's head has the same tree and a passing verify, naming its run", async () => {
    const reads = deps({});
    await expect(verifiedPr(reads, MERGE)).resolves.toMatchObject({ verified: true, runId: RUN_ID });
    expect(reads.statusAsked).toEqual([HEAD]);
  });

  it('is not verified without a merged pull request into main', async () => {
    for (const pulls of [[], [{ ...MERGED, merged: false }], [{ ...MERGED, baseRef: 'other' }]]) {
      await expect(verifiedPr(deps({ pulls }), MERGE)).resolves.toMatchObject({ verified: false, runId: undefined });
    }
  });

  it("is not verified when the push has other files than the pull request's head", async () => {
    const reads = deps({ trees: { [MERGE]: 't1', [HEAD]: 't2' } });
    await expect(verifiedPr(reads, MERGE)).resolves.toMatchObject({ verified: false });
    expect(reads.statusAsked).toEqual([]);
  });

  it("is not verified when the head's verify did not pass, or is missing", async () => {
    for (const state of ['pending', 'failure', 'error']) {
      await expect(verifiedPr(deps({ status: { state, targetUrl: RUN_URL } }), MERGE)).resolves.toMatchObject({ verified: false });
    }
    await expect(verifiedPr(deps({ status: 'none' }), MERGE)).resolves.toMatchObject({ verified: false });
  });

  it('is not verified when verify does not point at a workflow run', async () => {
    const status = { state: 'success', targetUrl: 'https://github.com/owner/repo/pull/7' };
    await expect(verifiedPr(deps({ status }), MERGE)).resolves.toMatchObject({ verified: false });
  });
});

// githubReads parses GitHub's REST replies (only the fields the check reads); the api fake answers each path it knows
const REPO = 'owner/repo';

function api(replies: Readonly<Record<string, unknown>>): { asked: string[]; call: (path: string) => Promise<unknown> } {
  const asked: string[] = [];
  return {
    asked,
    call: (path) => {
      asked.push(path);
      return path in replies ? Promise.resolve(replies[path]) : Promise.reject(new Error(`no reply for ${path}`));
    },
  };
}

const PULLS = `repos/${REPO}/commits/${MERGE}/pulls`;
const COMMIT = (sha: string) => `repos/${REPO}/commits/${sha}`;
const STATUS = `repos/${REPO}/commits/${HEAD}/status?per_page=100`;

describe('githubReads', () => {
  it('reads each pull request number, head, base and whether it merged, dropping entries without them', async () => {
    const reads = githubReads(
      api({
        [PULLS]: [
          { number: 7, head: { sha: HEAD }, base: { ref: 'main' }, merged_at: '2026-11-22T00:00:00Z' },
          { number: 8, head: { sha: HEAD }, base: { ref: 'main' }, merged_at: null },
          { number: 9, head: {}, base: { ref: 'main' } },
          'not a pull request',
        ],
      }).call,
      REPO,
    );
    await expect(reads.pullsForCommit(MERGE)).resolves.toEqual([
      { number: 7, headSha: HEAD, baseRef: 'main', merged: true },
      { number: 8, headSha: HEAD, baseRef: 'main', merged: false },
    ]);
  });

  it('fails when the pulls reply is not a list', async () => {
    await expect(githubReads(api({ [PULLS]: { message: 'Not Found' } }).call, REPO).pullsForCommit(MERGE)).rejects.toThrow('did not return a list');
  });

  it("reads a commit's tree, and fails without one", async () => {
    const reads = githubReads(api({ [COMMIT(MERGE)]: { commit: { tree: { sha: 't1' } } }, [COMMIT(HEAD)]: { commit: {} } }).call, REPO);
    await expect(reads.treeOf(MERGE)).resolves.toBe('t1');
    await expect(reads.treeOf(HEAD)).rejects.toThrow(`no tree for ${HEAD}`);
  });

  it('reads the verify entry of the combined status, none when it is missing, and fails without a statuses list', async () => {
    const other = { context: 'Greptile Review', state: 'success', target_url: 'https://example.com/other' };
    const verify = { context: 'verify', state: 'failure', target_url: RUN_URL };
    await expect(githubReads(api({ [STATUS]: { statuses: [other, verify] } }).call, REPO).verifyStatus(HEAD)).resolves.toEqual({
      state: 'failure',
      targetUrl: RUN_URL,
    });
    await expect(githubReads(api({ [STATUS]: { statuses: [other] } }).call, REPO).verifyStatus(HEAD)).resolves.toBeUndefined();
    await expect(githubReads(api({ [STATUS]: {} }).call, REPO).verifyStatus(HEAD)).rejects.toThrow('did not return statuses');
  });

  it('gives verifiedPr what it needs from real-shaped replies, asking only for the pulls, both commits and the status', async () => {
    const replies = api({
      [PULLS]: [{ number: 7, head: { sha: HEAD }, base: { ref: 'main' }, merged_at: '2026-11-22T00:00:00Z' }],
      [COMMIT(MERGE)]: { commit: { tree: { sha: 't1' } } },
      [COMMIT(HEAD)]: { commit: { tree: { sha: 't1' } } },
      [STATUS]: { statuses: [{ context: 'verify', state: 'success', target_url: RUN_URL }] },
    });
    await expect(verifiedPr(githubReads(replies.call, REPO), MERGE)).resolves.toMatchObject({ verified: true, runId: RUN_ID });
    expect(new Set(replies.asked)).toEqual(new Set([PULLS, COMMIT(MERGE), COMMIT(HEAD), STATUS]));
  });
});
