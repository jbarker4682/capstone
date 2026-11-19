import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { App } from 'aws-cdk-lib';
import { Annotations, Match, Template } from 'aws-cdk-lib/assertions';
import { BEDROCK_ENABLED_CONTEXT, CapstoneDemoStack, CHAT_API_PATH, LWA_LAYER_ARN } from '../demo-stack.ts';
import {
  ACCOUNT,
  BEDROCK_FOUNDATION_MODEL_ID,
  BEDROCK_MODEL_ID,
  BEDROCK_PROFILE_REGIONS,
  CHAT_FUNCTION_NAME,
  CONTEXT_SECRET_CURRENT,
  CONTEXT_SECRET_PREVIOUS,
  DATA_MCP_FUNCTION_NAME,
  DEMO_TENANT,
  MIGRATE_FUNCTION_NAME,
  REGION,
  SECRETS_PREFIX,
} from '../names.ts';

// The demo stack's security, cost and wiring properties (spec 013 contract AWS 1.1 with Phase 4 plan P4, P5, P9,
// P10; T019; spec 012 Phase 7 plan P5), read from the synthesized template; nothing is deployed and no app build is
// needed. Expected values come from names.ts and the stack's own constants
let codeDir: string;
let stack: CapstoneDemoStack;
let template: Template;
let withBedrock: Template;

function synth(app: App): CapstoneDemoStack {
  return new CapstoneDemoStack(app, 'CapstoneDemoStack', {
    env: { account: ACCOUNT, region: REGION },
    migrateCodeDir: codeDir,
    chatCodeDir: codeDir,
    dataMcpCodeDir: codeDir,
  });
}

beforeAll(() => {
  codeDir = mkdtempSync(join(tmpdir(), 'demo-stack-'));
  writeFileSync(join(codeDir, 'main.js'), '');
  stack = synth(new App());
  template = Template.fromStack(stack);
  withBedrock = Template.fromStack(synth(new App({ context: { [BEDROCK_ENABLED_CONTEXT]: true } })));
});

afterAll(() => {
  rmSync(codeDir, { recursive: true, force: true });
});

const parameterArn = (name: string): string => `arn:aws:ssm:${REGION}:${ACCOUNT}:parameter${name}`;
const loginParameter = (suffix: string): string => `${SECRETS_PREFIX}/${DEMO_TENANT}/${suffix}`;
// Each login's name without its tenant, naming its password's parameter and file (ADR 0070); typed out, since a tool
// project cannot import platform-shared-postgres's loginSuffix
const CHAT_WRITER_LOGIN = 'chat_wrtr_lgn';
const FIN_READER_LOGIN = 'fin_rdr_lgn';
const CHAT_FIN_ORCHESTRATOR_LOGIN = 'chat_fin_orc_lgn';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function functionEntry(name: string, from: Template = template): { id: string; properties: Record<string, unknown> } {
  const found = Object.entries(from.findResources('AWS::Lambda::Function', { Properties: { FunctionName: name } }));
  expect(found).toHaveLength(1);
  const [id, resource] = found[0] ?? [];
  const properties: unknown = resource?.['Properties'];
  if (id === undefined || !isRecord(properties)) throw new Error(`no properties on ${name}`);
  return { id, properties };
}

const functionNamed = (name: string): Record<string, unknown> => functionEntry(name).properties;

function environmentOf(name: string): Record<string, unknown> {
  const environment = functionNamed(name)['Environment'];
  const variables: unknown = isRecord(environment) ? environment['Variables'] : undefined;
  if (!isRecord(variables)) throw new Error(`no environment on ${name}`);
  return variables;
}

// Every string the template holds, at any depth
function strings(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (Array.isArray(value)) return value.flatMap(strings);
  if (isRecord(value)) return Object.values(value).flatMap(strings);
  return [];
}

interface Statement {
  readonly actions: string[];
  readonly resources: unknown[];
}

const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : value === undefined ? [] : [value]);

