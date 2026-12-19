/** A pull request GitHub associates with a commit, narrowed to what the check reads. */
export interface PullRequestRef {
  readonly number: number;
  readonly headSha: string;
  readonly baseRef: string;
  readonly merged: boolean;
}

/** The newest commit status of one context on a commit. */
export interface CommitStatus {
  readonly state: string;
  readonly targetUrl: string;
}

/** The GitHub reads the check needs; the bin passes real ones, tests pass fakes. */
export interface VerifiedPrDeps {
  /** The pull requests GitHub lists for the commit; for a commit on main, the merged one that introduced it. */
  readonly pullsForCommit: (sha: string) => Promise<readonly PullRequestRef[]>;
  /** The commit's tree: the same tree means the same files. */
  readonly treeOf: (sha: string) => Promise<string>;
  /** The commit's newest `verify` status, if it has one. */
  readonly verifyStatus: (sha: string) => Promise<CommitStatus | undefined>;
}

export interface VerifiedPr {
  readonly verified: boolean;
  /** Why, for the run's log. */
  readonly reason: string;
  /** The ci.yml run that set the passing status, whose reports hold the coverage. */
  readonly runId: string | undefined;
}

function notVerified(reason: string): VerifiedPr {
  return { verified: false, reason, runId: undefined };
}

// verify's target URL is the run's page: <server>/<owner>/<repo>/actions/runs/<id>
function runIdOf(targetUrl: string): string | undefined {
  const parts = new URL(targetUrl).pathname.split('/');
  const id = parts.at(-1);
  return parts.at(-2) === 'runs' && id !== undefined && id !== '' ? id : undefined;
}

// A property of a JSON value from GitHub, or undefined; unknown in, unknown out, narrowed by the caller
function propertyOf(value: unknown, key: string): unknown {
  if (typeof value !== 'object' || value === null) {return undefined;}
  const found: unknown = Object.getOwnPropertyDescriptor(value, key)?.value;
  return found;
}

function stringOf(value: unknown, key: string): string | undefined {
  const found = propertyOf(value, key);
  return typeof found === 'string' ? found : undefined;
}

// GitHub REST "List pull requests associated with a commit": number, head.sha, base.ref, merged_at
function toPullRequestRef(entry: unknown): PullRequestRef[] {
  const number = propertyOf(entry, 'number');
  const headSha = stringOf(propertyOf(entry, 'head'), 'sha');
  const baseRef = stringOf(propertyOf(entry, 'base'), 'ref');
  if (typeof number !== 'number' || headSha === undefined || baseRef === undefined) {return [];}
  return [{ number, headSha, baseRef, merged: typeof propertyOf(entry, 'merged_at') === 'string' }];
}

/**
 * The reads verifiedPr needs, over GitHub's REST API: `api` returns the parsed JSON reply for a path (the bin passes
 * `gh api`), and these turn the replies of "List pull requests associated with a commit", "Get a commit object" and
 * "Get the combined status for a specific reference" into the values verifiedPr reads.
 */
export function githubReads(api: (path: string) => Promise<unknown>, repo: string): VerifiedPrDeps {
  return {
    pullsForCommit: async (commit) => {
      const pulls = await api(`repos/${repo}/commits/${commit}/pulls`);
      if (!Array.isArray(pulls)) {throw new Error('verified-pr: the commit pulls API did not return a list');}
      return pulls.flatMap((entry: unknown) => toPullRequestRef(entry));
    },
    // The commit object has no file diffs. "Get a commit" adds every changed file's diff, and on a large merge its
    // reply passes execFile's 1 MiB default output limit (#345)
    treeOf: async (commit) => {
      const tree = stringOf(propertyOf(await api(`repos/${repo}/git/commits/${commit}`), 'tree'), 'sha');
      if (tree === undefined) {throw new Error(`verified-pr: no tree for ${commit}`);}
      return tree;
    },
    // The combined status holds the newest status of each context
    verifyStatus: async (commit) => {
      const statuses = propertyOf(await api(`repos/${repo}/commits/${commit}/status?per_page=100`), 'statuses');
      if (!Array.isArray(statuses)) {throw new Error('verified-pr: the combined status API did not return statuses');}
      const verify: unknown = statuses.find((entry: unknown) => stringOf(entry, 'context') === 'verify');
      const state = stringOf(verify, 'state');
      const targetUrl = stringOf(verify, 'target_url');
      return state === undefined || targetUrl === undefined ? undefined : { state, targetUrl };
    },
  };
}

/**
 * Whether a push to main needs no new checks (ADR 0084, #284): the merged pull request into main that introduced it
 * has a head with the same tree, and that head's `verify` status passed. The ruleset's strict policy makes a pull
 * request up to date before it merges, so its squash merge has the head's files; verify passing there means checks,
 * e2e and SonarQube Cloud's gate passed on them, or the owner skipped Sonar.
 */
export async function verifiedPr(deps: VerifiedPrDeps, sha: string): Promise<VerifiedPr> {
  const pr = (await deps.pullsForCommit(sha)).find((candidate) => candidate.merged && candidate.baseRef === 'main');
  if (pr === undefined) {return notVerified(`no merged pull request into main introduced ${sha}`);}
  const [tree, headTree] = await Promise.all([deps.treeOf(sha), deps.treeOf(pr.headSha)]);
  if (tree !== headTree) {return notVerified(`${sha} has other files than pull request #${String(pr.number)}'s head ${pr.headSha}`);}
  const status = await deps.verifyStatus(pr.headSha);
  if (status?.state !== 'success') {return notVerified(`pull request #${String(pr.number)}'s head ${pr.headSha} has no passing verify status`);}
  const runId = runIdOf(status.targetUrl);
  if (runId === undefined) {return notVerified(`verify on ${pr.headSha} does not point at a workflow run (${status.targetUrl})`);}
  return {
    verified: true,
    reason: `same files as pull request #${String(pr.number)}'s head ${pr.headSha}, verified in run ${runId}`,
    runId,
  };
}
