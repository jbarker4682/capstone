import { execFile, spawn } from 'node:child_process';
import { parseArgs, promisify } from 'node:util';
import { BudgetsClient, paginateDescribeBudgets, type Budget } from '@aws-sdk/client-budgets';
import {
  AdminCreateUserCommand,
  AdminSetUserPasswordCommand,
  CognitoIdentityProviderClient,
  paginateListUsers,
} from '@aws-sdk/client-cognito-identity-provider';
import {
  CostExplorerClient,
  GetAnomalyMonitorsCommand,
  GetAnomalySubscriptionsCommand,
  type AnomalyMonitor,
  type AnomalySubscription,
} from '@aws-sdk/client-cost-explorer';
import { InvokeCommand, LambdaClient } from '@aws-sdk/client-lambda';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { z } from 'zod';
import { checkAws, DEFAULT_PROFILE, type IdentityProbe, type McpProbe, type ProbeOutcome } from './aws-check.ts';
import { ciBase } from './ci-base.ts';
import { GITHUB_OIDC_STACK_POLICY } from './github-oidc-stack.ts';
import { invokeMigrate, migrateFunctionName, parseMigrateEvent } from './invoke-migrate.ts';
import { DEMO_PERSONA_LOGINS, readAccountId, readDemoCoordinates, REGION } from './names.ts';
import { generatePassword, parseProvisionArgs, provisionDemoUsers, type UserDirectory } from './provision-demo-users.ts';
import { githubReads, verifiedPr } from './verified-pr.ts';
import { verifyGuardrails } from './verify-guardrails.ts';

const run = promisify(execFile);

async function runCiBase(args: string[]): Promise<void> {
  const { values } = parseArgs({ args, options: { branch: { type: 'string' } } });
  const branch = values.branch;
  if (branch === undefined || branch === '') {throw new Error('ci-base: --branch <name> is required');}
  const base = await ciBase(
    {
      listPassingHeads: async (name) => {
        const { stdout } = await run('gh', ['run', 'list', '--workflow', 'ci.yml', '--branch', name, '--status', 'success', '--limit', '100', '--json', 'headSha']);
        const runs: unknown = JSON.parse(stdout);
        if (!Array.isArray(runs)) {throw new Error('ci-base: gh run list did not return a list');}
        return runs.flatMap((entry: unknown) =>
          typeof entry === 'object' && entry !== null && 'headSha' in entry && typeof entry.headSha === 'string' ? [entry.headSha] : [],
        );
      },
      // Exit 0: an ancestor; exit 1: not one; anything else (an unknown commit): treated as not one
      isAncestor: (sha) =>
        run('git', ['merge-base', '--is-ancestor', sha, 'HEAD']).then(
          () => true,
          () => false,
        ),
      mergeBase: async () => (await run('git', ['merge-base', 'origin/main', 'HEAD'])).stdout.trim(),
    },
    branch,
  );
  console.error(`ci-base: ${base.reason}`);
  console.log(base.sha);
}

async function ghApi(path: string): Promise<unknown> {
  const { stdout } = await run('gh', ['api', path]);
  const parsed: unknown = JSON.parse(stdout);
  return parsed;
}

async function runVerifiedPr(args: string[]): Promise<void> {
  const { values } = parseArgs({ args, options: { sha: { type: 'string' } } });
  const sha = values.sha;
  if (sha === undefined || sha === '') {throw new Error('verified-pr: --sha <commit> is required');}
  const repo = process.env['GITHUB_REPOSITORY'];
  if (repo === undefined || repo === '') {throw new Error('verified-pr: GITHUB_REPOSITORY is not set');}
  const result = await verifiedPr(githubReads(ghApi, repo), sha);
  console.error(`verified-pr: ${result.reason}`);
  // key=value lines for $GITHUB_OUTPUT
  console.log(`verified=${String(result.verified)}`);
  console.log(`run-id=${result.runId ?? ''}`);
}

async function listMonitors(client: CostExplorerClient): Promise<AnomalyMonitor[]> {
  const monitors: AnomalyMonitor[] = [];
  let token: string | undefined;
  do {
    const page = await client.send(new GetAnomalyMonitorsCommand({ NextPageToken: token }));
    monitors.push(...(page.AnomalyMonitors ?? []));
    token = page.NextPageToken;
  } while (token !== undefined);
  return monitors;
}

async function listSubscriptions(client: CostExplorerClient): Promise<AnomalySubscription[]> {
  const subscriptions: AnomalySubscription[] = [];
  let token: string | undefined;
  do {
    const page = await client.send(new GetAnomalySubscriptionsCommand({ NextPageToken: token }));
    subscriptions.push(...(page.AnomalySubscriptions ?? []));
    token = page.NextPageToken;
  } while (token !== undefined);
  return subscriptions;
}

