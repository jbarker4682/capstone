import { checkAws, type AwsProbes, type IdentityProbe, type McpProbe, type ProbeOutcome } from '../aws-check.ts';

// One command tells an agent or the owner whether AWS access works, with a fix per failure (spec 012 Phase 7 P0)
const PROFILE = 'test-profile';
// A placeholder for the account the profile must sign in to; the command reads the real one from the environment
const ACCOUNT = '123456789012';
const ARN = `arn:aws:sts::${ACCOUNT}:assumed-role/test/session`;

const SERVER = 'test-server';
const TOOL_COUNT = 7;

interface Found {
  readonly aws: ProbeOutcome;
  readonly uvx: ProbeOutcome;
  readonly identity: IdentityProbe;
  readonly mcp: McpProbe;
}

const passing: Found = {
  aws: { ok: true, detail: 'aws-cli/2.0.0' },
  uvx: { ok: true, detail: 'uvx 0.1.0' },
  identity: { ok: true, detail: ARN, account: ACCOUNT },
  mcp: { ok: true, detail: 'ok', serverName: SERVER, toolCount: TOOL_COUNT, waitedMs: 42 },
};

function probes(overrides: Partial<Found> = {}) {
  const found = { ...passing, ...overrides };
  const asked: string[] = [];
  const injected: AwsProbes = {
    awsVersion: () => Promise.resolve(found.aws),
    uvxVersion: () => Promise.resolve(found.uvx),
    identity: (profile) => {
      asked.push(`identity:${profile}`);
      return Promise.resolve(found.identity);
    },
    mcp: (profile) => {
      asked.push(`mcp:${profile}`);
      return Promise.resolve(found.mcp);
    },
  };
  return { injected, asked };
}

describe('checkAws', () => {
  it('passes when all four checks pass, asking each probe for the given profile', async () => {
    const { injected, asked } = probes();
    const result = await checkAws(injected, PROFILE, ACCOUNT);
    expect(result.ok).toBe(true);
    expect(result.lines).toHaveLength(4);
    expect(result.lines[0]).toContain(passing.aws.detail);
    expect(result.lines[1]).toContain(passing.uvx.detail);
    expect(result.lines[2]).toContain(ARN);
    expect(result.lines[3]).toContain(SERVER);
    expect(result.lines[3]).toContain(String(TOOL_COUNT));
    expect(asked).toEqual([`identity:${PROFILE}`, `mcp:${PROFILE}`]);
  });

  it('tells the user to sign in again when the profile is not signed in', async () => {
    const detail = 'Your session has expired.';
    const result = await checkAws(probes({ identity: { ok: false, detail } }).injected, PROFILE, ACCOUNT);
    expect(result.ok).toBe(false);
    expect(result.lines[2]).toContain(`aws login --profile ${PROFILE}`);
    expect(result.lines[2]).toContain(detail);
  });

  it('names the expected account when the profile signs in to another one', async () => {
    const other = '000000000000';
    const result = await checkAws(probes({ identity: { ok: true, detail: ARN, account: other } }).injected, PROFILE, ACCOUNT);
    expect(result.ok).toBe(false);
    expect(result.lines[2]).toContain(other);
    expect(result.lines[2]).toContain(ACCOUNT);
  });

  it('reports a failed aws-mcp handshake with its error and wait', async () => {
    const mcp = { ok: false, detail: 'proxy exited: credentials not found', waitedMs: 1234 };
    const result = await checkAws(probes({ mcp }).injected, PROFILE, ACCOUNT);
    expect(result.ok).toBe(false);
    expect(result.lines[3]).toContain(mcp.detail);
    expect(result.lines[3]).toContain(String(mcp.waitedMs));
  });

  it('skips the checks whose tool is missing, without calling their probes', async () => {
    const { injected, asked } = probes({ aws: { ok: false, detail: 'aws: not found' }, uvx: { ok: false, detail: 'uvx: not found' } });
    const result = await checkAws(injected, PROFILE, ACCOUNT);
    expect(result.ok).toBe(false);
    expect(result.lines[2]).toContain('skipped');
    expect(result.lines[3]).toContain('skipped');
    expect(asked).toEqual([]);
  });
});
