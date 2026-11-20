import { jobOf, readWorkflow, stringValues, type WorkflowJob, type WorkflowStep } from '../workflow.ts';

// The deploy workflow's safety properties (spec 013 Phase 5 T027; reviews/phase-5-plan P1-P5), read from the parsed
// workflow; whether the steps work is shown by the first real run at spec 013's merge and by T030.
const workflow = readWorkflow('deploy.yml');
const verify = jobOf(workflow, 'verify');
const deploy = jobOf(workflow, 'deploy');
const sonar = jobOf(workflow, 'sonar');
const allSteps = [...verify.steps, ...deploy.steps, ...sonar.steps];
const ROLE = 'arn:aws:iam::<aws-account-id>:role/capstone-demo-github-deploy';
const NORMAL_PATH = "env.ROLLBACK_REGISTRY == ''";

function named(job: WorkflowJob, name: string): WorkflowStep {
  const found = job.steps.find((step) => step.name === name);
  if (!found) throw new Error(`deploy.yml has no step named ${name}`);
  return found;
}

function indexOf(job: WorkflowJob, name: string): number {
  return job.steps.indexOf(named(job, name));
}

describe('deploy.yml triggers', () => {
  it('runs on pushes to main and by hand with rollback_registry and skip_nx_cloud only (no reset_demo_db, D6)', () => {
    expect(workflow.on['push']).toEqual({ branches: ['main'] });
    expect(workflow.on['workflow_dispatch']).toMatchObject({
      inputs: {
        rollback_registry: { type: 'string', required: false },
        skip_nx_cloud: { type: 'boolean', default: false, required: false },
      },
    });
    const dispatch = workflow.on['workflow_dispatch'];
    const inputs = typeof dispatch === 'object' && dispatch !== null && 'inputs' in dispatch ? dispatch.inputs : {};
    expect(Object.keys(inputs ?? {})).toEqual(['rollback_registry', 'skip_nx_cloud']);
  });

  it('runs one deploy at a time and never cancels one in progress', () => {
    expect(workflow.concurrency).toEqual({ group: 'deploy-demo', 'cancel-in-progress': false });
  });
});

describe('deploy.yml jobs and permissions (P2)', () => {
  it('reads only the repository at the top level', () => {
    expect(workflow.permissions).toEqual({ contents: 'read' });
  });

  it('runs every test in a verify job that cannot sign in to AWS', () => {
    expect(verify.permissions).toEqual({ contents: 'read', actions: 'read' });
    expect(verify.environment).toBe('demo');
    expect(verify.timeoutMinutes).toBe(30);
    expect(verify.if).toBe("inputs.rollback_registry == ''");
  });

  it('signs in only in the deploy job, after a passing or skipped verify', () => {
    expect(deploy.needs).toBe('verify');
    expect(deploy.if).toBe("always() && (needs.verify.result == 'success' || needs.verify.result == 'skipped')");
    expect(deploy.permissions).toEqual({ contents: 'read', 'id-token': 'write', attestations: 'write' });
    expect(deploy.environment).toEqual({ name: 'demo', url: '${{ steps.stack-outputs.outputs.cloudfront_url }}' });
    expect(deploy.timeoutMinutes).toBe(60);
  });

  it('uses the read-write Nx Cloud token from the demo environment in both jobs', () => {
    for (const job of [verify, deploy]) {
      expect(job.env['NX_CLOUD_ACCESS_TOKEN']).toBe('${{ secrets.NX_CLOUD_ACCESS_TOKEN_READ_WRITE }}');
      expect(job.env['NX_NO_CLOUD']).toBe("${{ inputs.skip_nx_cloud && 'true' || 'false' }}");
    }
  });
});

describe('deploy.yml expressions and secrets (P3, C7)', () => {
  it('passes rollback_registry through env:', () => {
    expect(deploy.env['ROLLBACK_REGISTRY']).toBe('${{ inputs.rollback_registry }}');
  });

  it('binds every expression through env:, never inside a run: script', () => {
    const runs = allSteps.flatMap((step) => (step.run === undefined ? [] : [step.run]));
    expect(runs.filter((run) => run.includes('${{'))).toEqual([]);
  });

  it('holds no static AWS keys and never writes secrets', () => {
    const values = stringValues(workflow.document);
    expect(values.filter((value) => /AWS_ACCESS_KEY_ID|AWS_SECRET_ACCESS_KEY|init-secrets/.test(value))).toEqual([]);
  });
});

describe('deploy.yml actions', () => {
  const uses = allSteps.flatMap((step) => (step.uses === undefined ? [] : [step.uses]));

  it('pins every action to a full commit SHA', () => {
    expect(uses.length).toBeGreaterThan(0);
    for (const action of uses) expect(action).toMatch(/^[\w.-]+\/[\w.-]+(\/[\w./-]+)?@[0-9a-f]{40}$/);
  });

  it('never caches .nx/cache with actions/cache', () => {
    expect(uses.filter((action) => action.startsWith('actions/cache@'))).toEqual([]);
  });
});

