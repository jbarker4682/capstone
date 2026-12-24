import { jobOf, readWorkflow, stringValues } from '../workflow.ts';

// The main analysis after a verified merge (ADR 0084, #284), read from the parsed workflow; whether it works is shown
// by the first push to main after the change merges.
const workflow = readWorkflow('sonar-main.yml');
const source = jobOf(workflow, 'coverage-source');
const sonar = jobOf(workflow, 'sonar');
const allSteps = [...workflow.jobs.values()].flatMap((job) => job.steps);

describe('sonar-main.yml', () => {
  it('runs on pushes to main in its own queue, never cancelling a running scan', () => {
    expect(workflow.on).toEqual({ push: { branches: ['main'] } });
    expect(workflow.concurrency).toEqual({ group: 'sonar-main', 'cancel-in-progress': false });
    expect(workflow.permissions).toEqual({ contents: 'read' });
  });

  it('scans only after verified-pr found the pull request run whose reports hold the coverage', () => {
    expect([...workflow.jobs.keys()]).toEqual(['coverage-source', 'sonar']);
    expect(source.permissions).toEqual({ contents: 'read', 'pull-requests': 'read', statuses: 'read' });
    const step = source.steps.find((candidate) => candidate.id === 'verified-pr');
    expect(step?.run).toBe('node tools/infra/bin/verified-pr.js --sha "$SHA" >> "$GITHUB_OUTPUT"');
    expect(sonar.needs).toBe('coverage-source');
    expect(sonar.if).toBe("needs.coverage-source.outputs.verified == 'true'");
  });

  it("downloads that run's checks reports with this run's token", () => {
    const download = sonar.steps.find((candidate) => candidate.uses?.startsWith('actions/download-artifact@'));
    expect(download?.with).toEqual({
      name: 'ci-checks-reports-${{ needs.coverage-source.outputs.run-id }}',
      path: 'dist/reports',
      'github-token': '${{ github.token }}',
      'run-id': '${{ needs.coverage-source.outputs.run-id }}',
    });
  });

  it('holds id-token in the sonar job only, which runs no project code', () => {
    expect(sonar.permissions).toEqual({ contents: 'read', actions: 'read', 'id-token': 'write' });
    expect(source.permissions?.['id-token']).toBeUndefined();
    const runs = sonar.steps.flatMap((candidate) => (candidate.run === undefined ? [] : [candidate.run]));
    const install = 'pnpm install --frozen-lockfile --ignore-scripts --config.node-linker=hoisted';
    expect(runs.filter((run) => run.includes('pnpm'))).toEqual([install]);
    // The install is pinned above; its node-linker flag would match the runner names, so only the other lines are checked
    expect(runs.filter((run) => run !== install && /\b(nx|node|npx|vitest|playwright)\b/.test(run))).toEqual([]);
  });

  it('hands the token to the scan alone and scans main, waiting for the gate', () => {
    const scan = sonar.steps.find((candidate) => candidate.id === 'scan');
    expect(scan?.env).toEqual({ SONAR_TOKEN: '${{ steps.auth.outputs.sonar-token }}' });
    const tokenHolders = sonar.steps.filter((candidate) => stringValues(candidate.env).some((value) => value.includes('sonar-token')));
    expect(tokenHolders).toEqual([scan]);
    const args = String(scan?.with['args']);
    expect(args).toContain('-Dsonar.qualitygate.wait=true');
    expect(args).not.toMatch(/sonar\.(pullrequest|branch)\./);
  });

  it('pins every action, binds every expression through env:, and never fails softly', () => {
    for (const step of allSteps) {
      if (step.uses !== undefined) {expect(step.uses).toMatch(/^[\w.-]+\/[\w.-]+(\/[\w./-]+)?@[0-9a-f]{40}$/);}
      expect(step.run?.includes('${{') ?? false).toBe(false);
      expect(step.continueOnError).toBeUndefined();
    }
  });
});