async function runVerifyGuardrails(): Promise<void> {
  const account = readAccountId();
  const budgets = new BudgetsClient({ region: REGION });
  const costExplorer = new CostExplorerClient({ region: REGION });
  const result = await verifyGuardrails({
    budgets: async () => {
      const found: Budget[] = [];
      for await (const page of paginateDescribeBudgets({ client: budgets }, { AccountId: account })) {found.push(...(page.Budgets ?? []));}
      return found;
    },
    monitors: () => listMonitors(costExplorer),
    subscriptions: () => listSubscriptions(costExplorer),
  });
  for (const line of result.lines) {console.log(line);}
  if (!result.ok) {throw new Error('verify-guardrails: a guardrail is missing');}
}

async function runInvokeMigrate(args: string[]): Promise<void> {
  const { values } = parseArgs({ args, options: { command: { type: 'string' }, tenant: { type: 'string' }, admin: { type: 'boolean', default: false } } });
  const event = parseMigrateEvent({ command: values.command, tenant: values.tenant });
  const functionName = migrateFunctionName(values.admin);
  const lambda = new LambdaClient({ region: REGION });
  const result = await invokeMigrate(async (payload) => {
    const reply = await lambda.send(
      new InvokeCommand({ FunctionName: functionName, InvocationType: 'RequestResponse', Payload: new TextEncoder().encode(JSON.stringify(payload)) }),
    );
    return { statusCode: reply.StatusCode, functionError: reply.FunctionError, payload: new TextDecoder().decode(reply.Payload) };
  }, event);
  for (const line of result.lines) {console.log(line);}
  if (!result.ok) {throw new Error(`invoke-migrate: ${event.command} failed`);}
}

// The demo's user pool through the AWS SDK: ListUsers, which Cognito does not bill as a detailed-attributes read (the
// demo's few users fit in one page), AdminCreateUser with no invitation, AdminSetUserPassword with a permanent password
function cognitoDirectory(client: CognitoIdentityProviderClient, userPoolId: string): UserDirectory {
  return {
    existing: async () => {
      const names: string[] = [];
      for await (const page of paginateListUsers({ client }, { UserPoolId: userPoolId })) {
        for (const user of page.Users ?? []) {if (user.Username !== undefined) {names.push(user.Username);}}
      }
      return names;
    },
    create: async (login) => {
      await client.send(new AdminCreateUserCommand({ UserPoolId: userPoolId, Username: login, MessageAction: 'SUPPRESS' }));
    },
    setPermanentPassword: async (login, password) => {
      await client.send(new AdminSetUserPasswordCommand({ UserPoolId: userPoolId, Username: login, Password: password, Permanent: true }));
    },
  };
}

// Prints each new password once, to the owner's terminal only; it writes no file (ADR 0089)
async function runProvisionDemoUsers(args: string[]): Promise<void> {
  const { userPoolId, rotate } = parseProvisionArgs(args);
  const directory = cognitoDirectory(new CognitoIdentityProviderClient({ region: REGION }), userPoolId);
  const lines = await provisionDemoUsers(directory, DEMO_PERSONA_LOGINS, { rotate, newPassword: generatePassword });
  for (const line of lines) {console.log(line);}
}

// The endpoint `aws configure agent-toolkit` writes into each developer's aws-mcp settings; the check starts the
// same proxy the agents start
const AWS_MCP_ENDPOINT = 'https://aws-mcp.us-east-1.api.aws/mcp';
// The proxy's first run downloads it through uvx, which can take tens of seconds (its README)
const AWS_MCP_TIMEOUT_MS = 120_000;

function firstNonEmptyLine(text: string): string {
  return text.split('\n').map((line) => line.trim()).find((line) => line !== '') ?? 'no output';
}

// What a failed command said: execFile's rejection carries the command's stderr
function firstLine(error: unknown): string {
  const stderr = error instanceof Error && 'stderr' in error && typeof error.stderr === 'string' ? error.stderr : '';
  return firstNonEmptyLine(stderr.trim() !== '' ? stderr : error instanceof Error ? error.message : String(error));
}

async function versionOf(command: string): Promise<ProbeOutcome> {
  try {
    const { stdout, stderr } = await run(command, ['--version']);
    return { ok: true, detail: firstNonEmptyLine(stdout.trim() === '' ? stderr : stdout) };
  } catch (error) {
    return { ok: false, detail: firstLine(error) };
  }
}

// The CLI's JSON output has no published types, so its shape is checked here
const callerIdentity = z.object({ Account: z.string(), Arn: z.string() });

