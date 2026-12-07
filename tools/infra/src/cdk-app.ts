import { join } from 'node:path';
import { App } from 'aws-cdk-lib';
import { CapstoneDemoStack } from './demo-stack.ts';
import { CapstoneGithubOidcStack } from './github-oidc-stack.ts';
import { DEMO_STACK_NAME, DEPLOY_SUBJECT, OIDC_STACK_NAME, readDemoCoordinates, REGION } from './names.ts';
import { WORKSPACE_ROOT } from './workflow.ts';

// The CDK app `cdk` runs (cdk.json "app"): both stacks, with the Lambda code from the three apps' build output, which
// the synth and deploy targets build first (contract AWS 1.1, critique R4-C17). The account, zone and domain come from
// the environment here, the one place the app reads it, and reach the stacks as props
const { account, zoneId, zoneName } = readDemoCoordinates();
const env = { account, region: REGION };
const app = new App();
new CapstoneGithubOidcStack(app, OIDC_STACK_NAME, { env, account, deploySubject: DEPLOY_SUBJECT });
new CapstoneDemoStack(app, DEMO_STACK_NAME, {
  env,
  account,
  zoneId,
  zoneName,
  migrateCodeDir: join(WORKSPACE_ROOT, 'dist/apps/platform/db-migrate/app'),
  chatCodeDir: join(WORKSPACE_ROOT, 'dist/apps/platform/chat/app'),
  dataMcpCodeDir: join(WORKSPACE_ROOT, 'dist/apps/platform/data-mcp/app'),
});
app.synth();
