import { jobOf, readWorkflow, stringValues, type WorkflowJob } from '../workflow.ts';

// The PR gate's safety properties (spec 013 Phase 3, reviews/phase-3-plan P3 and A1-A2; jobs split and Sonar's gate
// in verify by ADR 0084), read from the parsed workflow; whether the shell steps work is shown by a real run, not by
// matching their text.
const workflow = readWorkflow('ci.yml');
const checks = jobOf(workflow, 'checks');
const e2e = jobOf(workflow, 'e2e');
const sonar = jobOf(workflow, 'sonar');
const verifyStatus = jobOf(workflow, 'verify-status');
const allSteps = [...workflow.jobs.values()].flatMap((job) => job.steps);

function stepOf(job: WorkflowJob, id: string) {
  const found = job.steps.find((candidate) => candidate.id === id);
  if (!found) {throw new Error(`ci.yml has no step with id ${id} in that job`);}
  return found;
}

const ids = (job: WorkflowJob) => job.steps.map((step) => step.id);

describe('ci.yml triggers', () => {
  it('runs only when dispatched, with the skip_nx_cloud switch and the owner-only sonar_skip_reason', () => {
    expect(Object.keys(workflow.on)).toEqual(['workflow_dispatch']);
    expect(workflow.on['workflow_dispatch']).toMatchObject({
      inputs: {
        skip_nx_cloud: { type: 'boolean', default: false, required: false },
        sonar_skip_reason: { type: 'string', default: '', required: false },
      },
    });
  });
});

describe('ci.yml jobs (ADR 0084)', () => {
  it('runs checks first, then e2e and sonar side by side, then verify-status after all three, whatever happened', () => {
    expect([...workflow.jobs.keys()]).toEqual(['checks', 'e2e', 'sonar', 'verify-status']);
    expect(e2e.needs).toBe('checks');
    expect(sonar.needs).toBe('checks');
    expect(verifyStatus.needs).toEqual(['checks', 'e2e', 'sonar']);
    expect(verifyStatus.if).toBe('always()');
  });
});

describe('ci.yml permissions and secrets', () => {
  it('reads the repository, its workflow runs and pull requests, and writes only commit statuses', () => {
    expect(workflow.permissions).toEqual({ contents: 'read', statuses: 'write', actions: 'read', 'pull-requests': 'read' });
    for (const job of [checks, e2e, verifyStatus]) {expect(job.permissions).toBeUndefined();}
  });

  it('gives id-token only to the sonar job, which reads the repository and nothing else (ADR 0080)', () => {
    const holders = [...workflow.jobs.entries()].filter(([, job]) => job.permissions?.['id-token'] !== undefined).map(([name]) => name);
    expect(holders).toEqual(['sonar']);
    expect(sonar.permissions).toEqual({ contents: 'read', 'id-token': 'write' });
  });

  it('uses the read-only Nx Cloud token and never names the read-write one', () => {
    for (const job of [checks, e2e]) {expect(job.env['NX_CLOUD_ACCESS_TOKEN']).toBe('${{ secrets.NX_CLOUD_ACCESS_TOKEN_READ_ONLY }}');}
    expect(stringValues(workflow.document).filter((value) => value.includes('NX_CLOUD_ACCESS_TOKEN_READ_WRITE'))).toEqual([]);
  });

  it('binds every expression through env:, never inside a run: script', () => {
    const runs = allSteps.flatMap((candidate) => (candidate.run === undefined ? [] : [candidate.run]));
    expect(runs.filter((run) => run.includes('${{'))).toEqual([]);
  });
});

describe('ci.yml job limits', () => {
  it('stops the checks and e2e jobs after 30 minutes', () => {
    expect(checks.timeoutMinutes).toBe(30);
    expect(e2e.timeoutMinutes).toBe(30);
  });
});

