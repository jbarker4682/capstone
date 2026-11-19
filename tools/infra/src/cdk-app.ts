import { join } from 'node:path';
import { App } from 'aws-cdk-lib';
import { CapstoneDemoStack } from './demo-stack.ts';
import { CapstoneGithubOidcStack } from './github-oidc-stack.ts';
import { ACCOUNT, DEMO_STACK_NAME, DEPLOY_SUBJECT, OIDC_STACK_NAME, REGION } from './names.ts';
import { WORKSPACE_ROOT } from './workflow.ts';

// The CDK app `cdk` runs (cdk.json "app"): both stacks, with the Lambda code from the three apps' build output, which
// the synth and deploy targets build first (contract AWS 1.1, critique R4-C17)
const env = { account: ACCOUNT, region: REGION };
const app = new App();
new CapstoneGithubOidcStack(app, OIDC_STACK_NAME, { env, deploySubject: DEPLOY_SUBJECT });
new CapstoneDemoStack(app, DEMO_STACK_NAME, {
  env,
  migrateCodeDir: join(WORKSPACE_ROOT, 'dist/apps/platform/db-migrate/app'),
  chatCodeDir: join(WORKSPACE_ROOT, 'dist/apps/platform/chat/app'),
  dataMcpCodeDir: join(WORKSPACE_ROOT, 'dist/apps/platform/data-mcp/app'),
});
app.synth();
