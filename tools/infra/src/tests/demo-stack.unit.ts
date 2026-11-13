import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { App } from 'aws-cdk-lib';
import { Annotations, Match, Template } from 'aws-cdk-lib/assertions';
import { CapstoneDemoStack, LWA_LAYER_ARN } from '../demo-stack.ts';
import { ACCOUNT, REGION } from '../names.ts';

// The demo stack's security, cost and wiring properties (spec 013 contract AWS 1.1 with Phase 4 plan P4, P5, P9,
// P10; T019), read from the synthesized template; nothing is deployed and no app build is needed
let codeDir: string;
let stack: CapstoneDemoStack;
let template: Template;

beforeAll(() => {
  codeDir = mkdtempSync(join(tmpdir(), 'demo-stack-'));
  writeFileSync(join(codeDir, 'main.js'), '');
  stack = new CapstoneDemoStack(new App(), 'CapstoneDemoStack', {
    env: { account: ACCOUNT, region: REGION },
    migrateCodeDir: codeDir,
    chatCodeDir: codeDir,
  });
  template = Template.fromStack(stack);
});

afterAll(() => {
  rmSync(codeDir, { recursive: true, force: true });
});

function functionNamed(name: string): Record<string, unknown> {
  const found = Object.values(template.findResources('AWS::Lambda::Function', { Properties: { FunctionName: name } }));
  expect(found).toHaveLength(1);
  const properties: unknown = found[0]?.['Properties'];
  if (typeof properties !== 'object' || properties === null) throw new Error(`no properties on ${name}`);
  return Object.fromEntries(Object.entries(properties));
}

function environmentOf(name: string): Record<string, unknown> {
  const environment: unknown = functionNamed(name)['Environment'];
  const variables: unknown = typeof environment === 'object' && environment !== null && 'Variables' in environment ? environment.Variables : undefined;
  if (typeof variables !== 'object' || variables === null) throw new Error(`no environment on ${name}`);
  return Object.fromEntries(Object.entries(variables));
}

// Every string the template holds, at any depth
function strings(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (Array.isArray(value)) return value.flatMap(strings);
  if (typeof value === 'object' && value !== null) return Object.values(value).flatMap(strings);
  return [];
}

describe('synthesis', () => {
  // A lookup CDK cannot answer without credentials is an error annotation; `cdk synth` then fails (Phase 4 plan P10)
  it('needs no AWS lookup', () => {
    Annotations.fromStack(stack).hasNoError('*', Match.anyValue());
  });
});

describe('network', () => {
  it('puts its subnets in the two named zones', () => {
    const zones = Object.values(template.findResources('AWS::EC2::Subnet')).map((subnet) => subnet['Properties']?.AvailabilityZone);
    expect([...new Set(zones)].sort()).toEqual(['us-east-1a', 'us-east-1b']);
  });

  it('has two zones, no NAT gateway and one egress-only internet gateway', () => {
    template.resourceCountIs('AWS::EC2::NatGateway', 0);
    template.resourceCountIs('AWS::EC2::EgressOnlyInternetGateway', 1);
    template.resourceCountIs('AWS::EC2::InternetGateway', 0);
    template.resourceCountIs('AWS::EC2::Subnet', 4);
    template.resourceCountIs('AWS::EC2::VPCCidrBlock', 1);
  });

  it('routes IPv6 out of each egress subnet through the egress-only gateway, and nothing out of the database subnets', () => {
    const routes = Object.values(template.findResources('AWS::EC2::Route'));
    expect(routes).toHaveLength(2);
    for (const route of routes) {
      expect(route['Properties']).toMatchObject({ DestinationIpv6CidrBlock: '::/0', EgressOnlyInternetGatewayId: expect.anything() });
    }
  });

  it('lets the migration function out over IPv6 and into PostgreSQL, and nothing else into the database', () => {
    template.hasResourceProperties('AWS::EC2::SecurityGroup', {
      GroupDescription: 'capstone demo migration Lambda',
      SecurityGroupEgress: Match.arrayWith([Match.objectLike({ CidrIp: '0.0.0.0/0' }), Match.objectLike({ CidrIpv6: '::/0' })]),
    });
    template.resourceCountIs('AWS::EC2::SecurityGroupIngress', 1);
    template.hasResourceProperties('AWS::EC2::SecurityGroupIngress', { IpProtocol: 'tcp', FromPort: 5432, ToPort: 5432 });
  });
});