describe('ci.yml actions', () => {
  it('pins every action in every job to a full commit SHA', () => {
    const everyUse = allSteps.flatMap((candidate) => (candidate.uses === undefined ? [] : [candidate.uses]));
    expect(everyUse.length).toBeGreaterThan(0);
    for (const action of everyUse) {expect(action).toMatch(/^[\w.-]+\/[\w.-]+(\/[\w./-]+)?@[0-9a-f]{40}$/);}
  });

  it('checks out the full history for nx affected and gitleaks in checks and e2e', () => {
    for (const job of [checks, e2e]) {
      expect(job.steps.find((candidate) => candidate.uses?.startsWith('actions/checkout@'))?.with['fetch-depth']).toBe(0);
    }
  });

  it('sets the Nx base with ci-base (last passing run, else the merge base), not nrwl/nx-set-shas, and hands it to e2e', () => {
    const uses = allSteps.flatMap((candidate) => (candidate.uses === undefined ? [] : [candidate.uses]));
    expect(uses.filter((action) => action.startsWith('nrwl/nx-set-shas@'))).toEqual([]);
    expect(stepOf(checks, 'nx-base').if).toBeUndefined();
    expect(stepOf(checks, 'nx-base').env['BRANCH']).toBe('${{ github.ref_name }}');
    expect(stepOf(checks, 'nx-base').run).toContain('node tools/infra/bin/ci-base.js --branch "$BRANCH"');
    expect(e2e.env['NX_BASE']).toBe('${{ needs.checks.outputs.nx-base }}');
  });

  it('never caches .nx/cache with actions/cache', () => {
    const cached = allSteps.filter(
      (candidate) =>
        candidate.uses?.startsWith('actions/cache@') && stringValues(candidate.with).some((value) => value.includes('.nx/cache')),
    );
    expect(cached).toEqual([]);
  });
});