// The statements of the inline policies on a function's role
function statementsOf(name: string, from: Template = template): Statement[] {
  const role: unknown = functionEntry(name, from).properties['Role'];
  const roleId = isRecord(role) && Array.isArray(role['Fn::GetAtt']) ? role['Fn::GetAtt'][0] : undefined;
  return Object.values(from.findResources('AWS::IAM::Policy'))
    .filter((policy) => list(policy['Properties']?.Roles).some((ref) => isRecord(ref) && ref['Ref'] === roleId))
    .flatMap((policy) => list(policy['Properties']?.PolicyDocument?.Statement))
    .filter(isRecord)
    .map((statement) => ({ actions: list(statement['Action']).map(String), resources: list(statement['Resource']) }));
}

const resourcesFor = (name: string, action: string, from: Template = template): unknown[] =>
  statementsOf(name, from)
    .filter((statement) => statement.actions.includes(action))
    .flatMap((statement) => statement.resources);

const FUNCTIONS = [MIGRATE_FUNCTION_NAME, CHAT_FUNCTION_NAME, DATA_MCP_FUNCTION_NAME];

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

  it.each(['capstone demo migration Lambda', 'capstone demo chat API Lambda', 'capstone demo data MCP Lambda'])(
    'lets the %s out over IPv4 and IPv6',
    (description) => {
      template.hasResourceProperties('AWS::EC2::SecurityGroup', {
        GroupDescription: description,
        SecurityGroupEgress: Match.arrayWith([Match.objectLike({ CidrIp: '0.0.0.0/0' }), Match.objectLike({ CidrIpv6: '::/0' })]),
      });
    },
  );

  it('lets the three Lambdas into PostgreSQL and the two services into the endpoints, and nothing else in', () => {
    const rules = Object.values(template.findResources('AWS::EC2::SecurityGroupIngress')).map((rule) => rule['Properties']);
    expect(rules.filter((rule) => rule?.FromPort === 5432 && rule?.ToPort === 5432 && rule?.IpProtocol === 'tcp')).toHaveLength(3);
    expect(rules.filter((rule) => rule?.FromPort === 443 && rule?.ToPort === 443 && rule?.IpProtocol === 'tcp')).toHaveLength(2);
    expect(rules).toHaveLength(5);
    for (const rule of rules) expect(rule).toHaveProperty('SourceSecurityGroupId');
  });

  it('has interface endpoints for Bedrock runtime and X-Ray, in one zone, with private DNS', () => {
    const endpoints = Object.values(template.findResources('AWS::EC2::VPCEndpoint')).map((endpoint) => endpoint['Properties']);
    expect(endpoints.map((endpoint) => endpoint?.ServiceName).sort()).toEqual([`com.amazonaws.${REGION}.bedrock-runtime`, `com.amazonaws.${REGION}.xray`]);
    for (const endpoint of endpoints) {
      expect(endpoint).toMatchObject({ VpcEndpointType: 'Interface', PrivateDnsEnabled: true });
      expect(endpoint?.SubnetIds).toHaveLength(1);
    }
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
        MasterUserPassword: `{{resolve:ssm-secure:${SECRETS_PREFIX}/admin}}`,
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
    expect(functionNamed(MIGRATE_FUNCTION_NAME)).toMatchObject({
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
    const environment = environmentOf(MIGRATE_FUNCTION_NAME);
    expect(Object.keys(environment).sort()).toEqual(['ADMIN_DATABASE_URL', 'LOG_LEVEL', 'SSM_PARAMETER_PREFIX']);
    expect(environment['SSM_PARAMETER_PREFIX']).toBe(SECRETS_PREFIX);
    expect(environment['LOG_LEVEL']).toBe('info');
    const url = strings(environment['ADMIN_DATABASE_URL']).join('');
    expect(url).toMatch(/^postgres:\/\/postgres@.*:5432\/postgres\?sslmode=verify-full&sslrootcert=\/var\/runtime\/ca-cert\.pem$/);
  });
});