describe('database', () => {
  it('is PostgreSQL 17 on one private db.t4g.micro, encrypted, retained and protected', () => {
    template.hasResource('AWS::RDS::DBInstance', {
      DeletionPolicy: 'Retain',
      Properties: Match.objectLike({
        Engine: 'postgres',
        EngineVersion: Match.stringLikeRegexp('^17'),
        DBInstanceClass: 'db.t4g.micro',
        MultiAZ: false,
        AllocatedStorage: '20',
        StorageType: 'gp3',
        StorageEncrypted: true,
        PubliclyAccessible: false,
        DeletionProtection: true,
        BackupRetentionPeriod: 7,
        MasterUsername: 'postgres',
        MasterUserPassword: '{{resolve:ssm-secure:/capstone/demo/secrets/admin}}',
      }),
    });
  });

  it('requires TLS and keeps password statements out of logs and statistics (critique R2-C27)', () => {
    template.hasResourceProperties('AWS::RDS::DBParameterGroup', {
      Parameters: {
        'rds.force_ssl': '1',
        log_statement: 'none',
        'pg_stat_statements.track_utility': '0',
        log_min_error_statement: 'panic',
      },
    });
  });
});

describe('migration function', () => {
  it('runs the Lambda entry on Node.js 22 arm64 inside the VPC with IPv6 and active tracing', () => {
    expect(functionNamed('capstone-demo-db-migrate')).toMatchObject({
      Handler: 'lambda-handler.handler',
      Runtime: 'nodejs22.x',
      Architectures: ['arm64'],
      Timeout: 120,
      MemorySize: 512,
      TracingConfig: { Mode: 'Active' },
      VpcConfig: expect.objectContaining({ Ipv6AllowedForDualStack: true }),
    });
  });

  it("has the job's settings and no traces endpoint (Phase 4 plan P4, P5)", () => {
    const environment = environmentOf('capstone-demo-db-migrate');
    expect(Object.keys(environment).sort()).toEqual(['ADMIN_DATABASE_URL', 'LOG_LEVEL', 'SSM_PARAMETER_PREFIX']);
    expect(environment['SSM_PARAMETER_PREFIX']).toBe('/capstone/demo/secrets');
    expect(environment['LOG_LEVEL']).toBe('info');
    const url = strings(environment['ADMIN_DATABASE_URL']).join('');
    expect(url).toMatch(/^postgres:\/\/postgres@.*:5432\/postgres\?sslmode=verify-full&sslrootcert=\/var\/runtime\/ca-cert\.pem$/);
  });

  it('reads SSM only on the secrets path and below it (critique R2-C31)', () => {
    const ssmResources = Object.values(template.findResources('AWS::IAM::Policy')).flatMap((policy) =>
      strings(policy['Properties']?.PolicyDocument).filter((value) => value.includes(':parameter')),
    );
    expect(ssmResources.sort()).toEqual([
      'arn:aws:ssm:us-east-1:<aws-account-id>:parameter/capstone/demo/secrets',
      'arn:aws:ssm:us-east-1:<aws-account-id>:parameter/capstone/demo/secrets/*',
    ]);
  });
});

describe('chat function', () => {
  it('runs run.sh under the web adapter layer, outside the VPC, with active tracing and no reserved concurrency', () => {
    const chat = functionNamed('capstone-demo-chat-api');
    expect(chat).toMatchObject({
      Handler: 'run.sh',
      Runtime: 'nodejs22.x',
      Architectures: ['arm64'],
      Timeout: 60,
      MemorySize: 512,
      Layers: [LWA_LAYER_ARN],
      TracingConfig: { Mode: 'Active' },
    });
    expect(chat['VpcConfig']).toBeUndefined();
    expect(chat['ReservedConcurrentExecutions']).toBeUndefined();
  });

  it("has the adapter's settings and the placeholders spec 012 replaces (Phase 4 plan P9)", () => {
    expect(environmentOf('capstone-demo-chat-api')).toEqual({
      AWS_LAMBDA_EXEC_WRAPPER: '/opt/bootstrap',
      PORT: '3000',
      AWS_LWA_PORT: '3000',
      AWS_LWA_INVOKE_MODE: 'response_stream',
      AWS_LWA_READINESS_CHECK_PATH: '/health',
      AWS_LWA_REMOVE_BASE_PATH: '/api/chat',
      OTEL_EXPORTER_OTLP_TRACES_ENDPOINT: 'https://xray.us-east-1.amazonaws.com/v1/traces',
      DATABASE_URL: 'postgres://unused@127.0.0.1:1/unused',
      OLLAMA_HOST: 'http://127.0.0.1:1',
    });
  });

  it('has an IAM-authenticated streaming function URL', () => {
    template.hasResourceProperties('AWS::Lambda::Url', { AuthType: 'AWS_IAM', InvokeMode: 'RESPONSE_STREAM' });
  });
});

