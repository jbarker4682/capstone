import { runBin, stubCommand, type StubCommand } from './stub-command.ts';

// `check-env` (bin/check-env.js) as deploy.yml runs it before AWS sign-in (spec 015 contracts/infra-env-coordinates.md
// section 3): run as a child process with placeholder coordinates only. No test names a real account, zone or domain.
const VALID = {
  AWS_DEMO_ACCOUNT_ID: '123456789012',
  AWS_DEMO_ZONE_ID: 'Z00000000000000000000',
  AWS_DEMO_ZONE_NAME: 'example.test',
};
const NAMES = Object.keys(VALID);
const SILENT_PASS = { status: 0, stdout: '', stderr: '' };

// The settings an error names, in the settings' own order
function named(stderr: string): string[] {
  return NAMES.filter((name) => stderr.includes(name));
}

// A stub cdk first on PATH, as in bootstrap.test.ts: the run can start no installed command
let cdk: StubCommand;

beforeEach(() => {
  cdk = stubCommand('cdk');
});

afterEach(() => {
  cdk.remove();
});

// Each run starts Node and loads the whole CLI module, which takes seconds on a busy runner
describe('check-env', { timeout: 60_000 }, () => {
  it('exits 0 and prints nothing when the three coordinates are valid', () => {
    expect(runBin('check-env', cdk, VALID)).toEqual(SILENT_PASS);
  });

  it('accepts a zone name in mixed case and values with spaces around them', () => {
    const run = runBin('check-env', cdk, {
      AWS_DEMO_ACCOUNT_ID: ` ${VALID.AWS_DEMO_ACCOUNT_ID} `,
      AWS_DEMO_ZONE_ID: ` ${VALID.AWS_DEMO_ZONE_ID} `,
      AWS_DEMO_ZONE_NAME: ` ${VALID.AWS_DEMO_ZONE_NAME.toUpperCase()} `,
    });
    expect(run).toEqual(SILENT_PASS);
  });

  it.each(NAMES)('exits 1 and names only %s when it alone is missing', (missing) => {
    const run = runBin('check-env', cdk, Object.fromEntries(Object.entries(VALID).filter(([name]) => name !== missing)));
    expect(run.status).toBe(1);
    expect(run.stdout).toBe('');
    expect(named(run.stderr)).toEqual([missing]);
  });

  it('names all three in one run when none is set', () => {
    const run = runBin('check-env', cdk, {});
    expect(run.status).toBe(1);
    expect(run.stdout).toBe('');
    expect(named(run.stderr)).toEqual(NAMES);
  });

  it.each([
    ['AWS_DEMO_ACCOUNT_ID', 'eleven digits', '12345678901'],
    ['AWS_DEMO_ZONE_ID', 'no Z at the start', 'A00000000000000000000'],
    ['AWS_DEMO_ZONE_NAME', 'a name with no dot', 'malformed-zone'],
  ])('exits 1 and names only %s when it is malformed (%s), without printing the value', (name, _case, value) => {
    const run = runBin('check-env', cdk, { ...VALID, [name]: value });
    expect(run.status).toBe(1);
    expect(named(run.stderr)).toEqual([name]);
    expect(`${run.stdout}${run.stderr}`).not.toContain(value);
  });

  it('names every malformed setting in one run', () => {
    const run = runBin('check-env', cdk, { AWS_DEMO_ACCOUNT_ID: 'x', AWS_DEMO_ZONE_ID: 'y', AWS_DEMO_ZONE_NAME: 'z' });
    expect(run.status).toBe(1);
    expect(named(run.stderr)).toEqual(NAMES);
  });
});