describe('secrets', () => {
  // Each function's SSM grant names exactly what it reads; only the migration job, which writes every login, reads the
  // whole path (critique R2-C31; Phase 7 plan P5 step 2)
  const chatParameters = [
    loginParameter(CHAT_WRITER_LOGIN),
    loginParameter(FIN_READER_LOGIN),
    loginParameter(CHAT_FIN_ORCHESTRATOR_LOGIN),
    CONTEXT_SECRET_CURRENT,
  ];
  const dataMcpParameters = [loginParameter(FIN_READER_LOGIN), CONTEXT_SECRET_CURRENT, CONTEXT_SECRET_PREVIOUS];

  it.each([
    [MIGRATE_FUNCTION_NAME, [SECRETS_PREFIX, `${SECRETS_PREFIX}/*`]],
    [CHAT_FUNCTION_NAME, chatParameters],
    [DATA_MCP_FUNCTION_NAME, dataMcpParameters],
  ])('%s reads exactly its own parameters', (name, parameters) => {
    const resources = statementsOf(name).flatMap((statement) => strings(statement.resources).filter((value) => value.includes(':parameter')));
    expect(resources.sort()).toEqual(parameters.map(parameterArn).sort());
  });

  it.each([
    [CHAT_FUNCTION_NAME, chatParameters],
    [DATA_MCP_FUNCTION_NAME, dataMcpParameters],
  ])('%s writes those parameters to files under /tmp/secrets at cold start, never by path', (name, parameters) => {
    expect(resourcesFor(name, 'ssm:GetParametersByPath')).toEqual([]);
    const files: unknown = JSON.parse(String(environmentOf(name)['SSM_SECRET_FILES']));
    expect(isRecord(files) && Object.keys(files).sort()).toEqual([...parameters].sort());
    for (const file of strings(files)) expect(file.startsWith('/tmp/secrets/')).toBe(true);
  });
});

