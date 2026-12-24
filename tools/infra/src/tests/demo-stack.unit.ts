import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { App } from 'aws-cdk-lib';
import { Annotations, Match, Template } from 'aws-cdk-lib/assertions';
import { OAuthScope } from 'aws-cdk-lib/aws-cognito';
import { COGNITO_PROBE_HANDLER } from '../cognito-probe-handler.ts';
import {
  ACCESS_TOKEN_MINUTES,
  BEDROCK_ENABLED_CONTEXT,
  CapstoneDemoStack,
  CHAT_API_PATH,
  CHAT_PARAMETER_PREFIX,
  CHAT_SECRETS,
  DATA_MCP_SECRETS,
  DEMO_AUTH_KIND,
  DEMO_RESET_DELIVERY,
  HOST_PAGE_PATH,
  LWA_LAYER_ARN,
  MIGRATE_ADMIN_SECRETS,
  MIGRATE_ROUTINE_SECRETS,
  PARAMETER_SOURCE_KEY,
  SECRET_SOURCE_KEY,
  signInReturnUrl,
} from '../demo-stack.ts';
import {
  ADMIN_MIGRATE_FUNCTION_NAME,
  ADMIN_PASSWORD_SECRET_NAME,
  ANTHROPIC_API_KEY_SECRET_NAME,
  BACKUP_VAULT_NAME,
  BEDROCK_FOUNDATION_MODEL_ID,
  BEDROCK_MODEL_ID,
  BEDROCK_PROFILE_REGIONS,
  cdnBucketName,
  CHAT_AI_MODEL,
  CHAT_AI_PROVIDER,
  CHAT_FUNCTION_NAME,
  COGNITO_DOMAIN_PREFIX,
  COGNITO_PROBE_FUNCTION_NAME,
  DATA_MCP_FUNCTION_NAME,
  DEMO_TENANT,
  demoHostName,
  demoUrl,
  MIGRATE_FUNCTION_NAME,
  PRE_TOKEN_FUNCTION_NAME,
  REGION,
} from '../names.ts';
import { PRE_TOKEN_HANDLER } from '../pre-token-handler.ts';

// The demo stack's security, cost and wiring properties (spec 013 contract AWS 1.1 with Phase 4 plan P4, P5, P9,
// P10; T019; spec 012 Phase 7 plan P5), read from the synthesized template; nothing is deployed and no app build is
// needed. Expected values come from names.ts and the stack's own constants. The account, the zone and its domain are
// placeholders, given to the stack as the app gives it the real ones, and the names built from them are computed
const ACCOUNT = '123456789012';
const DEMO_ZONE_ID = 'Z00000000000000000000';
const DEMO_ZONE_NAME = 'example.test';
const DEMO_HOST_NAME = demoHostName(DEMO_ZONE_NAME);
const DEMO_URL = demoUrl(DEMO_ZONE_NAME);
const SIGN_IN_RETURN_URL = signInReturnUrl(DEMO_ZONE_NAME);

let codeDir: string;
let stack: CapstoneDemoStack;
let template: Template;
let withBedrock: Template;