describe('deploy.yml verify job', () => {
  it('sets the base with nrwl/nx-set-shas on a full history, then runs the whole gate and the migrations check', () => {
    expect(verify.steps.find((step) => step.uses?.startsWith('actions/checkout@'))?.with['fetch-depth']).toBe(0);
    const shas = verify.steps.findIndex((step) => step.uses?.startsWith('nrwl/nx-set-shas@'));
    const gate = verify.steps.findIndex((step) => step.id === 'gate');
    expect(shas).toBeGreaterThanOrEqual(0);
    expect(gate).toBeGreaterThan(shas);
    const run = verify.steps[gate]?.run ?? '';
    expect(run).toContain(
      'pnpm nx affected -t schema-sync lint typecheck typecheck-unit unit typecheck-functional functional typecheck-e2e e2e --base="$NX_BASE" --head="$NX_HEAD"',
    );
    expect(run).toContain("git status --porcelain -- ':(glob)**/migrations/**' ':(glob)**/erd.md'");
  });

  it('gathers every project coverage after the gate, softly, before uploading its reports (ADR 0080)', () => {
    const coverage = verify.steps.findIndex((step) => step.id === 'sonar-coverage');
    expect(verify.steps[coverage]?.run).toBe('pnpm nx run-many -t unit functional');
    expect(verify.steps[coverage]?.continueOnError).toBe(true);
    expect(coverage).toBeGreaterThan(verify.steps.findIndex((step) => step.id === 'gate'));
    expect(coverage).toBeLessThan(indexOf(verify, 'Upload verify reports'));
  });
});

// SonarQube Cloud's main branch analysis (ADR 0080, #255 plan 09-claude.md S3)
describe('deploy.yml sonar job', () => {
  const runs = sonar.steps.flatMap((step) => (step.run === undefined ? [] : [step.run]));

  it('runs after a passing verify, beside deploy, which never waits for it', () => {
    expect([...workflow.jobs.keys()]).toEqual(['verify', 'deploy', 'sonar']);
    expect(sonar.needs).toBe('verify');
    expect(sonar.if).toBe("needs.verify.result == 'success'");
    expect(deploy.needs).toBe('verify');
  });

  it('holds id-token for Sonar only: no AWS role, no environment', () => {
    expect(sonar.permissions).toEqual({ contents: 'read', 'id-token': 'write' });
    expect(sonar.environment).toBeUndefined();
    expect(sonar.steps.filter((step) => step.uses?.startsWith('aws-actions/'))).toEqual([]);
  });

  it('runs no project code: only an install that skips every script', () => {
    expect(runs.filter((run) => run.includes('pnpm'))).toEqual(['pnpm install --frozen-lockfile --ignore-scripts']);
    expect(runs.filter((run) => /\b(nx|node|npx|vitest|playwright)\b/.test(run))).toEqual([]);
  });

  it('hands the token to the scan alone, and scans main with no branch or pull request parameter', () => {
    const auth = sonar.steps.find((step) => step.id === 'auth');
    const scan = sonar.steps.find((step) => step.id === 'scan');
    expect(auth?.with['export-env']).toBe('false');
    expect(scan?.env).toEqual({ SONAR_TOKEN: '${{ steps.auth.outputs.sonar-token }}' });
    const args = String(scan?.with['args']);
    expect(args).toContain('-Dsonar.javascript.lcov.reportPaths=${{ steps.lcov.outputs.paths }}');
    expect(args).not.toMatch(/sonar\.(pullrequest|branch)\./);
  });

  it('never fails on Sonar: sign-in and scan fail softly, with a warning', () => {
    expect(sonar.steps.find((step) => step.id === 'auth')?.continueOnError).toBe(true);
    expect(sonar.steps.find((step) => step.id === 'scan')?.continueOnError).toBe(true);
    expect(sonar.steps.at(-1)?.run).toContain('::warning title=SonarQube Cloud::');
  });
});