describe('chat function', () => {
  it('runs run.sh under the web adapter layer, inside the VPC with IPv6, past the turn deadline, with no reserved concurrency', () => {
    const chat = functionNamed(CHAT_FUNCTION_NAME);
    expect(chat).toMatchObject({
      Handler: 'run.sh',
      Runtime: 'nodejs22.x',
      Architectures: ['arm64'],
      Timeout: 150,
      MemorySize: 512,
      Layers: [LWA_LAYER_ARN],
      TracingConfig: { Mode: 'Active' },
      VpcConfig: expect.objectContaining({ Ipv6AllowedForDualStack: true }),
    });
    expect(chat['ReservedConcurrentExecutions']).toBeUndefined();
    // The turn's own deadline, so the service ends a slow turn and records it before Lambda would stop it
    expect(Number(chat['Timeout'])).toBeGreaterThan(Number(environmentOf(CHAT_FUNCTION_NAME)['MODEL_TIMEOUT_MS']) / 1000);
  });

  it("has the adapter's settings and the real ones a turn needs (Phase 7 plan P5 step 2)", () => {
    const environment = environmentOf(CHAT_FUNCTION_NAME);
    expect(environment).toMatchObject({
      AWS_LAMBDA_EXEC_WRAPPER: '/opt/bootstrap',
      PORT: '3000',
      AWS_LWA_PORT: '3000',
      AWS_LWA_INVOKE_MODE: 'response_stream',
      AWS_LWA_READINESS_CHECK_PATH: '/health',
      AWS_LWA_REMOVE_BASE_PATH: CHAT_API_PATH,
      OTEL_EXPORTER_OTLP_TRACES_ENDPOINT: `https://xray.${REGION}.amazonaws.com/v1/traces`,
      CHAT_APP_PASSWORD_FILE: `/tmp/secrets/${DEMO_TENANT}/${CHAT_WRITER_LOGIN}`,
      FIN_READER_PASSWORD_FILE: `/tmp/secrets/${DEMO_TENANT}/${FIN_READER_LOGIN}`,
      CHAT_FIN_ORCHESTRATOR_PASSWORD_FILE: `/tmp/secrets/${DEMO_TENANT}/${CHAT_FIN_ORCHESTRATOR_LOGIN}`,
      INTERNAL_CONTEXT_SECRET_FILE: '/tmp/secrets/context/current',
      DATA_MCP_AUTH: 'aws_iam',
      MODEL_PROVIDER: 'bedrock',
      BEDROCK_MODEL_ID,
      MODEL_TIMEOUT_MS: '120000',
    });
    expect(Object.keys(environment).sort()).toEqual(
      [
        'AWS_LAMBDA_EXEC_WRAPPER',
        'PORT',
        'AWS_LWA_PORT',
        'AWS_LWA_INVOKE_MODE',
        'AWS_LWA_READINESS_CHECK_PATH',
        'AWS_LWA_REMOVE_BASE_PATH',
        'OTEL_EXPORTER_OTLP_TRACES_ENDPOINT',
        'DATABASE_URL',
        'CHAT_APP_PASSWORD_FILE',
        'FIN_READER_PASSWORD_FILE',
        'CHAT_FIN_ORCHESTRATOR_PASSWORD_FILE',
        'INTERNAL_CONTEXT_SECRET_FILE',
        'DATA_MCP_URL',
        'DATA_MCP_AUTH',
        'MODEL_PROVIDER',
        'BEDROCK_MODEL_ID',
        'MODEL_TIMEOUT_MS',
        'SSM_SECRET_FILES',
      ].sort(),
    );
    expect(strings(environment['DATABASE_URL']).join('')).toMatch(
      new RegExp(`^postgres://[^@]*:5432/${DEMO_TENANT}\\?sslmode=verify-full&sslrootcert=/var/runtime/ca-cert\\.pem$`),
    );
    // The data MCP function's own Function URL, plus the service's path
    const dataMcpId = functionEntry(DATA_MCP_FUNCTION_NAME).id;
    const [urlId] = Object.entries(template.findResources('AWS::Lambda::Url', { Properties: { TargetFunctionArn: { 'Fn::GetAtt': [dataMcpId, 'Arn'] } } })).map(
      ([id]) => id,
    );
    expect(environment['DATA_MCP_URL']).toEqual({ 'Fn::Join': ['', [{ 'Fn::GetAtt': [urlId, 'FunctionUrl'] }, 'mcp']] });
  });

  it('is the only caller the data MCP Function URL allows', () => {
    const dataMcpId = functionEntry(DATA_MCP_FUNCTION_NAME).id;
    for (const name of FUNCTIONS) {
      const granted = resourcesFor(name, 'lambda:InvokeFunctionUrl');
      if (name === CHAT_FUNCTION_NAME) expect(JSON.stringify(granted)).toContain(dataMcpId);
      else expect(granted).toEqual([]);
    }
  });

  it('has an IAM-authenticated streaming function URL', () => {
    template.hasResourceProperties('AWS::Lambda::Url', { AuthType: 'AWS_IAM', InvokeMode: 'RESPONSE_STREAM' });
  });
});

describe('Bedrock grant (Phase 7 plan Q12)', () => {
  const modelArns = [
    `arn:aws:bedrock:${REGION}:${ACCOUNT}:inference-profile/${BEDROCK_MODEL_ID}`,
    ...BEDROCK_PROFILE_REGIONS.map((region) => `arn:aws:bedrock:${region}::foundation-model/${BEDROCK_FOUNDATION_MODEL_ID}`),
  ];

  it(`grants nothing on Bedrock unless ${BEDROCK_ENABLED_CONTEXT} is set`, () => {
    for (const name of FUNCTIONS) expect(resourcesFor(name, 'bedrock:InvokeModel')).toEqual([]);
  });

  it(`with ${BEDROCK_ENABLED_CONTEXT}, lets only the chat function invoke the profile and its foundation model`, () => {
    for (const name of FUNCTIONS) {
      const granted = resourcesFor(name, 'bedrock:InvokeModel', withBedrock);
      expect(granted.sort()).toEqual(name === CHAT_FUNCTION_NAME ? [...modelArns].sort() : []);
    }
  });
});

