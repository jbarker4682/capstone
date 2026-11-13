import { execFile } from 'node:child_process';
import { join } from 'node:path';
import { parseArgs, promisify } from 'node:util';
import { BudgetsClient, paginateDescribeBudgets, type Budget } from '@aws-sdk/client-budgets';
import {
  CostExplorerClient,
  GetAnomalyMonitorsCommand,
  GetAnomalySubscriptionsCommand,
  type AnomalyMonitor,
  type AnomalySubscription,
} from '@aws-sdk/client-cost-explorer';
import { InvokeCommand, LambdaClient } from '@aws-sdk/client-lambda';
import { ParameterAlreadyExists, PutParameterCommand, SSMClient } from '@aws-sdk/client-ssm';
import { ciBase } from './ci-base.ts';
import { GITHUB_OIDC_STACK_POLICY } from './github-oidc-stack.ts';
import { initSecrets } from './init-secrets.ts';
import { invokeMigrate, parseMigrateEvent } from './invoke-migrate.ts';
import { ACCOUNT, MIGRATE_FUNCTION_NAME, REGION, SECRETS_PREFIX } from './names.ts';
import { verifyGuardrails } from './verify-guardrails.ts';
import { WORKSPACE_ROOT } from './workflow.ts';

export type Command = 'ci-base' | 'init-secrets' | 'invoke-migrate' | 'stack-policy' | 'verify-guardrails';

const run = promisify(execFile);

// The built job tools-infra:init-secrets depends on (platform-db-migrate-app:build)
const MIGRATE_JOB = join(WORKSPACE_ROOT, 'dist/apps/platform/db-migrate/app/main.js');

async function runCiBase(args: string[]): Promise<void> {
  const { values } = parseArgs({ args, options: { branch: { type: 'string' } } });
  const branch = values.branch;
  if (branch === undefined || branch === '') throw new Error('ci-base: --branch <name> is required');
  const base = await ciBase(
    {
      listPassingHeads: async (name) => {
        const { stdout } = await run('gh', ['run', 'list', '--workflow', 'ci.yml', '--branch', name, '--status', 'success', '--limit', '100', '--json', 'headSha']);
        const runs: unknown = JSON.parse(stdout);
        if (!Array.isArray(runs)) throw new Error('ci-base: gh run list did not return a list');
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

async function runInitSecrets(args: string[]): Promise<void> {
  const { values } = parseArgs({ args, options: { tenant: { type: 'string', default: 'demo' } } });
  const ssm = new SSMClient({ region: REGION });
  const result = await initSecrets(
    {
      runSecretsInit: async (secretsDir, tenant) => {
        await run(process.execPath, [MIGRATE_JOB, 'secrets-init', '--tenant', tenant], { env: { ...process.env, SECRETS_DIR: secretsDir } });
      },
      putParameter: async (name, value) => {
        try {
          await ssm.send(new PutParameterCommand({ Name: name, Value: value, Type: 'SecureString', KeyId: 'alias/aws/ssm', Overwrite: false }));
          return 'created';
        } catch (error) {
          if (error instanceof ParameterAlreadyExists) return 'kept';
          throw error;
        }
      },
    },
    { tenant: values.tenant, prefix: SECRETS_PREFIX },
  );
  for (const line of result.lines) console.log(line);
  if (!result.ok) throw new Error('init-secrets: stopped at the failed parameter; the ones above it are in SSM');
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
  const budgets = new BudgetsClient({ region: REGION });
  const costExplorer = new CostExplorerClient({ region: REGION });
  const result = await verifyGuardrails({
    budgets: async () => {
      const found: Budget[] = [];
      for await (const page of paginateDescribeBudgets({ client: budgets }, { AccountId: ACCOUNT })) found.push(...(page.Budgets ?? []));
      return found;
    },
    monitors: () => listMonitors(costExplorer),
    subscriptions: () => listSubscriptions(costExplorer),
  });
  for (const line of result.lines) console.log(line);
  if (!result.ok) throw new Error('verify-guardrails: a guardrail is missing');
}

async function runInvokeMigrate(args: string[]): Promise<void> {
  const { values } = parseArgs({ args, options: { command: { type: 'string' }, tenant: { type: 'string' } } });
  const event = parseMigrateEvent({ command: values.command, tenant: values.tenant });
  const lambda = new LambdaClient({ region: REGION });
  const result = await invokeMigrate(async (payload) => {
    const reply = await lambda.send(
      new InvokeCommand({ FunctionName: MIGRATE_FUNCTION_NAME, InvocationType: 'RequestResponse', Payload: new TextEncoder().encode(JSON.stringify(payload)) }),
    );
    return { statusCode: reply.StatusCode, functionError: reply.FunctionError, payload: new TextDecoder().decode(reply.Payload) };
  }, event);
  for (const line of result.lines) console.log(line);
  if (!result.ok) throw new Error(`invoke-migrate: ${event.command} failed`);
}

// deploy-oidc passes this to `aws cloudformation set-stack-policy`, so the policy has one source
function runStackPolicy(): Promise<void> {
  console.log(JSON.stringify(GITHUB_OIDC_STACK_POLICY));
  return Promise.resolve();
}

const COMMANDS: Record<Command, (args: string[]) => Promise<void>> = {
  'ci-base': runCiBase,
  'init-secrets': runInitSecrets,
  'invoke-migrate': runInvokeMigrate,
  'stack-policy': runStackPolicy,
  'verify-guardrails': runVerifyGuardrails,
};

export async function main(command: Command): Promise<void> {
  try {
    await COMMANDS[command](process.argv.slice(2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
