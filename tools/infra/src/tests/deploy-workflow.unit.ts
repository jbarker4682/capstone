import { jobOf, readWorkflow, stringValues, type WorkflowJob, type WorkflowStep } from '../workflow.ts';

// The deploy workflow's safety properties (spec 013 Phase 5 T027; reviews/phase-5-plan P1-P5; ADR 0084), read from the
// parsed workflow; whether the steps work is shown by the first real run after a merge and by T030.
const workflow = readWorkflow('deploy.yml');
const verified = jobOf(workflow, 'verified');
const checks = jobOf(workflow, 'checks');
const e2e = jobOf(workflow, 'e2e');
const sonar = jobOf(workflow, 'sonar');
const deploy = jobOf(workflow, 'deploy');
const allSteps = [...workflow.jobs.values()].flatMap((job) => job.steps);
const ROLE = 'arn:aws:iam::${{ secrets.AWS_DEMO_ACCOUNT_ID }}:role/capstone-demo-github-deploy';
const NORMAL_PATH = "env.ROLLBACK_REGISTRY == ''";
// The demo's account, zone and domain (spec 015 contracts/infra-env-coordinates.md): never written in the workflow
const COORDINATES = ['AWS_DEMO_ACCOUNT_ID', 'AWS_DEMO_ZONE_ID', 'AWS_DEMO_ZONE_NAME'];
// The hosts a URL in deploy.yml may name. It names none today; a public host a later change needs is added here
const PUBLIC_HOSTS: readonly string[] = [];

function named(job: WorkflowJob, name: string): WorkflowStep {
  const found = job.steps.find((step) => step.name === name);
  if (!found) {throw new Error(`deploy.yml has no step named ${name}`);}
  return found;
}

function indexOf(job: WorkflowJob, name: string): number {
  return job.steps.indexOf(named(job, name));
}

describe('deploy.yml triggers', () => {
  it('runs on pushes to main and by hand with rollback_registry, skip_nx_cloud and the owner-only sonar_skip_reason (no reset_demo_db, D6)', () => {
    expect(workflow.on['push']).toEqual({ branches: ['main'] });
    expect(workflow.on['workflow_dispatch']).toMatchObject({
      inputs: {
        rollback_registry: { type: 'string', required: false },
        skip_nx_cloud: { type: 'boolean', default: false, required: false },
        sonar_skip_reason: { type: 'string', default: '', required: false },
      },
    });
    const dispatch = workflow.on['workflow_dispatch'];
    const inputs = typeof dispatch === 'object' && dispatch !== null && 'inputs' in dispatch ? dispatch.inputs : {};
    expect(Object.keys(inputs ?? {})).toEqual(['rollback_registry', 'skip_nx_cloud', 'sonar_skip_reason']);
  });

  it('runs one deploy at a time and never cancels one in progress', () => {
    expect(workflow.concurrency).toEqual({ group: 'deploy-demo', 'cancel-in-progress': false });
  });
});

