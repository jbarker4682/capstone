import { jobOf, readWorkflow, stringValues } from '../workflow.ts';

// The PR gate's safety properties (spec 013 Phase 3, reviews/phase-3-plan P3 and A1-A2), read from the parsed
// workflow; whether the shell steps work is shown by a real run, not by matching their text.
const workflow = readWorkflow('ci.yml');
const verify = jobOf(workflow, 'verify');
const sonar = jobOf(workflow, 'sonar');
const stepIds = verify.steps.map((step) => step.id);
const allSteps = [...workflow.jobs.values()].flatMap((job) => job.steps);

function sonarStep(id: string) {
  const found = sonar.steps.find((candidate) => candidate.id === id);
  if (!found) throw new Error(`ci.yml's sonar job has no step with id ${id}`);
  return found;
}

function step(id: string) {
  const found = verify.steps.find((candidate) => candidate.id === id);
  if (!found) throw new Error(`ci.yml has no step with id ${id}`);
  return found;
}

describe('ci.yml triggers', () => {
  it('runs only when dispatched, with the skip_nx_cloud switch', () => {
    expect(Object.keys(workflow.on)).toEqual(['workflow_dispatch']);
    expect(workflow.on['workflow_dispatch']).toMatchObject({
      inputs: { skip_nx_cloud: { type: 'boolean', default: false, required: false } },
    });
  });
});

describe('ci.yml permissions and secrets', () => {
  it('reads the repository, its workflow runs and pull requests, and writes only commit statuses', () => {
    expect(workflow.permissions).toEqual({ contents: 'read', statuses: 'write', actions: 'read', 'pull-requests': 'read' });
    expect(verify.permissions).toBeUndefined();
  });

  it('gives id-token only to the sonar job, which reads the repository and nothing else (ADR 0080)', () => {
    expect([...workflow.jobs.keys()]).toEqual(['verify', 'sonar']);
    expect(sonar.permissions).toEqual({ contents: 'read', 'id-token': 'write' });
  });

  it('uses the read-only Nx Cloud token and never names the read-write one', () => {
    expect(verify.env['NX_CLOUD_ACCESS_TOKEN']).toBe('${{ secrets.NX_CLOUD_ACCESS_TOKEN_READ_ONLY }}');
    expect(stringValues(workflow.document).filter((value) => value.includes('NX_CLOUD_ACCESS_TOKEN_READ_WRITE'))).toEqual([]);
  });

  it('binds every expression through env:, never inside a run: script', () => {
    const runs = allSteps.flatMap((candidate) => (candidate.run === undefined ? [] : [candidate.run]));
    expect(runs.filter((run) => run.includes('${{'))).toEqual([]);
  });
});

describe('ci.yml job limits', () => {
  it('stops after 30 minutes', () => {
    expect(verify.timeoutMinutes).toBe(30);
  });
});

describe('ci.yml actions', () => {
  const uses = verify.steps.flatMap((candidate) => (candidate.uses === undefined ? [] : [candidate.uses]));

  it('pins every action in every job to a full commit SHA', () => {
    const everyUse = allSteps.flatMap((candidate) => (candidate.uses === undefined ? [] : [candidate.uses]));
    expect(everyUse.length).toBeGreaterThan(uses.length);
    for (const action of everyUse) expect(action).toMatch(/^[\w.-]+\/[\w.-]+(\/[\w./-]+)?@[0-9a-f]{40}$/);
  });

  it('checks out the full history for nx affected and gitleaks', () => {
    const checkout = verify.steps.find((candidate) => candidate.uses?.startsWith('actions/checkout@'));
    expect(checkout?.with['fetch-depth']).toBe(0);
  });

  it('sets the Nx base with ci-base (last passing run, else the merge base), not nrwl/nx-set-shas', () => {
    expect(uses.filter((action) => action.startsWith('nrwl/nx-set-shas@'))).toEqual([]);
    expect(step('nx-base').if).toBeUndefined();
    expect(step('nx-base').env['BRANCH']).toBe('${{ github.ref_name }}');
    expect(step('nx-base').run).toContain('node tools/infra/bin/ci-base.js --branch "$BRANCH"');
  });

  it('never caches .nx/cache with actions/cache', () => {
    const cached = verify.steps.filter(
      (candidate) =>
        candidate.uses?.startsWith('actions/cache@') && stringValues(candidate.with).some((value) => value.includes('.nx/cache')),
    );
    expect(cached).toEqual([]);
  });
});

