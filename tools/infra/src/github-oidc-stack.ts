import { Stack, type StackProps } from 'aws-cdk-lib';
import { OpenIdConnectProvider, OpenIdConnectPrincipal, PolicyStatement, Role } from 'aws-cdk-lib/aws-iam';
import type { Construct } from 'constructs';
import { cdnBucketName, DEMO_STACK_NAME, type DemoCoordinates, MIGRATE_FUNCTION_NAME, REGION } from './names.ts';

/** The role GitHub Actions assumes in the `demo` environment (spec 013 contract AWS 1.1). */
export const DEPLOY_ROLE_NAME = 'capstone-demo-github-deploy';

const GITHUB_ISSUER = 'token.actions.githubusercontent.com';

/**
 * The stack policy `tools-infra:deploy-oidc` applies after the first deploy: no CloudFormation update may touch the
 * provider or the role. The CDK deploy role cannot lift it (it has no `cloudformation:SetStackPolicy`); lifting it
 * for a planned change is an owner step with `set-stack-policy` (contract AWS 1.1, critique R3-C39).
 */
export const GITHUB_OIDC_STACK_POLICY: StackPolicy = {
  Statement: [{ Effect: 'Deny', Principal: '*', Action: 'Update:*', Resource: '*' }],
};

/** A CloudFormation stack policy document (CloudFormation user guide, "Prevent updates to stack resources"). */
export interface StackPolicy {
  readonly Statement: readonly {
    readonly Effect: 'Allow' | 'Deny';
    readonly Principal: '*';
    readonly Action: string;
    readonly Resource: string;
  }[];
}

/**
 * The OIDC stack's settings: the subject and the account come from the app, not from inside the stack (CDK guide,
 * "Configure with properties and methods, not environment variables").
 */
export interface CapstoneGithubOidcStackProps extends StackProps, Pick<DemoCoordinates, 'account'> {
  /** The only OIDC subject (`sub`) the deploy role trusts. */
  readonly deploySubject: string;
}

// The bootstrap roles `cdk deploy` assumes (default qualifier hnb659fds)
function cdkRoles(account: string): string[] {
  return ['deploy', 'file-publishing', 'image-publishing', 'lookup'].map(
    (role) => `arn:aws:iam::${account}:role/cdk-hnb659fds-${role}-role-${account}-${REGION}`,
  );
}

function deployPermissions(account: string): PolicyStatement[] {
  const bucket = `arn:aws:s3:::${cdnBucketName(account)}`;
  return [
    new PolicyStatement({ actions: ['sts:AssumeRole'], resources: cdkRoles(account) }),
    new PolicyStatement({
      actions: ['cloudformation:DescribeStacks'],
      resources: [DEMO_STACK_NAME, 'CDKToolkit'].map((stack) => `arn:aws:cloudformation:${REGION}:${account}:stack/${stack}/*`),
    }),
    // verify-guardrails reads the budget, the anomaly monitor and its alert subscription (critique R3-C12, R4-C8)
    new PolicyStatement({ actions: ['budgets:ViewBudget', 'ce:GetAnomalyMonitors', 'ce:GetAnomalySubscriptions'], resources: ['*'] }),
    new PolicyStatement({
      actions: ['lambda:InvokeFunction'],
      resources: [`arn:aws:lambda:${REGION}:${account}:function:${MIGRATE_FUNCTION_NAME}`],
    }),
    // DeleteObject: release-s3 --restore removes a file the pre-release snapshot recorded as absent (critique R3-C22)
    new PolicyStatement({
      actions: ['s3:GetObject', 's3:PutObject', 's3:DeleteObject', 's3:ListBucket'],
      resources: [bucket, `${bucket}/*`],
    }),
    new PolicyStatement({
      actions: ['cloudfront:CreateInvalidation', 'cloudfront:GetInvalidation'],
      resources: [`arn:aws:cloudfront::${account}:distribution/*`],
    }),
  ];
}

/**
 * The GitHub OIDC provider and the deploy role. Deployed once by the owner (`tools-infra:deploy-oidc`), never by CI:
 * `tools-infra:deploy` deploys only the demo stack. The role has no SSM permission (contract AWS 1.1, C7).
 */
export class CapstoneGithubOidcStack extends Stack {
  constructor(scope: Construct, id: string, props: CapstoneGithubOidcStackProps) {
    super(scope, id, { ...props, terminationProtection: true });
    const provider = new OpenIdConnectProvider(this, 'GithubOidcProvider', {
      url: `https://${GITHUB_ISSUER}`,
      clientIds: ['sts.amazonaws.com'],
    });
    const role = new Role(this, 'GithubDeployRole', {
      roleName: DEPLOY_ROLE_NAME,
      description: 'GitHub Actions OIDC deploy role for capstone demo environment',
      assumedBy: new OpenIdConnectPrincipal(provider, {
        StringEquals: { [`${GITHUB_ISSUER}:aud`]: 'sts.amazonaws.com', [`${GITHUB_ISSUER}:sub`]: props.deploySubject },
      }),
    });
    for (const statement of deployPermissions(props.account)) {role.addToPolicy(statement);}
  }
}