describe('deploy.yml jobs and permissions (P2, ADR 0084)', () => {
  it('reads only the repository at the top level', () => {
    expect(workflow.permissions).toEqual({ contents: 'read' });
  });

  it('checks a push against its pull request head first, then runs checks, e2e and sonar only when needed, then deploy', () => {
    expect([...workflow.jobs.keys()]).toEqual(['verified', 'checks', 'e2e', 'sonar', 'deploy']);
    expect(verified.if).toBe("github.event_name == 'push'");
    expect(checks.needs).toBe('verified');
    expect(checks.if).toBe("always() && inputs.rollback_registry == '' && needs.verified.outputs.verified != 'true'");
    expect(e2e.needs).toBe('checks');
    expect(sonar.needs).toBe('checks');
    // Explicit, so a skipped or failed verified job does not skip them through the default success()
    for (const job of [e2e, sonar]) {expect(job.if).toBe("!cancelled() && needs.checks.result == 'success'");}
  });

  it('decides "verified" with the tools-infra bin, reading only the repository, pull requests and statuses', () => {
    expect(verified.permissions).toEqual({ contents: 'read', 'pull-requests': 'read', statuses: 'read' });
    expect(verified.environment).toBeUndefined();
    const step = verified.steps.find((candidate) => candidate.id === 'verified-pr');
    expect(step?.env['SHA']).toBe('${{ github.sha }}');
    expect(step?.run).toBe('node tools/infra/bin/verified-pr.js --sha "$SHA" >> "$GITHUB_OUTPUT"');
  });

  it('runs every test in jobs that cannot sign in to AWS', () => {
    expect(checks.permissions).toEqual({ contents: 'read', actions: 'read' });
    expect(e2e.permissions).toEqual({ contents: 'read' });
    for (const job of [checks, e2e]) {
      expect(job.environment).toBe('demo');
      expect(job.timeoutMinutes).toBe(30);
    }
  });

  it('deploys on a rollback, after a verified head, or when checks, e2e and Sonar passed (Sonar only by the owner skip); never after a failure', () => {
    expect(deploy.needs).toEqual(['verified', 'checks', 'e2e', 'sonar']);
    const condition = (deploy.if ?? '').replace(/\s+/g, ' ');
    expect(condition).toBe(
      "always() && ( inputs.rollback_registry != '' || needs.verified.outputs.verified == 'true' || (needs.checks.result == 'success' && needs.e2e.result == 'success' && (needs.sonar.result == 'success' || inputs.sonar_skip_reason != '')) )",
    );
    expect(deploy.permissions).toEqual({ contents: 'read', 'id-token': 'write', attestations: 'write' });
    expect(deploy.environment).toBe('demo');
    expect(deploy.timeoutMinutes).toBe(60);
  });

  it('gives the deploy job no outputs for other jobs: a masked value cannot be one', () => {
    expect(deploy.outputs).toBeUndefined();
  });

  it('uses the read-write Nx Cloud token from the demo environment in the jobs that run nx', () => {
    for (const job of [checks, e2e, deploy]) {
      expect(job.env['NX_CLOUD_ACCESS_TOKEN']).toBe('${{ secrets.NX_CLOUD_ACCESS_TOKEN_READ_WRITE }}');
      expect(job.env['NX_NO_CLOUD']).toBe("${{ inputs.skip_nx_cloud && 'true' || 'false' }}");
    }
  });
});