function synth(app: App): CapstoneDemoStack {
  return new CapstoneDemoStack(app, 'CapstoneDemoStack', {
    env: { account: ACCOUNT, region: REGION },
    account: ACCOUNT,
    zoneId: DEMO_ZONE_ID,
    zoneName: DEMO_ZONE_NAME,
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


function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function functionEntry(name: string, from: Template = template): { id: string; properties: Record<string, unknown> } {
  const found = Object.entries(from.findResources('AWS::Lambda::Function', { Properties: { FunctionName: name } }));
  expect(found).toHaveLength(1);
  const [id, resource] = found[0] ?? [];
  const properties: unknown = resource?.['Properties'];
  if (id === undefined || !isRecord(properties)) {throw new Error(`no properties on ${name}`);}
  return { id, properties };
}

const functionNamed = (name: string): Record<string, unknown> => functionEntry(name).properties;

// A function's settings, or none: the pre-token trigger has no environment
function settingsOf(name: string): Record<string, unknown> {
  const environment = functionNamed(name)['Environment'];
  const variables: unknown = isRecord(environment) ? environment['Variables'] : undefined;
  return isRecord(variables) ? variables : {};
}

function environmentOf(name: string): Record<string, unknown> {
  const variables = settingsOf(name);
  if (Object.keys(variables).length === 0) {throw new Error(`no environment on ${name}`);}
  return variables;
}

// The one resource of a type, with its logical id
function onlyResource(type: string): { id: string; properties: Record<string, unknown> } {
  const found = Object.entries(template.findResources(type));
  expect(found).toHaveLength(1);
  const [id, resource] = found[0] ?? [];
  const properties: unknown = resource?.['Properties'];
  if (id === undefined || !isRecord(properties)) {throw new Error(`no properties on ${type}`);}
  return { id, properties };
}

function resourceProperties(id: string): Record<string, unknown> {
  const resources: unknown = template.toJSON()['Resources'];
  const resource: unknown = isRecord(resources) ? resources[id] : undefined;
  const properties: unknown = isRecord(resource) ? resource['Properties'] : undefined;
  if (!isRecord(properties)) {throw new Error(`no resource ${id}`);}
  return properties;
}

// A value as text, each CloudFormation reference written as <Ref id> or <GetAtt id.attribute>, so values that hold
// the same references compare equal, and JSON built around them still parses
function rendered(value: unknown): string {
  if (typeof value === 'string') {return value;}
  if (isRecord(value)) {
    const join = value['Fn::Join'];
    if (Array.isArray(join) && join[0] === '' && Array.isArray(join[1])) {return join[1].map(rendered).join('');}
    if (typeof value['Ref'] === 'string') {return `<Ref ${value['Ref']}>`;}
    const getAtt = value['Fn::GetAtt'];
    if (Array.isArray(getAtt)) {return `<GetAtt ${getAtt.map(String).join('.')}>`;}
  }
  throw new Error(`cannot render ${JSON.stringify(value)}`);
}

const outputValue = (name: string): unknown => template.findOutputs(name)[name]?.['Value'];

// Every string the template holds, at any depth
function strings(value: unknown): string[] {
  if (typeof value === 'string') {return [value];}
  if (Array.isArray(value)) {return value.flatMap(strings);}
  if (isRecord(value)) {return Object.values(value).flatMap(strings);}
  return [];
}

interface Statement {
  readonly actions: string[];
  readonly resources: unknown[];
}

const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : value === undefined ? [] : [value]);

// The logical id of the role a `{ "Fn::GetAtt": [role, "Arn"] }` value names
function roleIdOf(roleArn: unknown): unknown {
  return isRecord(roleArn) && Array.isArray(roleArn['Fn::GetAtt']) ? roleArn['Fn::GetAtt'][0] : undefined;
}

// The statements of the inline policies on one role
function roleStatements(roleId: unknown, from: Template = template): Statement[] {
  return Object.values(from.findResources('AWS::IAM::Policy'))
    .filter((policy) => list(policy['Properties']?.Roles).some((ref) => isRecord(ref) && ref['Ref'] === roleId))
    .flatMap((policy) => list(policy['Properties']?.PolicyDocument?.Statement))
    .filter(isRecord)
    .map((statement) => ({ actions: list(statement['Action']).map(String), resources: list(statement['Resource']) }));
}

// The statements of the inline policies on a function's role
function statementsOf(name: string, from: Template = template): Statement[] {
  return roleStatements(roleIdOf(functionEntry(name, from).properties['Role']), from);
}

const resourcesFor = (name: string, action: string, from: Template = template): unknown[] =>
  statementsOf(name, from)
    .filter((statement) => statement.actions.includes(action))
    .flatMap((statement) => statement.resources);

const FUNCTIONS = [
  MIGRATE_FUNCTION_NAME,
  ADMIN_MIGRATE_FUNCTION_NAME,
  CHAT_FUNCTION_NAME,
  DATA_MCP_FUNCTION_NAME,
  PRE_TOKEN_FUNCTION_NAME,
  COGNITO_PROBE_FUNCTION_NAME,
];
// The probe is a diagnostic the owner runs by hand; its errors are its answer, not an incident
const ALARMED_FUNCTIONS = FUNCTIONS.filter((name) => name !== COGNITO_PROBE_FUNCTION_NAME);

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

  // The two migration functions share one group (ADR 0098), so three groups reach PostgreSQL
  it('lets the three Lambda groups into PostgreSQL and the two services into the endpoints, and nothing else in', () => {
    const rules = Object.values(template.findResources('AWS::EC2::SecurityGroupIngress')).map((rule) => rule['Properties']);
    expect(rules.filter((rule) => rule?.FromPort === 5432 && rule?.ToPort === 5432 && rule?.IpProtocol === 'tcp')).toHaveLength(3);
    expect(rules.filter((rule) => rule?.FromPort === 443 && rule?.ToPort === 443 && rule?.IpProtocol === 'tcp')).toHaveLength(2);
    expect(rules).toHaveLength(5);
    for (const rule of rules) {expect(rule).toHaveProperty('SourceSecurityGroupId');}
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

  // ADR 0098: every DROP DATABASE reaches the exported log; the role class, where password statements fall, never does
  it("audits DDL with pgAudit's ddl class only, keeps RDS's own preload list, and exports the PostgreSQL log", () => {
    const [group] = Object.values(template.findResources('AWS::RDS::DBParameterGroup'));
    const parameters: unknown = group?.['Properties']?.Parameters;
    expect(parameters).toMatchObject({ shared_preload_libraries: 'pg_stat_statements,pg_tle,pgaudit', 'pgaudit.log': 'ddl' });
    template.hasResourceProperties('AWS::RDS::DBInstance', { EnableCloudwatchLogsExports: ['postgresql'] });
  });
});

// ADR 0098 (#367 D3a): daily backups in a Compliance-mode locked vault, which no one, the root user included, can
// delete or shorten once the lock's grace ends
describe('database backups', () => {
  it('keeps a retained vault, locked in compliance mode for 7 to 14 days after a 3-day grace', () => {
    template.hasResource('AWS::Backup::BackupVault', {
      DeletionPolicy: 'Retain',
      Properties: { BackupVaultName: BACKUP_VAULT_NAME, LockConfiguration: { MinRetentionDays: 7, MaxRetentionDays: 14, ChangeableForDays: 3 } },
    });
  });

  it("backs the database up daily into that vault, each backup kept the lock's least, 7 days", () => {
    const vault = onlyResource('AWS::Backup::BackupVault').id;
    expect(onlyResource('AWS::Backup::BackupPlan').properties['BackupPlan']).toMatchObject({
      BackupPlanRule: [{ ScheduleExpression: 'cron(0 5 * * ? *)', Lifecycle: { DeleteAfterDays: 7 }, TargetBackupVault: { 'Fn::GetAtt': [vault, 'BackupVaultName'] } }],
    });
    const selection = JSON.stringify(onlyResource('AWS::Backup::BackupSelection').properties['BackupSelection']);
    expect(selection).toContain(JSON.stringify({ Ref: onlyResource('AWS::RDS::DBInstance').id }));
  });
});

// ADR 0098: one build, two functions. The routine one holds no admin URL or password; the admin one is the owner's
describe('migration functions', () => {
  it.each([
    [MIGRATE_FUNCTION_NAME, 'lambda-handler.routineHandler'],
    [ADMIN_MIGRATE_FUNCTION_NAME, 'lambda-handler.adminHandler'],
  ])('%s runs its Lambda entry on Node.js 22 arm64 inside the VPC with IPv6 and active tracing', (name, handler) => {
    expect(functionNamed(name)).toMatchObject({
      Handler: handler,
      Runtime: 'nodejs22.x',
      Architectures: ['arm64'],
      Timeout: 120,
      MemorySize: 512,
      TracingConfig: { Mode: 'Active' },
      VpcConfig: expect.objectContaining({ Ipv6AllowedForDualStack: true }),
    });
  });

  // One security group and the same subnets, so the admin function uses the network interface the nightly reset keeps
  it('runs both in the same security group and subnets', () => {
    expect(functionNamed(ADMIN_MIGRATE_FUNCTION_NAME)['VpcConfig']).toEqual(functionNamed(MIGRATE_FUNCTION_NAME)['VpcConfig']);
  });

  it('gives the routine function only the base URL, with no login, and no traces endpoint (Phase 4 plan P4, P5)', () => {
    const environment = environmentOf(MIGRATE_FUNCTION_NAME);
    expect(environment).toMatchObject({ LOG_LEVEL: 'info', SECRET_SOURCE: SECRET_SOURCE_KEY, ...MIGRATE_ROUTINE_SECRETS });
    expect(Object.keys(environment).sort()).toEqual(['DATABASE_URL', 'LOG_LEVEL', 'SECRET_SOURCE', ...Object.keys(MIGRATE_ROUTINE_SECRETS)].sort());
    const url = strings(environment['DATABASE_URL']).join('');
    expect(url).toMatch(new RegExp(`^postgres://[^@]*:5432/${DEMO_TENANT}\\?sslmode=verify-full&sslrootcert=/var/runtime/ca-cert\\.pem$`));
  });

  it('gives the admin function the admin URL and every password setting, and no traces endpoint', () => {
    const environment = environmentOf(ADMIN_MIGRATE_FUNCTION_NAME);
    expect(environment).toMatchObject({ LOG_LEVEL: 'info', SECRET_SOURCE: SECRET_SOURCE_KEY, ...MIGRATE_ADMIN_SECRETS });
    expect(Object.keys(environment).sort()).toEqual(['ADMIN_DATABASE_URL', 'LOG_LEVEL', 'SECRET_SOURCE', ...Object.keys(MIGRATE_ADMIN_SECRETS)].sort());
    const url = strings(environment['ADMIN_DATABASE_URL']).join('');
    expect(url).toMatch(/^postgres:\/\/postgres@.*:5432\/postgres\?sslmode=verify-full&sslrootcert=\/var\/runtime\/ca-cert\.pem$/);
  });
});

// ADR 0093: the owner's 04:00 New York time, one attempt dropped after 30 minutes, and the migration job's own
// invoke payload (spec 013 contract AWS 3.2)
describe('daily demo data reset', () => {
  const schedule = () => onlyResource('AWS::Scheduler::Schedule').properties;
  const target = (): Record<string, unknown> => {
    const value = schedule()['Target'];
    if (!isRecord(value)) {throw new Error('the schedule has no target');}
    return value;
  };

  it('runs every day at 04:00 New York time, exactly then', () => {
    expect(schedule()).toMatchObject({
      ScheduleExpression: 'cron(0 4 * * ? *)',
      ScheduleExpressionTimezone: 'America/New_York',
      FlexibleTimeWindow: { Mode: 'OFF' },
    });
  });

  it('invokes the migration function with reset for the demo tenant, and nothing else', () => {
    expect(target()['Arn']).toEqual({ 'Fn::GetAtt': [functionEntry(MIGRATE_FUNCTION_NAME).id, 'Arn'] });
    expect(target()['Input']).toBe(JSON.stringify({ command: 'reset', tenant: DEMO_TENANT }));
  });

  // Scheduler invokes Lambda asynchronously, so a run is tried once only if both retry layers say so
  const delivery = {
    MaximumRetryAttempts: DEMO_RESET_DELIVERY.retryAttempts,
    MaximumEventAgeInSeconds: DEMO_RESET_DELIVERY.maxEventAgeMinutes * 60,
  };

  it('tries once and drops the run after 30 minutes, in Scheduler', () => {
    expect(DEMO_RESET_DELIVERY).toEqual({ retryAttempts: 0, maxEventAgeMinutes: 30 });
    expect(target()['RetryPolicy']).toEqual(delivery);
  });

  it("tries once and drops the run after 30 minutes, in Lambda's own queue", () => {
    expect(onlyResource('AWS::Lambda::EventInvokeConfig').properties).toMatchObject({
      FunctionName: { Ref: functionEntry(MIGRATE_FUNCTION_NAME).id },
      Qualifier: '$LATEST',
      ...delivery,
    });
  });

  it('runs as a role that may only invoke the migration function', () => {
    const statements = roleStatements(roleIdOf(target()['RoleArn']));
    expect(statements.flatMap((statement) => statement.actions)).toEqual(['lambda:InvokeFunction']);
    const granted = statements.flatMap((statement) => statement.resources).map(rendered);
    const migrateArn = rendered({ 'Fn::GetAtt': [functionEntry(MIGRATE_FUNCTION_NAME).id, 'Arn'] });
    expect(granted).toContain(migrateArn);
    // The function and its versions and aliases (CDK's grantInvoke)
    for (const resource of granted) {expect([migrateArn, `${migrateArn}:*`]).toContain(resource);}
  });
});

describe('secrets', () => {
  // Read when a test runs: the template is synthesized in beforeAll
  const declared = () => Object.entries(template.findResources('AWS::SecretsManager::Secret'));
  // A secret's logical id by its name, as the stack declares it
  function secretId(name: string): string {
    const found = declared().filter(([, resource]) => resource['Properties']?.Name === name).map(([id]) => id);
    expect(found).toHaveLength(1);
    return found[0] ?? '';
  }
  const idsOf = (settings: Readonly<Record<string, string>>): string[] => [...new Set(Object.values(settings))].map(secretId).sort();
  const granted = (name: string, action: string): string[] =>
    resourcesFor(name, action)
      .map((resource) => (isRecord(resource) ? String(resource['Ref']) : String(resource)))
      .sort();

  it('declares exactly the secrets the functions name, each kept when the stack goes', () => {
    const named = new Set([
      ...Object.values(MIGRATE_ROUTINE_SECRETS),
      ...Object.values(MIGRATE_ADMIN_SECRETS),
      ...Object.values(CHAT_SECRETS),
      ...Object.values(DATA_MCP_SECRETS),
    ]);
    expect(declared().map(([, resource]) => String(resource['Properties']?.Name)).sort()).toEqual([...named].sort());
    for (const [, resource] of declared()) {expect(resource['DeletionPolicy']).toBe('Retain');}
  });

  // No value is ever in the template (ADR 0089): Secrets Manager generates each one, and the Claude key starts empty
  it('holds no secret value: generated values, and an empty Claude API key', () => {
    for (const [id, resource] of declared()) {
      expect(resource['Properties']).not.toHaveProperty('SecretString');
      if (id === secretId(ANTHROPIC_API_KEY_SECRET_NAME)) {expect(resource['Properties']).not.toHaveProperty('GenerateSecretString');}
      else {expect(resource['Properties']?.GenerateSecretString).toEqual({ PasswordLength: 32, ExcludePunctuation: true });}
    }
  });

  it.each([
    [MIGRATE_FUNCTION_NAME, MIGRATE_ROUTINE_SECRETS],
    [ADMIN_MIGRATE_FUNCTION_NAME, MIGRATE_ADMIN_SECRETS],
    [CHAT_FUNCTION_NAME, CHAT_SECRETS],
    [DATA_MCP_FUNCTION_NAME, DATA_MCP_SECRETS],
  ])('%s reads exactly its own secrets, by name, through the Secrets Manager source', (name, settings) => {
    expect(granted(name, 'secretsmanager:GetSecretValue')).toEqual(idsOf(settings));
    expect(environmentOf(name)).toMatchObject({ SECRET_SOURCE: SECRET_SOURCE_KEY, ...settings });
  });

  // The boundary ADR 0098 draws: the function the nightly reset and the deploy call can never read the admin password
  it('lets only the admin function read the admin password', () => {
    const readers = FUNCTIONS.filter((name) => granted(name, 'secretsmanager:GetSecretValue').includes(secretId(ADMIN_PASSWORD_SECRET_NAME)));
    expect(readers).toEqual([ADMIN_MIGRATE_FUNCTION_NAME]);
  });

  // A dynamic reference CloudFormation resolves at deploy, so the password is never in the template; the whole
  // plain-text value, which the migration job also reads as the admin's password
  it("sets the database's master password from the admin secret", () => {
    const [instance] = Object.values(template.findResources('AWS::RDS::DBInstance'));
    const password: unknown = instance?.['Properties']?.MasterUserPassword;
    expect(password).toEqual({ 'Fn::Join': ['', ['{{resolve:secretsmanager:', { Ref: secretId(ADMIN_PASSWORD_SECRET_NAME) }, ':SecretString:::}}']] });
  });

  // SSM holds live settings, never secrets (ADR 0094): the only SSM grant is the chat function's read of its own prefix
  it("grants no SSM read but the chat function's live settings, and sets no secret file", () => {
    for (const name of FUNCTIONS) {
      const ssm = statementsOf(name).filter((statement) => statement.actions.some((action) => action.startsWith('ssm:')));
      const expected = name === CHAT_FUNCTION_NAME ? [{ actions: ['ssm:GetParameter'], resources: [`arn:aws:ssm:${REGION}:${ACCOUNT}:parameter${CHAT_PARAMETER_PREFIX}*`] }] : [];
      expect(ssm).toEqual(expected);
      expect(Object.keys(settingsOf(name)).filter((key) => key.endsWith('_FILE') || key.startsWith('SSM_'))).toEqual([]);
    }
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
      DATA_MCP_AUTH: 'aws_iam',
      AI_PROVIDER: CHAT_AI_PROVIDER,
      AI_MODEL: CHAT_AI_MODEL,
      MODEL_TIMEOUT_MS: '120000',
      PARAMETER_SOURCE: PARAMETER_SOURCE_KEY,
      PARAMETER_PREFIX: CHAT_PARAMETER_PREFIX,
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
        'DATA_MCP_URL',
        'DATA_MCP_AUTH',
        'AI_PROVIDER',
        'AI_MODEL',
        'MODEL_TIMEOUT_MS',
        'PARAMETER_SOURCE',
        'PARAMETER_PREFIX',
        'AUTH_MODE',
        'COGNITO_USER_POOL_ID',
        'COGNITO_CLIENT_ID',
        'COGNITO_REGION',
        'COGNITO_DOMAIN',
        'COGNITO_REDIRECT_URI',
        'SECRET_SOURCE',
        ...Object.keys(CHAT_SECRETS),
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

  // Phase 3's sign-in option reads these; the stack picks the option by its registry key (spec 014 T012)
  it("has the sign-in option's key and Cognito settings, and no issuer or signing keys of its own", () => {
    const environment = environmentOf(CHAT_FUNCTION_NAME);
    expect(environment['AUTH_MODE']).toBe(DEMO_AUTH_KIND);
    expect(environment['COGNITO_REDIRECT_URI']).toBe(SIGN_IN_RETURN_URL);
    expect(environment['COGNITO_REGION']).toBe(REGION);
    expect(environment['COGNITO_USER_POOL_ID']).toEqual({ Ref: onlyResource('AWS::Cognito::UserPool').id });
    expect(environment['COGNITO_CLIENT_ID']).toEqual({ Ref: onlyResource('AWS::Cognito::UserPoolClient').id });
    expect(rendered(environment['COGNITO_DOMAIN'])).toBe(rendered(outputValue('CognitoUserPoolDomain')));
    for (const name of FUNCTIONS) {
      expect(settingsOf(name)).not.toHaveProperty('COGNITO_ISSUER');
      expect(settingsOf(name)).not.toHaveProperty('COGNITO_JWKS_JSON');
    }
  });

  it('is the only caller the data MCP Function URL allows', () => {
    const dataMcpId = functionEntry(DATA_MCP_FUNCTION_NAME).id;
    for (const name of FUNCTIONS) {
      const granted = resourcesFor(name, 'lambda:InvokeFunctionUrl');
      if (name === CHAT_FUNCTION_NAME) {expect(JSON.stringify(granted)).toContain(dataMcpId);}
      else {expect(granted).toEqual([]);}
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
    for (const name of FUNCTIONS) {expect(resourcesFor(name, 'bedrock:InvokeModel')).toEqual([]);}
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
      SECRET_SOURCE: SECRET_SOURCE_KEY,
      ...DATA_MCP_SECRETS,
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

  it('alarms on any error of each function but the probe', () => {
    template.resourceCountIs('AWS::CloudWatch::Alarm', ALARMED_FUNCTIONS.length);
    const alarmed = Object.values(template.findResources('AWS::CloudWatch::Alarm')).map((alarm) => JSON.stringify(alarm['Properties']?.Dimensions));
    const expected = ALARMED_FUNCTIONS.map((name) => JSON.stringify([{ Name: 'FunctionName', Value: { Ref: functionEntry(name).id } }]));
    expect(alarmed.sort()).toEqual(expected.sort());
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
      BucketName: cdnBucketName(ACCOUNT),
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
          PathPattern: `${HOST_PAGE_PATH}*`,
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

// Password sign-in on Managed Login v2 with no self-service scope in any token, no self sign-up and no self-service
// recovery (spec 014 D1, D2; ADR 0091). CloudFormation's own values (admin_only, V2_0, PASSWORD) are its published
// contract, so they are written out
describe('sign-in', () => {
  const preTokenId = (): string => functionEntry(PRE_TOKEN_FUNCTION_NAME).id;

  it('has a pool only an admin adds users to, with admin-only recovery, Essentials and password as the only first factor', () => {
    const pool = onlyResource('AWS::Cognito::UserPool').properties;
    expect(pool).toMatchObject({
      UserPoolName: 'capstone-demo-users',
      AdminCreateUserConfig: { AllowAdminCreateUserOnly: true },
      UserPoolTier: 'ESSENTIALS',
      Policies: { SignInPolicy: { AllowedFirstAuthFactors: ['PASSWORD'] } },
    });
    expect(pool['AccountRecoverySetting']).toEqual({ RecoveryMechanisms: [{ Name: 'admin_only', Priority: 1 }] });
    expect(pool['Policies']).toEqual({ SignInPolicy: { AllowedFirstAuthFactors: ['PASSWORD'] } });
  });

  // The live pool's sign-in attributes: the username stays the persona's login (spec 014 plan Risk R4)
  it('keeps the username and the email alias as they are', () => {
    const pool = onlyResource('AWS::Cognito::UserPool').properties;
    expect(pool['AliasAttributes']).toEqual(['email']);
    expect(pool).not.toHaveProperty('UsernameAttributes');
  });

  it('runs the pre-token trigger with event version V2_0, and lets only Cognito, from this pool, invoke it', () => {
    const pool = onlyResource('AWS::Cognito::UserPool');
    expect(pool.properties['LambdaConfig']).toEqual({
      PreTokenGenerationConfig: { LambdaArn: { 'Fn::GetAtt': [preTokenId(), 'Arn'] }, LambdaVersion: 'V2_0' },
    });
    const permissions = Object.values(template.findResources('AWS::Lambda::Permission'))
      .map((permission) => permission['Properties'])
      .filter((properties) => JSON.stringify(properties?.FunctionName) === JSON.stringify({ 'Fn::GetAtt': [preTokenId(), 'Arn'] }));
    expect(permissions).toEqual([
      {
        Action: 'lambda:InvokeFunction',
        FunctionName: { 'Fn::GetAtt': [preTokenId(), 'Arn'] },
        Principal: 'cognito-idp.amazonaws.com',
        SourceArn: { 'Fn::GetAtt': [pool.id, 'Arn'] },
      },
    ]);
  });

  it('runs the trigger as inline code on Node.js 22 arm64, outside the VPC, with no settings and no grant', () => {
    const trigger = functionNamed(PRE_TOKEN_FUNCTION_NAME);
    expect(trigger).toMatchObject({
      Handler: 'index.handler',
      Runtime: 'nodejs22.x',
      Architectures: ['arm64'],
      MemorySize: 128,
      Timeout: 5,
      Code: { ZipFile: PRE_TOKEN_HANDLER },
    });
    expect(trigger).not.toHaveProperty('VpcConfig');
    expect(trigger).not.toHaveProperty('Environment');
    expect(statementsOf(PRE_TOKEN_FUNCTION_NAME)).toEqual([]);
  });

  it('has a public client with choice-based sign-in and refresh, the code flow, scope openid, and the fixed return URL', () => {
    const client = onlyResource('AWS::Cognito::UserPoolClient').properties;
    expect(client).toMatchObject({
      ClientName: 'capstone-demo-web-client',
      AllowedOAuthFlows: ['code'],
      AllowedOAuthScopes: [OAuthScope.OPENID.scopeName],
      GenerateSecret: false,
      PreventUserExistenceErrors: 'ENABLED',
      CallbackURLs: [SIGN_IN_RETURN_URL],
      LogoutURLs: [SIGN_IN_RETURN_URL],
      AccessTokenValidity: ACCESS_TOKEN_MINUTES,
      IdTokenValidity: ACCESS_TOKEN_MINUTES,
      TokenValidityUnits: { AccessToken: 'minutes', IdToken: 'minutes' },
    });
    expect(list(client['ExplicitAuthFlows']).map(String).sort()).toEqual(['ALLOW_REFRESH_TOKEN_AUTH', 'ALLOW_USER_AUTH']);
  });

  it('has Managed Login v2 on the prefix domain, and a branding style for the client', () => {
    const pool = onlyResource('AWS::Cognito::UserPool').id;
    const domain = onlyResource('AWS::Cognito::UserPoolDomain');
    expect(domain.properties).toEqual({ Domain: COGNITO_DOMAIN_PREFIX, ManagedLoginVersion: 2, UserPoolId: { Ref: pool } });
    expect(onlyResource('AWS::Cognito::ManagedLoginBranding').properties).toEqual({
      ClientId: { Ref: onlyResource('AWS::Cognito::UserPoolClient').id },
      UserPoolId: { Ref: pool },
      UseCognitoProvidedValues: true,
    });
    template.hasResource('AWS::Cognito::ManagedLoginBranding', { DependsOn: [domain.id] });
  });
});

describe('demo domain', () => {
  it('has one DNS-validated certificate for the demo name, in the existing zone, and creates no zone', () => {
    expect(onlyResource('AWS::CertificateManager::Certificate').properties).toMatchObject({
      DomainName: DEMO_HOST_NAME,
      ValidationMethod: 'DNS',
      DomainValidationOptions: [{ DomainName: DEMO_HOST_NAME, HostedZoneId: DEMO_ZONE_ID }],
    });
    template.resourceCountIs('AWS::Route53::HostedZone', 0);
  });

  it('serves the distribution on the demo name with that certificate over SNI', () => {
    const distribution = onlyResource('AWS::CloudFront::Distribution').properties;
    expect(distribution['DistributionConfig']).toMatchObject({
      Aliases: [DEMO_HOST_NAME],
      ViewerCertificate: { AcmCertificateArn: { Ref: onlyResource('AWS::CertificateManager::Certificate').id }, SslSupportMethod: 'sni-only' },
    });
  });

  it('points one A and one AAAA alias record for the demo name at the distribution', () => {
    const distribution = onlyResource('AWS::CloudFront::Distribution').id;
    const records = Object.values(template.findResources('AWS::Route53::RecordSet')).map((record) => record['Properties']);
    expect(records.map((record) => String(record?.Type)).sort()).toEqual(['A', 'AAAA']);
    for (const record of records) {
      expect(record).toMatchObject({
        Name: `${DEMO_HOST_NAME}.`,
        HostedZoneId: DEMO_ZONE_ID,
        AliasTarget: { DNSName: { 'Fn::GetAtt': [distribution, 'DomainName'] } },
      });
    }
  });
});

// The owner's in-subnet check (spec 014 T008a, D3)
describe('Cognito probe', () => {
  // The logical id of a function's one security group
  const groupOf = (name: string): string => {
    const vpcConfig = functionNamed(name)['VpcConfig'];
    const groups = list(isRecord(vpcConfig) ? vpcConfig['SecurityGroupIds'] : undefined);
    expect(groups).toHaveLength(1);
    const getAtt = isRecord(groups[0]) ? groups[0]['Fn::GetAtt'] : undefined;
    return Array.isArray(getAtt) ? String(getAtt[0]) : '';
  };

  it("runs inline code in the chat function's subnets with IPv6 out, a 30 s timeout, one setting and no grant", () => {
    const probe = functionNamed(COGNITO_PROBE_FUNCTION_NAME);
    const chatVpc = functionNamed(CHAT_FUNCTION_NAME)['VpcConfig'];
    expect(probe).toMatchObject({
      Handler: 'index.handler',
      Runtime: 'nodejs22.x',
      Architectures: ['arm64'],
      MemorySize: 128,
      Timeout: 30,
      Code: { ZipFile: COGNITO_PROBE_HANDLER },
      VpcConfig: { Ipv6AllowedForDualStack: true, SubnetIds: isRecord(chatVpc) ? chatVpc['SubnetIds'] : undefined },
    });
    expect(Object.keys(environmentOf(COGNITO_PROBE_FUNCTION_NAME))).toEqual(['PROBE_TARGETS']);
    expect(statementsOf(COGNITO_PROBE_FUNCTION_NAME)).toEqual([]);
  });

  it("has its own group, with the chat group's way out and no way in", () => {
    const group = groupOf(COGNITO_PROBE_FUNCTION_NAME);
    const chatGroup = groupOf(CHAT_FUNCTION_NAME);
    expect(group).not.toBe(chatGroup);
    expect(resourceProperties(group)['SecurityGroupEgress']).toEqual(resourceProperties(chatGroup)['SecurityGroupEgress']);
    expect(resourceProperties(group)).not.toHaveProperty('SecurityGroupIngress');
    const rules = Object.values(template.findResources('AWS::EC2::SecurityGroupIngress')).map((rule) => JSON.stringify(rule['Properties']));
    expect(rules.filter((rule) => rule.includes(group))).toEqual([]);
  });

  it('probes the token endpoint, the signing keys and Secrets Manager', () => {
    const pool = onlyResource('AWS::Cognito::UserPool').id;
    const targets: unknown = JSON.parse(rendered(environmentOf(COGNITO_PROBE_FUNCTION_NAME)['PROBE_TARGETS']));
    expect(targets).toEqual([
      { method: 'POST', url: `${rendered(outputValue('CognitoUserPoolDomain'))}/oauth2/token` },
      { method: 'GET', url: `https://cognito-idp.${REGION}.amazonaws.com/${rendered({ Ref: pool })}/.well-known/jwks.json` },
      { method: 'GET', url: `https://secretsmanager.${REGION}.amazonaws.com/` },
    ]);
  });
});

describe('dependencies', () => {
  // Each resource's references: Ref and Fn::GetAtt at any depth, and DependsOn
  function referencesIn(value: unknown): string[] {
    if (Array.isArray(value)) {return value.flatMap(referencesIn);}
    if (!isRecord(value)) {return [];}
    const own: string[] = [];
    if (typeof value['Ref'] === 'string') {own.push(value['Ref']);}
    const getAtt = value['Fn::GetAtt'];
    if (Array.isArray(getAtt) && typeof getAtt[0] === 'string') {own.push(getAtt[0]);}
    return [...own, ...Object.values(value).flatMap(referencesIn)];
  }

  // A path that comes back to where it started, or none (depth-first search)
  function findCycle(graph: ReadonlyMap<string, readonly string[]>): string[] {
    const done = new Set<string>();
    const path: string[] = [];
    const visit = (node: string): string[] => {
      const seen = path.indexOf(node);
      if (seen !== -1) {return [...path.slice(seen), node];}
      if (done.has(node)) {return [];}
      path.push(node);
      for (const next of graph.get(node) ?? []) {
        const cycle = visit(next);
        if (cycle.length > 0) {return cycle;}
      }
      path.pop();
      done.add(node);
      return [];
    };
    for (const node of graph.keys()) {
      const cycle = visit(node);
      if (cycle.length > 0) {return cycle;}
    }
    return [];
  }

  // The fixed return URL keeps the client off the distribution, which reaches the chat function, which reads the client
  it('has no CloudFormation cycle', () => {
    const resources: unknown = template.toJSON()['Resources'];
    if (!isRecord(resources)) {throw new Error('no resources');}
    const graph = new Map<string, string[]>();
    for (const [id, resource] of Object.entries(resources)) {
      const dependsOn = isRecord(resource) ? list(resource['DependsOn']).map(String) : [];
      const properties = isRecord(resource) ? resource['Properties'] : undefined;
      graph.set(id, [...new Set([...referencesIn(properties), ...dependsOn])].filter((target) => target in resources));
    }
    expect(findCycle(graph)).toEqual([]);
  });
});

describe('outputs', () => {
  it('outputs what the deploy and smoke steps, the host and the owner read', () => {
    expect(Object.keys(template.findOutputs('*')).sort()).toEqual(
      [
        'BackupVaultName',
        'CdnBucketName',
        'ChatFunctionName',
        'CloudFrontUrl',
        'CognitoUserPoolClientId',
        'CognitoUserPoolDomain',
        'CognitoUserPoolId',
        'DataMcpFunctionName',
        'DbAdminFunctionName',
        'DistributionId',
        'HostAuth',
        'MigrateFunctionName',
      ].sort(),
    );
  });

  it('gives the demo URL as the public address', () => {
    expect(outputValue('CloudFrontUrl')).toBe(DEMO_URL);
  });

  // The registry's auth value (spec 014 contracts/auth-and-api.md): the chat service's option key, and the settings
  // only the host's cognito option reads
  it("gives HostAuth: the chat service's sign-in key, and the domain, client and return URL", () => {
    const hostAuth: unknown = JSON.parse(rendered(outputValue('HostAuth')));
    if (!isRecord(hostAuth) || !isRecord(hostAuth['settings'])) {throw new Error('HostAuth is not { kind, settings }');}
    expect(Object.keys(hostAuth).sort()).toEqual(['kind', 'settings']);
    expect(hostAuth['kind']).toBe(environmentOf(CHAT_FUNCTION_NAME)['AUTH_MODE']);
    expect(hostAuth['settings']).toEqual({
      domain: rendered(outputValue('CognitoUserPoolDomain')),
      clientId: rendered(outputValue('CognitoUserPoolClientId')),
      redirectUri: SIGN_IN_RETURN_URL,
      logoutUri: SIGN_IN_RETURN_URL,
    });
  });

  it('has no em dash in any string', () => {
    expect(strings(template.toJSON()).filter((value) => value.includes('—'))).toEqual([]);
  });
});