async function identityOf(profile: string): Promise<IdentityProbe> {
  try {
    const { stdout } = await run('aws', ['sts', 'get-caller-identity', '--profile', profile, '--output', 'json']);
    const json: unknown = JSON.parse(stdout);
    const parsed = callerIdentity.safeParse(json);
    if (!parsed.success) {return { ok: false, detail: 'aws sts get-caller-identity returned an unexpected shape' };}
    return { ok: true, detail: parsed.data.Arn, account: parsed.data.Account };
  } catch (error) {
    return { ok: false, detail: firstLine(error) };
  }
}

// Starts the aws-mcp proxy as the agents do, but with --profile: StdioClientTransport passes only a few default
// variables, so the developer's AWS_MCP_PROXY_PROFILES does not reach it. --read-only keeps write tools off.
async function mcpOf(profile: string): Promise<McpProbe> {
  const started = Date.now();
  const transport = new StdioClientTransport({
    command: 'uvx',
    args: ['mcp-proxy-for-aws@latest', AWS_MCP_ENDPOINT, '--profile', profile, '--read-only'],
    stderr: 'pipe',
  });
  const said: string[] = [];
  transport.stderr?.on('data', (chunk: Buffer) => said.push(chunk.toString()));
  const client = new Client({ name: 'tools-infra-aws-check', version: '0.0.1' });
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timedOut = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error(`no answer within ${AWS_MCP_TIMEOUT_MS} ms`)), AWS_MCP_TIMEOUT_MS);
  });
  const answered = async (): Promise<{ serverName: string; toolCount: number }> => {
    await client.connect(transport);
    let toolCount = 0;
    let cursor: string | undefined;
    do {
      const page = await client.listTools(cursor === undefined ? undefined : { cursor });
      toolCount += page.tools.length;
      cursor = page.nextCursor;
    } while (cursor !== undefined);
    return { serverName: client.getServerVersion()?.name ?? 'unnamed server', toolCount };
  };
  try {
    const found = await Promise.race([answered(), timedOut]);
    return { ok: true, detail: 'answered', ...found, waitedMs: Date.now() - started };
  } catch (error) {
    const tail = said.join('').trim().split('\n').slice(-3).join(' | ');
    return { ok: false, detail: tail === '' ? firstLine(error) : `${firstLine(error)}; proxy said: ${tail}`, waitedMs: Date.now() - started };
  } finally {
    clearTimeout(timer);
    // Closing stops the proxy; a failure to close changes nothing the check reports
    await client.close().catch(() => undefined);
  }
}

async function runAwsCheck(args: string[]): Promise<void> {
  const { values } = parseArgs({ args, options: { profile: { type: 'string', default: DEFAULT_PROFILE } } });
  const account = readAccountId();
  const probes = { awsVersion: () => versionOf('aws'), uvxVersion: () => versionOf('uvx'), identity: identityOf, mcp: mcpOf };
  const result = await checkAws(probes, values.profile, account);
  for (const line of result.lines) {console.log(line);}
  if (!result.ok) {throw new Error('aws-check: a check failed; the line above says how to fix it');}
}

// deploy-oidc passes this to `aws cloudformation set-stack-policy`, so the policy has one source
function runStackPolicy(): Promise<void> {
  console.log(JSON.stringify(GITHUB_OIDC_STACK_POLICY));
  return Promise.resolve();
}

// deploy.yml runs this before it signs in to AWS. Silent when the three settings are valid: they stay out of the log
function runCheckEnv(): Promise<void> {
  readDemoCoordinates();
  return Promise.resolve();
}

// `cdk` as found on PATH (pnpm puts node_modules/.bin there), on this terminal. Resolves with its exit code, or 1 when
// a signal ended it; rejects when it could not start
function runCdk(args: readonly string[]): Promise<number> {
  return new Promise<number>((resolve, reject) => {
    const child = spawn('cdk', args, { stdio: 'inherit' });
    child.once('error', reject);
    child.once('close', (code) => resolve(code ?? 1));
  });
}

// The account is read first, so cdk never starts without a valid one
async function runBootstrap(): Promise<void> {
  const account = readAccountId();
  process.exitCode = await runCdk(['bootstrap', `aws://${account}/${REGION}`, '--no-version-reporting', '--no-notices']);
}

// The registry of commands: a bin names its entry, and the names are derived from it, never listed again
const COMMANDS = {
  'aws-check': runAwsCheck,
  bootstrap: runBootstrap,
  'check-env': runCheckEnv,
  'ci-base': runCiBase,
  'invoke-migrate': runInvokeMigrate,
  'provision-demo-users': runProvisionDemoUsers,
  'stack-policy': runStackPolicy,
  'verified-pr': runVerifiedPr,
  'verify-guardrails': runVerifyGuardrails,
} satisfies Record<string, (args: string[]) => Promise<void>>;

export type Command = keyof typeof COMMANDS;

export async function main(command: Command): Promise<void> {
  try {
    await COMMANDS[command](process.argv.slice(2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