describe('ci.yml gitleaks pin', () => {
  it('pins a gitleaks release that reads [[allowlists]] (8.25.0 and later) with its SHA-256', () => {
    const version = String(checks.env['GITLEAKS_VERSION']);
    const [major = 0, minor = 0] = version.split('.').map(Number);
    expect(version).toMatch(/^\d+\.\d+\.\d+$/);
    expect(major > 8 || (major === 8 && minor >= 25)).toBe(true);
    expect(checks.env['GITLEAKS_SHA256']).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe('ci.yml step order', () => {
  it('reports verify as pending first, and its result in verify-status', () => {
    expect(ids(checks)[0]).toBe('status-pending');
    expect(ids(verifyStatus)).toEqual(['status-final']);
  });

  it('runs lint to functional in checks, e2e and Lighthouse in e2e, all through nx affected', () => {
    expect(stepOf(checks, 'affected').run).toContain('pnpm nx affected -t lint typecheck typecheck-unit unit typecheck-functional functional --base="$NX_BASE" --head="$NX_HEAD"');
    expect(stepOf(e2e, 'e2e').run).toBe('pnpm nx affected -t typecheck-e2e e2e --base="$NX_BASE" --head="$NX_HEAD"');
    expect(stepOf(e2e, 'lhci').run).toBe('pnpm nx affected -t lhci --base="$NX_BASE" --head="$NX_HEAD"');
  });

  it('runs knip over the whole workspace after the lint-to-functional steps (ADR 0080)', () => {
    expect(stepOf(checks, 'knip').run).toBe('pnpm nx run tools-lint:knip');
    expect(stepOf(checks, 'knip').if).toBeUndefined();
    expect(ids(checks).indexOf('knip')).toBeGreaterThan(ids(checks).indexOf('affected-retry'));
  });

  it('runs the tools-lint unit tests on every pull request, after the lint-to-functional steps, so an ADR-only change still gets the topic layout check (spec 015)', () => {
    expect(stepOf(checks, 'adr-topics').run).toBe('pnpm nx run tools-lint:unit');
    expect(stepOf(checks, 'adr-topics').if).toBeUndefined();
    expect(ids(checks).indexOf('adr-topics')).toBeGreaterThan(ids(checks).indexOf('affected-retry'));
  });

  it('uploads the checks reports as the last step of checks, whatever happened, for sonar to start on', () => {
    const upload = checks.steps.at(-1);
    expect(upload?.uses).toMatch(/^actions\/upload-artifact@/);
    expect(upload?.if).toBe('always()');
    expect(upload?.with['name']).toBe('ci-checks-reports-${{ github.run_id }}');
  });

  it('stops Docker only after every Docker-dependent step of its job, only when its projects are affected, outside Nx Cloud and the Nx job summary, with its own verdict there', () => {
    const dockerMissing = ids(e2e).indexOf('docker-missing');
    for (const id of ['e2e', 'lhci', 'docker-scope']) {expect(ids(e2e).indexOf(id)).toBeLessThan(dockerMissing);}
    expect(stepOf(e2e, 'docker-missing').if).toBe("steps.docker-scope.outputs.run == 'true'");
    expect(stepOf(e2e, 'docker-missing').env['NX_NO_CLOUD']).toBe('true');
    expect(stepOf(e2e, 'docker-missing').run).toContain('env -u GITHUB_STEP_SUMMARY pnpm nx run platform-shared-postgres:functional --skip-nx-cache');
    expect(stepOf(e2e, 'docker-missing').run).toContain('>> "$GITHUB_STEP_SUMMARY"');
  });
});

// SonarQube Cloud's pull request analysis (ADR 0080, #255 plan 09-claude.md S2; its gate in verify, ADR 0084)
describe('ci.yml SonarQube Cloud', () => {
  it('looks for an open pull request into main and gathers every project coverage only when there is one', () => {
    expect(stepOf(checks, 'sonar-pr').env['BRANCH']).toBe('${{ github.ref_name }}');
    expect(stepOf(checks, 'sonar-pr').run).toContain('gh pr list --head "$BRANCH" --base main --state open');
    expect(stepOf(checks, 'sonar-coverage').if).toBe("steps.sonar-pr.outputs.number != ''");
    expect(stepOf(checks, 'sonar-coverage').run).toBe('pnpm nx run-many -t unit functional');
    expect(stepOf(checks, 'sonar-coverage').continueOnError).toBe(true);
  });

  it('scans only after checks found such a pull request', () => {
    expect(sonar.if).toBe("needs.checks.outputs.sonar-pr != ''");
  });

  it('runs no project code in the job that holds id-token: only an install that skips every script, hoisted (#285)', () => {
    const runs = sonar.steps.flatMap((candidate) => (candidate.run === undefined ? [] : [candidate.run]));
    const install = 'pnpm install --frozen-lockfile --ignore-scripts --config.node-linker=hoisted';
    expect(runs.filter((run) => run.includes('pnpm'))).toEqual([install]);
    // The install is pinned above; its node-linker flag would match the runner names, so only the other lines are checked
    expect(runs.filter((run) => run !== install && /\b(nx|node|npx|vitest|playwright)\b/.test(run))).toEqual([]);
  });

  it('gives each Sonar token to one step: the baseline read, then the scan right after its own sign-in', () => {
    const scan = stepOf(sonar, 'scan');
    const baseline = stepOf(sonar, 'baseline');
    for (const id of ['auth-baseline', 'auth']) {
      expect(stepOf(sonar, id).uses).toMatch(/^SonarSource\/sonarqube-auth-action@/);
      expect(stepOf(sonar, id).with['export-env']).toBe('false');
    }
    expect(baseline.env['SONAR_TOKEN']).toBe('${{ steps.auth-baseline.outputs.sonar-token }}');
    expect(sonar.steps.indexOf(scan)).toBe(sonar.steps.indexOf(stepOf(sonar, 'auth')) + 1);
    expect(scan.env).toEqual({ SONAR_TOKEN: '${{ steps.auth.outputs.sonar-token }}' });
    const tokenHolders = sonar.steps.filter((candidate) => stringValues(candidate.env).some((value) => value.includes('sonar-token')));
    expect(tokenHolders).toEqual([baseline, scan]);
  });

  it('waits for a main analysis that contains the base before scanning (Sonar docs: an up-to-date target analysis)', () => {
    expect(sonar.steps.indexOf(stepOf(sonar, 'baseline'))).toBeLessThan(sonar.steps.indexOf(stepOf(sonar, 'scan')));
    expect(stepOf(sonar, 'baseline').run).toContain('api/project_branches/list');
    expect(stepOf(sonar, 'baseline').run).toContain('git merge-base --is-ancestor');
  });

  it('ties the scan to the pull request, with the explicit LCOV list, and waits for the quality gate', () => {
    const args = String(stepOf(sonar, 'scan').with['args']);
    for (const parameter of [
      '-Dsonar.pullrequest.key=${{ needs.checks.outputs.sonar-pr }}',
      '-Dsonar.pullrequest.base=main',
      '-Dsonar.pullrequest.provider=github',
      '-Dsonar.scm.revision=${{ github.sha }}',
      '-Dsonar.javascript.lcov.reportPaths=${{ steps.lcov.outputs.paths }}',
      '-Dsonar.qualitygate.wait=true',
    ]) {
      expect(args).toContain(parameter);
    }
  });

  it('fails closed: no Sonar step may fail softly', () => {
    expect(sonar.steps.filter((candidate) => candidate.continueOnError !== undefined)).toEqual([]);
  });
});

// One verify status from every job (#284, ADR 0084)
describe('ci.yml verify-status', () => {
  it("reads every job's result, the flaky retry and the owner's Sonar skip through env:", () => {
    expect(verifyStatus.env).toMatchObject({
      CHECKS: '${{ needs.checks.result }}',
      E2E: '${{ needs.e2e.result }}',
      SONAR: '${{ needs.sonar.result }}',
      SONAR_PR: '${{ needs.checks.outputs.sonar-pr }}',
      RETRIED: '${{ needs.checks.outputs.retried }}',
      SONAR_SKIP_REASON: '${{ inputs.sonar_skip_reason }}',
    });
  });

  it('names the failed jobs and steps from the run, and sets the verify status', () => {
    const run = stepOf(verifyStatus, 'status-final').run ?? '';
    expect(run).toContain('actions/runs/$RUN_ID/jobs');
    expect(run).toContain('context=verify');
    expect(run).toContain('$GITHUB_STEP_SUMMARY');
  });
});

// One recorded retry of a failed lint-to-functional step (Phase 4 plan P3, plan.md Complexity Tracking)
describe('ci.yml flaky-task retry', () => {
  const NX_COMMAND = 'pnpm nx affected -t lint typecheck typecheck-unit unit typecheck-functional functional --base="$NX_BASE" --head="$NX_HEAD"';

  it('lets the first attempt fail without failing the job, keeping its log with the reports', () => {
    expect(stepOf(checks, 'affected').continueOnError).toBe(true);
    expect(stepOf(checks, 'affected').shell).toBe('bash');
    expect(stepOf(checks, 'affected').run).toContain('| tee dist/reports/ci/affected-attempt-1.log');
  });

  it('runs the same command once more, right after, only when the first attempt failed', () => {
    expect(ids(checks).indexOf('affected-retry')).toBe(ids(checks).indexOf('affected') + 1);
    expect(stepOf(checks, 'affected-retry').if).toBe("steps.affected.outcome == 'failure'");
    expect(stepOf(checks, 'affected-retry').continueOnError).toBeUndefined();
    expect(stepOf(checks, 'affected-retry').run?.split('\n')[0]).toBe(NX_COMMAND);
  });

  it('records a pass on the retry as a flaky task, in an annotation, the job summary and the verify text', () => {
    expect(stepOf(checks, 'affected-retry').run).toContain('::warning title=Flaky task::');
    expect(stepOf(checks, 'affected-retry').run).toContain('$GITHUB_STEP_SUMMARY');
    expect(stepOf(verifyStatus, 'status-final').run).toContain('CI success after a retry');
  });
});
