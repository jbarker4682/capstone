import { REGION } from '../../src/names.ts';
import { runBin, stubCommand, type StubCommand } from './stub-command.ts';

// `bootstrap` (bin/bootstrap.js) run as a child process with a stub `cdk` first on PATH (spec 015
// contracts/infra-env-coordinates.md section 3): the tests read what the bin would run and never reach the AWS CDK or
// AWS. The account is a placeholder.
const ACCOUNT = '123456789012';

let cdk: StubCommand;

afterEach(() => {
  cdk.remove();
});

// Each run starts Node and loads the whole CLI module, which takes seconds on a busy runner
describe('bootstrap', { timeout: 60_000 }, () => {
  it('runs cdk bootstrap once, for the account in the demo Region, with no version report and no notices', () => {
    cdk = stubCommand('cdk');
    const run = runBin('bootstrap', cdk, { AWS_DEMO_ACCOUNT_ID: ACCOUNT });
    expect(run.status).toBe(0);
    expect(cdk.calls()).toEqual([['bootstrap', `aws://${ACCOUNT}/${REGION}`, '--no-version-reporting', '--no-notices']]);
  });

  it("exits with cdk's own exit code", () => {
    cdk = stubCommand('cdk', 3);
    expect(runBin('bootstrap', cdk, { AWS_DEMO_ACCOUNT_ID: ACCOUNT }).status).toBe(3);
    expect(cdk.calls()).toHaveLength(1);
  });

  it.each<[string, Record<string, string>]>([
    ['missing', {}],
    ['malformed', { AWS_DEMO_ACCOUNT_ID: '12345678901' }],
  ])('exits 1, naming the setting, and never starts cdk when the account is %s', (_case, env) => {
    cdk = stubCommand('cdk');
    const run = runBin('bootstrap', cdk, env);
    expect(run.status).toBe(1);
    expect(run.stderr).toContain('AWS_DEMO_ACCOUNT_ID');
    expect(cdk.calls()).toEqual([]);
  });
});