describe('logs and alarms', () => {
  it('keeps both functions’ logs for two years in their own retained groups (critique R3-C17)', () => {
    const groups = template.findResources('AWS::Logs::LogGroup');
    const named = Object.entries(groups).map(([id, group]) => ({ id, group }));
    expect(named.map(({ group }) => group['Properties']?.LogGroupName).sort()).toEqual([
      '/aws/lambda/capstone-demo-chat-api',
      '/aws/lambda/capstone-demo-db-migrate',
    ]);
    for (const { id, group } of named) {
      expect(group).toMatchObject({ DeletionPolicy: 'Retain', Properties: { RetentionInDays: 731 } });
      const users = Object.values(template.findResources('AWS::Lambda::Function', { Properties: { LoggingConfig: { LogGroup: { Ref: id } } } }));
      expect(users).toHaveLength(1);
    }
  });

  it('alarms on any error of either function', () => {
    template.resourceCountIs('AWS::CloudWatch::Alarm', 2);
    template.allResourcesProperties('AWS::CloudWatch::Alarm', {
      MetricName: 'Errors',
      Threshold: 1,
      EvaluationPeriods: 1,
      TreatMissingData: 'notBreaching',
    });
  });
});

describe('web delivery', () => {
  it('keeps the bucket private and encrypted', () => {
    template.hasResourceProperties('AWS::S3::Bucket', {
      BucketName: 'capstone-demo-cdn-<aws-account-id>-us-east-1',
      PublicAccessBlockConfiguration: {
        BlockPublicAcls: true,
        BlockPublicPolicy: true,
        IgnorePublicAcls: true,
        RestrictPublicBuckets: true,
      },
      BucketEncryption: { ServerSideEncryptionConfiguration: [{ ServerSideEncryptionByDefault: { SSEAlgorithm: 'AES256' } }] },
    });
  });

  it('reaches S3 and the function URL only through origin access control', () => {
    template.resourceCountIs('AWS::CloudFront::OriginAccessControl', 2);
    const controls = Object.values(template.findResources('AWS::CloudFront::OriginAccessControl')).map(
      (control) => control['Properties']?.OriginAccessControlConfig?.OriginAccessControlOriginType,
    );
    expect(controls.sort()).toEqual(['lambda', 's3']);
  });

  it('caches the web paths, rewrites /capstone routes only, and never caches the chat API', () => {
    const config: unknown = Object.values(template.findResources('AWS::CloudFront::Distribution'))[0]?.['Properties']?.DistributionConfig;
    expect(config).toMatchObject({
      DefaultCacheBehavior: { CachePolicyId: '658327ea-f89d-4fab-a63d-7e88639e58f6' },
      CacheBehaviors: [
        {
          PathPattern: '/capstone*',
          CachePolicyId: '658327ea-f89d-4fab-a63d-7e88639e58f6',
          FunctionAssociations: [expect.objectContaining({ EventType: 'viewer-request' })],
        },
        {
          PathPattern: '/api/chat/*',
          CachePolicyId: '4135ea2d-6df8-44a3-9df3-4b5a84be39ad',
          OriginRequestPolicyId: 'b689b0a8-53d0-40ab-baf2-68738e2966ac',
          AllowedMethods: ['GET', 'HEAD', 'OPTIONS', 'PUT', 'PATCH', 'POST', 'DELETE'],
        },
      ],
    });
    // LWA strips /api/chat, so that behavior has no CloudFront Function (Phase 4 plan P9)
    const behaviors: unknown = typeof config === 'object' && config !== null && 'CacheBehaviors' in config ? config.CacheBehaviors : [];
    const chatBehavior: unknown = Array.isArray(behaviors) ? behaviors[1] : undefined;
    expect(chatBehavior).not.toHaveProperty('FunctionAssociations');
    template.resourceCountIs('AWS::CloudFront::Function', 1);
  });
});

describe('identity and outputs', () => {
  it('has a user pool without self sign-up and a code-flow client', () => {
    template.hasResourceProperties('AWS::Cognito::UserPool', {
      UserPoolName: 'capstone-demo-users',
      AdminCreateUserConfig: { AllowAdminCreateUserOnly: true },
    });
    template.hasResourceProperties('AWS::Cognito::UserPoolClient', {
      ClientName: 'capstone-demo-web-client',
      AllowedOAuthFlows: ['code'],
      GenerateSecret: false,
    });
  });

  it('outputs what the deploy and smoke steps read', () => {
    expect(Object.keys(template.findOutputs('*')).sort()).toEqual(
      ['CdnBucketName', 'ChatFunctionName', 'CloudFrontUrl', 'CognitoUserPoolClientId', 'CognitoUserPoolId', 'DistributionId', 'MigrateFunctionName'].sort(),
    );
  });

  it('has no em dash in any string', () => {
    expect(strings(template.toJSON()).filter((value) => value.includes('—'))).toEqual([]);
  });
});