describe('ci.yml gitleaks pin', () => {
  it('pins a gitleaks release that reads [[allowlists]] (8.25.0 and later) with its SHA-256', () => {
    const version = String(verify.env['GITLEAKS_VERSION']);
    const [major = 0, minor = 0] = version.split('.').map(Number);
    expect(version).toMatch(/^\d+\.\d+\.\d+$/);
    expect(major > 8 || (major === 8 && minor >= 25)).toBe(true);
    expect(verify.env['GITLEAKS_SHA256']).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe('ci.yml step order', () => {
  it('reports verify as pending first and its result last, whatever happened', () => {
    expect(stepIds[0]).toBe('status-pending');
    expect(stepIds.at(-1)).toBe('status-final');
    expect(step('status-final').if).toBe('always()');
  });

  it('runs the lint-to-functional, e2e and Lighthouse steps through nx affected', () => {
    expect(step('affected').run).toContain('pnpm nx affected -t lint typecheck typecheck-unit unit typecheck-functional functional --base="$NX_BASE" --head="$NX_HEAD"');
    expect(step('e2e').run).toBe('pnpm nx affected -t typecheck-e2e e2e --base="$NX_BASE" --head="$NX_HEAD"');
    expect(step('lhci').run).toBe('pnpm nx affected -t lhci --base="$NX_BASE" --head="$NX_HEAD"');
  });

  it('runs knip over the whole workspace after the lint-to-functional steps (ADR 0080)', () => {
    expect(step('knip').run).toBe('pnpm nx run tools-lint:knip');
    expect(step('knip').if).toBeUndefined();
    expect(stepIds.indexOf('knip')).toBeGreaterThan(stepIds.indexOf('affected-retry'));
    expect(stepIds.indexOf('knip')).toBeLessThan(stepIds.indexOf('docker-missing'));
  });

  it('stops Docker only after every Docker-dependent step, and only when its projects are affected', () => {
    const dockerMissing = stepIds.indexOf('docker-missing');
    for (const id of ['affected', 'sonar-coverage', 'e2e', 'lhci', 'docker-scope']) expect(stepIds.indexOf(id)).toBeLessThan(dockerMissing);
    expect(step('docker-missing').if).toBe("steps.docker-scope.outputs.run == 'true'");
  });
});

// SonarQube Cloud's pull request analysis (ADR 0080, #255 plan 09-claude.md S2)
describe('ci.yml SonarQube Cloud', () => {
  it('looks for an open pull request into main and gathers every project coverage only when there is one', () => {
    expect(step('sonar-pr').env['BRANCH']).toBe('${{ github.ref_name }}');
    expect(step('sonar-pr').run).toContain('gh pr list --head "$BRANCH" --base main --state open');
    expect(step('sonar-coverage').if).toBe("steps.sonar-pr.outputs.number != ''");
    expect(step('sonar-coverage').run).toBe('pnpm nx run-many -t unit functional');
    expect(step('sonar-coverage').continueOnError).toBe(true);
  });

  it('scans only after verify found such a pull request', () => {
    expect(sonar.needs).toBe('verify');
    expect(sonar.if).toBe("needs.verify.outputs.sonar-pr != ''");
  });

  it('runs no project code in the job that holds id-token: only an install that skips every script', () => {
    const runs = sonar.steps.flatMap((candidate) => (candidate.run === undefined ? [] : [candidate.run]));
    expect(runs.filter((run) => run.includes('pnpm'))).toEqual(['pnpm install --frozen-lockfile --ignore-scripts']);
    expect(runs.filter((run) => /\b(nx|node|npx|vitest|playwright)\b/.test(run))).toEqual([]);
  });

  it('signs in right before the scan and hands the token to the scan step alone', () => {
    const auth = sonarStep('auth');
    const scan = sonarStep('scan');
    expect(auth.uses).toMatch(/^SonarSource\/sonarqube-auth-action@/);
    expect(auth.with['export-env']).toBe('false');
    expect(sonar.steps.indexOf(scan)).toBe(sonar.steps.indexOf(auth) + 1);
    expect(scan.uses).toMatch(/^SonarSource\/sonarqube-scan-action@/);
    expect(scan.env).toEqual({ SONAR_TOKEN: '${{ steps.auth.outputs.sonar-token }}' });
    const tokenHolders = sonar.steps.filter((candidate) => stringValues(candidate.env).some((value) => value.includes('sonar-token')));
    expect(tokenHolders).toEqual([scan]);
  });

  it('ties the scan to the pull request, with the explicit LCOV list', () => {
    const args = String(sonarStep('scan').with['args']);
    for (const parameter of [
      '-Dsonar.pullrequest.key=${{ needs.verify.outputs.sonar-pr }}',
      '-Dsonar.pullrequest.base=main',
      '-Dsonar.pullrequest.provider=github',
      '-Dsonar.scm.revision=${{ github.sha }}',
      '-Dsonar.javascript.lcov.reportPaths=${{ steps.lcov.outputs.paths }}',
    ]) {
      expect(args).toContain(parameter);
    }
  });

  it('never fails on Sonar: sign-in and scan fail softly, with a warning', () => {
    expect(sonarStep('auth').continueOnError).toBe(true);
    expect(sonarStep('scan').continueOnError).toBe(true);
    const report = sonar.steps.at(-1);
    expect(report?.if).toBe("steps.auth.outcome == 'failure' || steps.scan.outcome == 'failure'");
    expect(report?.run).toContain('::warning title=SonarQube Cloud::');
  });
});

// One recorded retry of a failed lint-to-functional step (Phase 4 plan P3, plan.md Complexity Tracking)
describe('ci.yml flaky-task retry', () => {
  const NX_COMMAND = 'pnpm nx affected -t lint typecheck typecheck-unit unit typecheck-functional functional --base="$NX_BASE" --head="$NX_HEAD"';

  it('lets the first attempt fail without failing the job, keeping its log with the reports', () => {
    expect(step('affected').continueOnError).toBe(true);
    expect(step('affected').shell).toBe('bash');
    expect(step('affected').run).toContain('| tee dist/reports/ci/affected-attempt-1.log');
  });

  it('runs the same command once more, right after, only when the first attempt failed', () => {
    expect(stepIds.indexOf('affected-retry')).toBe(stepIds.indexOf('affected') + 1);
    expect(step('affected-retry').if).toBe("steps.affected.outcome == 'failure'");
    expect(step('affected-retry').continueOnError).toBeUndefined();
    expect(step('affected-retry').run?.split('\n')[0]).toBe(NX_COMMAND);
  });

  it('records a pass on the retry as a flaky task, in an annotation, the job summary and the verify text', () => {
    expect(step('affected-retry').run).toContain('::warning title=Flaky task::');
    expect(step('affected-retry').run).toContain('$GITHUB_STEP_SUMMARY');
    expect(step('status-final').env['RETRIED']).toBe("${{ steps.affected-retry.outcome == 'success' }}");
    expect(step('status-final').run).toContain('CI success after a retry');
  });
});