describe('deploy.yml expressions and secrets (P3, C7)', () => {
  it('passes rollback_registry and the owner skip through env:', () => {
    expect(deploy.env['ROLLBACK_REGISTRY']).toBe('${{ inputs.rollback_registry }}');
    expect(deploy.env['SONAR_SKIP_REASON']).toBe('${{ inputs.sonar_skip_reason }}');
  });

  it('binds every expression through env:, never inside a run: script', () => {
    const runs = allSteps.flatMap((step) => (step.run === undefined ? [] : [step.run]));
    expect(runs.filter((run) => run.includes('${{'))).toEqual([]);
  });

  it('holds no static AWS keys and never writes secrets', () => {
    const values = stringValues(workflow.document);
    expect(values.filter((value) => /AWS_ACCESS_KEY_ID|AWS_SECRET_ACCESS_KEY|init-secrets/.test(value))).toEqual([]);
  });

  it('gives the deploy job the demo coordinates as demo environment secrets, never as plain variables', () => {
    for (const name of COORDINATES) {expect(deploy.env[name]).toBe(`\${{ secrets.${name} }}`);}
    expect(stringValues(workflow.document).filter((value) => value.includes('vars.AWS_DEMO_'))).toEqual([]);
  });

  // By shape, so the test never holds the live values: an account ID is 12 digits standing alone (inside an ARN, a
  // bucket name or an aws:// address), which the hex of a pinned commit SHA never is; a URL may name only a listed
  // public host; and the demo host is `demo.` under a domain
  it('names no AWS account, no host outside the public list and no demo domain in any value', () => {
    const values = stringValues(workflow.document);
    expect(values.filter((value) => /(?<![0-9A-Za-z])\d{12}(?![0-9A-Za-z])/.test(value))).toEqual([]);
    const hosts = values.flatMap((value) => [...value.matchAll(/https?:\/\/([^\s/:?#"']+)/g)].flatMap((match) => match[1] ?? []));
    expect(hosts.filter((host) => !PUBLIC_HOSTS.includes(host))).toEqual([]);
    expect(values.filter((value) => /\bdemo\.[a-z0-9-]+\.[a-z]{2,}\b/i.test(value))).toEqual([]);
  });
});

describe('deploy.yml actions', () => {
  const uses = allSteps.flatMap((step) => (step.uses === undefined ? [] : [step.uses]));

  it('pins every action to a full commit SHA', () => {
    expect(uses.length).toBeGreaterThan(0);
    for (const action of uses) {expect(action).toMatch(/^[\w.-]+\/[\w.-]+(\/[\w./-]+)?@[0-9a-f]{40}$/);}
  });

  it('never caches .nx/cache with actions/cache', () => {
    expect(uses.filter((action) => action.startsWith('actions/cache@'))).toEqual([]);
  });
});

describe('deploy.yml checks and e2e jobs', () => {
  it('sets the base with nrwl/nx-set-shas on a full history, then runs schema sync to functional and the migrations check', () => {
    expect(checks.steps.find((step) => step.uses?.startsWith('actions/checkout@'))?.with['fetch-depth']).toBe(0);
    const shas = checks.steps.findIndex((step) => step.uses?.startsWith('nrwl/nx-set-shas@'));
    const gate = checks.steps.findIndex((step) => step.id === 'gate');
    expect(shas).toBeGreaterThanOrEqual(0);
    expect(gate).toBeGreaterThan(shas);
    const run = checks.steps[gate]?.run ?? '';
    expect(run).toContain(
      'pnpm nx affected -t schema-sync lint typecheck typecheck-unit unit typecheck-functional functional --base="$NX_BASE" --head="$NX_HEAD"',
    );
    expect(run).toContain("git status --porcelain -- ':(glob)**/migrations/**' ':(glob)**/erd.md'");
  });

  it('gathers every project coverage after the gate, softly, before uploading its reports (ADR 0080)', () => {
    const coverage = checks.steps.findIndex((step) => step.id === 'sonar-coverage');
    expect(checks.steps[coverage]?.run).toBe('pnpm nx run-many -t unit functional');
    expect(checks.steps[coverage]?.continueOnError).toBe(true);
    expect(coverage).toBeGreaterThan(checks.steps.findIndex((step) => step.id === 'gate'));
    expect(coverage).toBeLessThan(indexOf(checks, "Upload the checks' reports"));
  });

  it("runs the e2e tests on the checks job's base and head", () => {
    expect(e2e.env['NX_BASE']).toBe('${{ needs.checks.outputs.nx-base }}');
    expect(e2e.env['NX_HEAD']).toBe('${{ needs.checks.outputs.nx-head }}');
    expect(e2e.steps.find((step) => step.id === 'e2e')?.run).toBe('pnpm nx affected -t typecheck-e2e e2e --base="$NX_BASE" --head="$NX_HEAD"');
  });

  it('uploads the e2e reports last, whatever happened', () => {
    const upload = e2e.steps.at(-1);
    expect(upload?.uses).toMatch(/^actions\/upload-artifact@/);
    expect(upload?.if).toBe('always()');
    expect(upload?.with['name']).toBe('deploy-e2e-reports-${{ github.run_id }}');
  });
});

// SonarQube Cloud's main branch analysis when the full checks ran (ADR 0080, #255 plan 09-claude.md S3; ADR 0084)
describe('deploy.yml sonar job', () => {
  const runs = sonar.steps.flatMap((step) => (step.run === undefined ? [] : [step.run]));

  it('holds id-token for Sonar only: no AWS role, no environment', () => {
    expect(sonar.permissions).toEqual({ contents: 'read', 'id-token': 'write' });
    expect(sonar.environment).toBeUndefined();
    expect(sonar.steps.filter((step) => step.uses?.startsWith('aws-actions/'))).toEqual([]);
  });

  it('runs no project code: only an install that skips every script, hoisted (#285)', () => {
    const install = 'pnpm install --frozen-lockfile --ignore-scripts --config.node-linker=hoisted';
    expect(runs.filter((run) => run.includes('pnpm'))).toEqual([install]);
    // The install is pinned above; its node-linker flag would match the runner names, so only the other lines are checked
    expect(runs.filter((run) => run !== install && /\b(nx|node|npx|vitest|playwright)\b/.test(run))).toEqual([]);
  });

  it('hands the token to the scan alone, scans main with no branch or pull request parameter, and waits for the gate', () => {
    const auth = sonar.steps.find((step) => step.id === 'auth');
    const scan = sonar.steps.find((step) => step.id === 'scan');
    expect(auth?.with['export-env']).toBe('false');
    expect(scan?.env).toEqual({ SONAR_TOKEN: '${{ steps.auth.outputs.sonar-token }}' });
    const args = String(scan?.with['args']);
    expect(args).toContain('-Dsonar.javascript.lcov.reportPaths=${{ steps.lcov.outputs.paths }}');
    expect(args).toContain('-Dsonar.qualitygate.wait=true');
    expect(args).not.toMatch(/sonar\.(pullrequest|branch)\./);
  });

  it('fails closed: no Sonar step may fail softly', () => {
    expect(sonar.steps.filter((step) => step.continueOnError !== undefined)).toEqual([]);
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
      'pnpm nx run tools-infra:check-env',
      'pnpm nx run tools-test-common:install-browsers',
      'echo "SHORT_SHA=${GITHUB_SHA::7}" >> "$GITHUB_ENV"',
    ]);
  });

  it('validates the demo coordinates on both paths, before it signs in to AWS', () => {
    const validate = named(deploy, 'Validate AWS demo coordinates');
    expect(validate.if).toBeUndefined();
    expect(validate.run).toBe('pnpm nx run tools-infra:check-env');
    expect(indexOf(deploy, 'Validate AWS demo coordinates')).toBeLessThan(signIn);
  });

  it("records the owner's Sonar skip in the summary whenever it let the deploy go ahead", () => {
    const record = named(deploy, "Record the owner's SonarQube Cloud skip");
    expect(record.if).toBe("env.SONAR_SKIP_REASON != '' && env.SONAR_RESULT != 'success'");
    expect(record.run).toContain('$GITHUB_STEP_SUMMARY');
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

  it('deploys, migrates and seeds only on the normal path, after sign-in', () => {
    for (const name of [
      'Confirm the budget and cost anomaly guardrails',
      'Deploy CapstoneDemoStack',
      'Migrate the demo tenant\'s database',
      'Seed the demo tenant',
    ]) {
      expect(named(deploy, name).if).toBe(NORMAL_PATH);
      expect(indexOf(deploy, name)).toBeGreaterThan(signIn);
    }
    expect(named(deploy, "Migrate the demo tenant's database").run).toContain('--command migrate --tenant demo');
    expect(named(deploy, 'Seed the demo tenant').run).toContain('--command seed --tenant demo');
  });

  it('calls invoke-migrate only to migrate and seed, never --admin: the admin commands stay the owner\'s (ADR 0064 item 6, #254, ADR 0098)', () => {
    const callers = allSteps.filter((step) => step.run?.includes('tools-infra:invoke-migrate'));
    expect(callers.map((step) => step.name)).toEqual(["Migrate the demo tenant's database", 'Seed the demo tenant']);
    expect(callers.filter((step) => step.run?.includes('--admin'))).toEqual([]);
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

  it('masks each stack output in the log before it writes it as a step output', () => {
    // The outputs the later steps read, from their own expressions
    const read = new Set(
      stringValues(workflow.document).flatMap((value) => [...value.matchAll(/steps\.stack-outputs\.outputs\.(\w+)/g)].flatMap((match) => match[1] ?? [])),
    );
    expect(read.size).toBeGreaterThan(0);
    const lines = (named(deploy, 'Read the stack outputs').run ?? '').split('\n').map((line) => line.trim());
    const written = lines.indexOf('} >> "$GITHUB_OUTPUT"');
    for (const name of read) {
      const masked = lines.indexOf(`echo "::add-mask::$${name}"`);
      const output = lines.indexOf(`echo "${name}=$${name}"`);
      expect(masked).toBeGreaterThanOrEqual(0);
      expect(output).toBeGreaterThan(masked);
      expect(written).toBeGreaterThan(output);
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

  // Masking covers the log only: the smoke test's reports, which hold the live URL, must not leave the runner
  it('uploads one artifact, the SBOM file alone', () => {
    const uploads = deploy.steps.filter((step) => step.uses?.startsWith('actions/upload-artifact@'));
    expect(uploads).toEqual([named(deploy, 'Upload the SBOM')]);
    expect(uploads[0]?.with['path']).toBe('dist/reports/sbom.cdx.json');
  });
});
