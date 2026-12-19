import { App } from 'aws-cdk-lib';
import { Match, Template } from 'aws-cdk-lib/assertions';
import { CapstoneGithubOidcStack, DEPLOY_ROLE_NAME, GITHUB_OIDC_STACK_POLICY } from '../github-oidc-stack.ts';
import { cdnBucketName, DEPLOY_SUBJECT, MIGRATE_FUNCTION_NAME, REGION } from '../names.ts';

// The deploy role's trust and permissions (spec 013 contract AWS 1.1, T019), read from the synthesized template. The
// account is a placeholder, given to the stack as the app gives it the real one
const ACCOUNT = '123456789012';
const app = new App();
const stack = new CapstoneGithubOidcStack(app, 'CapstoneGithubOidcStack', {
  env: { account: ACCOUNT, region: REGION },
  account: ACCOUNT,
  deploySubject: DEPLOY_SUBJECT,
});
const template = Template.fromStack(stack);

interface Statement {
  readonly Effect: string;
  readonly Action: string | string[];
  readonly Resource: unknown;
}

function isStatement(value: unknown): value is Statement {
  if (typeof value !== 'object' || value === null || !('Effect' in value) || !('Action' in value)) {return false;}
  const action: unknown = value.Action;
  return typeof value.Effect === 'string' && (typeof action === 'string' || (Array.isArray(action) && action.every((a) => typeof a === 'string')));
}

function deployStatements(): Statement[] {
  const policies = Object.values(template.findResources('AWS::IAM::Policy'));
  expect(policies).toHaveLength(1);
  const document: unknown = policies[0]?.['Properties']?.PolicyDocument;
  const statements: unknown = typeof document === 'object' && document !== null && 'Statement' in document ? document.Statement : undefined;
  if (!Array.isArray(statements) || !statements.every(isStatement)) {throw new Error('the deploy role has no policy document');}
  return statements;
}

function actionsOf(statement: Statement): string[] {
  return typeof statement.Action === 'string' ? [statement.Action] : statement.Action;
}

describe('CapstoneGithubOidcStack', () => {
  it('is protected from deletion', () => {
    expect(stack.terminationProtection).toBe(true);
  });

  it('trusts GitHub OIDC tokens for sts.amazonaws.com', () => {
    template.hasResourceProperties('Custom::AWSCDKOpenIdConnectProvider', {
      Url: 'https://token.actions.githubusercontent.com',
      ClientIDList: ['sts.amazonaws.com'],
    });
  });

  it('lets only the demo environment of this repository assume the deploy role', () => {
    template.hasResourceProperties('AWS::IAM::Role', {
      RoleName: DEPLOY_ROLE_NAME,
      AssumeRolePolicyDocument: {
        Statement: [
          Match.objectLike({
            Action: 'sts:AssumeRoleWithWebIdentity',
            Condition: {
              StringEquals: {
                'token.actions.githubusercontent.com:aud': 'sts.amazonaws.com',
                'token.actions.githubusercontent.com:sub': 'repo:jbarker4682@187717606/capstone@1487368614:environment:demo',
              },
            },
          }),
        ],
      },
    });
  });

  it('grants exactly the deploy actions of contract AWS 1.1', () => {
    const actions = deployStatements().flatMap(actionsOf).sort();
    expect(actions).toEqual(
      [
        'budgets:ViewBudget',
        'ce:GetAnomalyMonitors',
        'ce:GetAnomalySubscriptions',
        'cloudformation:DescribeStacks',
        'cloudfront:CreateInvalidation',
        'cloudfront:GetInvalidation',
        'lambda:InvokeFunction',
        's3:DeleteObject',
        's3:GetObject',
        's3:ListBucket',
        's3:PutObject',
        'sts:AssumeRole',
      ].sort(),
    );
    expect(deployStatements().every((statement) => statement.Effect === 'Allow')).toBe(true);
  });

  it('has no SSM permission (C7)', () => {
    expect(deployStatements().flatMap(actionsOf).filter((action) => action.startsWith('ssm:'))).toEqual([]);
  });

  it('assumes only the four CDK bootstrap roles and invokes only the migration function', () => {
    const resourcesOf = (action: string) => deployStatements().find((statement) => actionsOf(statement).includes(action))?.Resource;
    expect(resourcesOf('sts:AssumeRole')).toEqual(
      ['deploy', 'file-publishing', 'image-publishing', 'lookup'].map(
        (role) => `arn:aws:iam::${ACCOUNT}:role/cdk-hnb659fds-${role}-role-${ACCOUNT}-${REGION}`,
      ),
    );
    expect(resourcesOf('lambda:InvokeFunction')).toBe(`arn:aws:lambda:${REGION}:${ACCOUNT}:function:${MIGRATE_FUNCTION_NAME}`);
    const bucket = `arn:aws:s3:::${cdnBucketName(ACCOUNT)}`;
    expect(resourcesOf('s3:PutObject')).toEqual([bucket, `${bucket}/*`]);
  });

  it('exports the stack policy that denies every update', () => {
    expect(GITHUB_OIDC_STACK_POLICY).toEqual({ Statement: [{ Effect: 'Deny', Principal: '*', Action: 'Update:*', Resource: '*' }] });
  });
});