describe('data MCP function', () => {
  it('runs run.sh under the web adapter layer inside the VPC with IPv6, a 30 s timeout and active tracing', () => {
    expect(functionNamed(DATA_MCP_FUNCTION_NAME)).toMatchObject({
      Handler: 'run.sh',
      Runtime: 'nodejs22.x',
      Architectures: ['arm64'],
      Timeout: 30,
      MemorySize: 512,
      Layers: [LWA_LAYER_ARN],
      TracingConfig: { Mode: 'Active' },
      VpcConfig: expect.objectContaining({ Ipv6AllowedForDualStack: true }),
    });
  });

  it('has its settings and keeps its /mcp path (no base path removed)', () => {
    const environment = environmentOf(DATA_MCP_FUNCTION_NAME);
    expect(environment).toMatchObject({
      AWS_LAMBDA_EXEC_WRAPPER: '/opt/bootstrap',
      PORT: '3000',
      AWS_LWA_PORT: '3000',
      AWS_LWA_READINESS_CHECK_PATH: '/health',
      OTEL_EXPORTER_OTLP_TRACES_ENDPOINT: `https://xray.${REGION}.amazonaws.com/v1/traces`,
      FIN_READER_PASSWORD_FILE: `/tmp/secrets/${DEMO_TENANT}/${FIN_READER_LOGIN}`,
      INTERNAL_CONTEXT_SECRET_FILE: '/tmp/secrets/context/current',
      INTERNAL_CONTEXT_PREVIOUS_SECRET_FILE: '/tmp/secrets/context/previous',
    });
    expect(environment).not.toHaveProperty('AWS_LWA_REMOVE_BASE_PATH');
    // The same tenant URL as the chat service: each names its own login
    expect(environment['DATABASE_URL']).toEqual(environmentOf(CHAT_FUNCTION_NAME)['DATABASE_URL']);
  });

  it('has an IAM-authenticated buffered function URL', () => {
    template.resourceCountIs('AWS::Lambda::Url', 2);
    template.hasResourceProperties('AWS::Lambda::Url', { AuthType: 'AWS_IAM', InvokeMode: 'BUFFERED' });
  });
});

describe('placeholders', () => {
  it('keeps none of the spec 013 placeholder settings', () => {
    const all = strings(template.toJSON());
    expect(all.filter((value) => value.includes('/nonexistent') || value.includes('127.0.0.1'))).toEqual([]);
  });
});

describe('logs and alarms', () => {
  it('keeps every function’s logs for two years in their own retained groups (critique R3-C17)', () => {
    const groups = template.findResources('AWS::Logs::LogGroup');
    const named = Object.entries(groups).map(([id, group]) => ({ id, group }));
    expect(named.map(({ group }) => group['Properties']?.LogGroupName).sort()).toEqual(FUNCTIONS.map((name) => `/aws/lambda/${name}`).sort());
    for (const { id, group } of named) {
      expect(group).toMatchObject({ DeletionPolicy: 'Retain', Properties: { RetentionInDays: 731 } });
      const users = Object.values(template.findResources('AWS::Lambda::Function', { Properties: { LoggingConfig: { LogGroup: { Ref: id } } } }));
      expect(users).toHaveLength(1);
    }
  });

  it('alarms on any error of each function', () => {
    template.resourceCountIs('AWS::CloudWatch::Alarm', FUNCTIONS.length);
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

  it('reaches S3 and the chat function URL only through origin access control', () => {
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
          PathPattern: `${CHAT_API_PATH}/*`,
          CachePolicyId: '4135ea2d-6df8-44a3-9df3-4b5a84be39ad',
          OriginRequestPolicyId: 'b689b0a8-53d0-40ab-baf2-68738e2966ac',
          AllowedMethods: ['GET', 'HEAD', 'OPTIONS', 'PUT', 'PATCH', 'POST', 'DELETE'],
        },
      ],
    });
    // LWA strips /api/chat, so that behavior has no CloudFront Function (Phase 4 plan P9)
    const behaviors: unknown = isRecord(config) ? config['CacheBehaviors'] : [];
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
      [
        'CdnBucketName',
        'ChatFunctionName',
        'CloudFrontUrl',
        'CognitoUserPoolClientId',
        'CognitoUserPoolId',
        'DataMcpFunctionName',
        'DistributionId',
        'MigrateFunctionName',
      ].sort(),
    );
  });

  it('has no em dash in any string', () => {
    expect(strings(template.toJSON()).filter((value) => value.includes('—'))).toEqual([]);
  });
});
