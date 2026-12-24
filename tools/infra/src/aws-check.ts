/** The profile both agents' aws-mcp settings use; `--profile` overrides it. */
export const DEFAULT_PROFILE = 'capstone-demo';

/** What one probe found: whether it passed, and the line-sized fact behind that (a version, an ARN, an error). */
export interface ProbeOutcome {
  readonly ok: boolean;
  readonly detail: string;
}

/** The sign-in probe adds the account the profile signed in to. */
export interface IdentityProbe extends ProbeOutcome {
  readonly account?: string;
}

/** The aws-mcp probe adds what the server answered and how long the handshake took. */
export interface McpProbe extends ProbeOutcome {
  readonly serverName?: string;
  readonly toolCount?: number;
  readonly waitedMs: number;
}

/** The four probes, injected so tests pass fakes (the shape of `GuardrailReads`). */
export interface AwsProbes {
  readonly awsVersion: () => Promise<ProbeOutcome>;
  readonly uvxVersion: () => Promise<ProbeOutcome>;
  readonly identity: (profile: string) => Promise<IdentityProbe>;
  readonly mcp: (profile: string) => Promise<McpProbe>;
}

export interface AwsCheckResult {
  readonly ok: boolean;
  /** One line per check, in order; each failure says how to fix it. */
  readonly lines: readonly string[];
}

function identityLine(found: IdentityProbe, profile: string, account: string): { ok: boolean; line: string } {
  if (!found.ok) {return { ok: false, line: `not signed in: run aws login --profile ${profile} (${found.detail})` };}
  if (found.account !== account) {
    return { ok: false, line: `wrong account: ${found.account ?? 'none'}, expected ${account} (profile ${profile})` };
  }
  return { ok: true, line: `signed in: account ${account} as ${found.detail} (profile ${profile})` };
}

function mcpLine(found: McpProbe): string {
  if (!found.ok) {return `aws-mcp failed after ${found.waitedMs} ms: ${found.detail}`;}
  return `aws-mcp: ${found.serverName ?? 'server'} answered with ${found.toolCount ?? 0} tools in ${found.waitedMs} ms`;
}

/**
 * Checks, in order, that the AWS CLI and uvx are installed, that the profile is signed in to the demo account (the
 * given one), and that the aws-mcp server answers through its proxy (spec 012 Phase 7 plan P0). A check whose tool is
 * missing is reported as skipped. Reads only.
 */
export async function checkAws(probes: AwsProbes, profile: string, account: string): Promise<AwsCheckResult> {
  const lines: string[] = [];

  const aws = await probes.awsVersion();
  lines.push(aws.ok ? `aws cli: ${aws.detail}` : `missing: the AWS CLI v2 (${aws.detail})`);
  const uvx = await probes.uvxVersion();
  lines.push(uvx.ok ? `uvx: ${uvx.detail}` : `missing: uvx, from uv (${uvx.detail})`);

  let signedIn = false;
  if (aws.ok) {
    const identity = identityLine(await probes.identity(profile), profile, account);
    signedIn = identity.ok;
    lines.push(identity.line);
  } else {
    lines.push('skipped: the sign-in check needs the AWS CLI');
  }

  let mcpOk = false;
  if (uvx.ok) {
    const mcp = await probes.mcp(profile);
    mcpOk = mcp.ok;
    lines.push(mcpLine(mcp));
  } else {
    lines.push('skipped: the aws-mcp check needs uvx');
  }

  return { ok: aws.ok && uvx.ok && signedIn && mcpOk, lines };
}