describe('deploy.yml deploy job', () => {
  const signIn = deploy.steps.findIndex((step) => step.uses?.startsWith('aws-actions/configure-aws-credentials@'));

  it('runs its setup on both paths, before any path-specific step (R1-C12)', () => {
    const firstConditional = deploy.steps.findIndex((step) => step.if !== undefined);
    const setup = deploy.steps.slice(0, firstConditional);
    expect(setup.map((step) => step.uses?.split('@')[0] ?? step.run)).toEqual([
      'actions/checkout',
      'pnpm/action-setup',
      'actions/setup-node',
      'pnpm install --frozen-lockfile',
      'pnpm nx run tools-test-common:install-browsers',
      'echo "SHORT_SHA=${GITHUB_SHA::7}" >> "$GITHUB_ENV"',
    ]);
  });

  it('signs in through OIDC to the deploy role on both paths', () => {
    expect(signIn).toBeGreaterThan(0);
    expect(deploy.steps[signIn]?.if).toBeUndefined();
    expect(deploy.steps[signIn]?.with).toEqual({ 'role-to-assume': ROLE, 'aws-region': 'us-east-1' });
  });

  it('attests the SBOM only on a normal deploy of a public repository (R2-C20)', () => {
    expect(named(deploy, 'Attest the SBOM\'s provenance').if).toBe(`${NORMAL_PATH} && !github.event.repository.private`);
    expect(indexOf(deploy, 'CycloneDX SBOM')).toBeLessThan(indexOf(deploy, "Attest the SBOM's provenance"));
  });

  it('deploys, installs and seeds only on the normal path, after sign-in', () => {
    for (const name of [
      'Confirm the budget and cost anomaly guardrails',
      'Deploy CapstoneDemoStack',
      'Install the demo tenant\'s database',
      'Seed the demo tenant',
    ]) {
      expect(named(deploy, name).if).toBe(NORMAL_PATH);
      expect(indexOf(deploy, name)).toBeGreaterThan(signIn);
    }
    expect(named(deploy, "Install the demo tenant's database").run).toContain('--command install --tenant demo');
    expect(named(deploy, 'Seed the demo tenant').run).toContain('--command seed --tenant demo');
  });

  it('calls invoke-migrate only to install and seed: reset and recreate stay the owner\'s (ADR 0064 item 6, #254)', () => {
    const callers = allSteps.filter((step) => step.run?.includes('tools-infra:invoke-migrate')).map((step) => step.name);
    expect(callers).toEqual(["Install the demo tenant's database", 'Seed the demo tenant']);
  });

  it('reads the stack outputs on both paths, after cdk deploy and before any release (P1)', () => {
    const outputs = deploy.steps.findIndex((step) => step.id === 'stack-outputs');
    expect(deploy.steps[outputs]?.if).toBeUndefined();
    expect(deploy.steps[outputs]?.run).toContain('describe-stacks --stack-name CapstoneDemoStack');
    expect(outputs).toBeGreaterThan(indexOf(deploy, 'Seed the demo tenant'));
    for (const name of ['Publish the web apps', 'Release the web apps', 'Roll back registry.json by pointer']) {
      expect(indexOf(deploy, name)).toBeGreaterThan(outputs);
    }
  });

  it('publishes and releases on the normal path, and only repoints the registry on the rollback path', () => {
    expect(named(deploy, 'Publish the web apps').if).toBe(NORMAL_PATH);
    expect(named(deploy, 'Release the web apps').if).toBe(NORMAL_PATH);
    expect(named(deploy, 'Release the web apps').run).toContain('--version-suffix "git-$SHORT_SHA"');
    const rollback = named(deploy, 'Roll back registry.json by pointer');
    expect(rollback.if).toBe("env.ROLLBACK_REGISTRY != ''");
    // Pairs from the input, each one quoted array element (Nx drops JSON's quotes, T030 rollback run)
    expect(rollback.shell).toBe('bash');
    expect(rollback.run).toContain('read -ra pairs <<< "$ROLLBACK_REGISTRY"');
    expect(rollback.run).toContain('overrides+=(--registry-override "$pair")');
    for (const name of ['Release the web apps', 'Roll back registry.json by pointer']) {
      expect(named(deploy, name).env).toEqual({
        BUCKET: '${{ steps.stack-outputs.outputs.bucket }}',
        DISTRIBUTION_ID: '${{ steps.stack-outputs.outputs.distribution_id }}',
        CLOUDFRONT_URL: '${{ steps.stack-outputs.outputs.cloudfront_url }}',
      });
    }
  });

  it('smoke-tests the live URL on both paths, from the stack outputs through env:', () => {
    const smoke = deploy.steps.find((step) => step.id === 'smoke');
    expect(smoke?.if).toBeUndefined();
    expect(smoke?.env).toEqual({ CLOUDFRONT_URL: '${{ steps.stack-outputs.outputs.cloudfront_url }}' });
    expect(smoke?.run).toBe('pnpm nx run host-e2e:smoke --skip-nx-cache');
  });

  it('restores the snapshot only after a failed smoke test on a normal deploy that saved one (R1-C12, R2-C17)', () => {
    const restore = named(deploy, 'Restore the pre-release snapshot');
    expect(restore.if).toBe(
      "failure() && env.ROLLBACK_REGISTRY == '' && steps.smoke.outcome == 'failure' && hashFiles('dist/tools/deploy/previous/absent.json') != ''",
    );
    expect(restore.run).toContain('--restore dist/tools/deploy/previous');
    expect(indexOf(deploy, 'Restore the pre-release snapshot')).toBeGreaterThan(deploy.steps.findIndex((step) => step.id === 'smoke'));
  });
});
