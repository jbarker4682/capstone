import { CfnOutput, Duration, RemovalPolicy, Stack, type StackProps, TimeZone } from 'aws-cdk-lib';
import { BackupPlan, BackupPlanRule, BackupResource, BackupVault } from 'aws-cdk-lib/aws-backup';
import { Certificate, CertificateValidation } from 'aws-cdk-lib/aws-certificatemanager';
import {
  AllowedMethods,
  CachePolicy,
  Distribution,
  Function as CloudFrontFunction,
  FunctionCode,
  FunctionEventType,
  FunctionRuntime,
  OriginRequestPolicy,
  ViewerProtocolPolicy,
} from 'aws-cdk-lib/aws-cloudfront';
import { FunctionUrlOrigin, S3BucketOrigin } from 'aws-cdk-lib/aws-cloudfront-origins';
import { Alarm, TreatMissingData } from 'aws-cdk-lib/aws-cloudwatch';
import {
  AccountRecovery,
  CfnManagedLoginBranding,
  FeaturePlan,
  LambdaVersion,
  ManagedLoginVersion,
  OAuthScope,
  UserPool,
  UserPoolOperation,
} from 'aws-cdk-lib/aws-cognito';
import {
  InstanceClass,
  InstanceSize,
  InstanceType,
  InterfaceVpcEndpointAwsService,
  IpProtocol,
  Port,
  SecurityGroup,
  SubnetType,
  Vpc,
} from 'aws-cdk-lib/aws-ec2';
import { Schedule as EventsSchedule } from 'aws-cdk-lib/aws-events';
import { PolicyStatement } from 'aws-cdk-lib/aws-iam';
import {
  Architecture,
  Code,
  Function as LambdaFunction,
  FunctionUrlAuthType,
  InvokeMode,
  LayerVersion,
  Runtime,
  Tracing,
} from 'aws-cdk-lib/aws-lambda';
import { LogGroup, RetentionDays } from 'aws-cdk-lib/aws-logs';
import { Credentials, DatabaseInstance, DatabaseInstanceEngine, ParameterGroup, PostgresEngineVersion, StorageType } from 'aws-cdk-lib/aws-rds';
import { AaaaRecord, ARecord, HostedZone, RecordTarget } from 'aws-cdk-lib/aws-route53';
import { CloudFrontTarget } from 'aws-cdk-lib/aws-route53-targets';
import { BlockPublicAccess, Bucket, BucketEncryption } from 'aws-cdk-lib/aws-s3';
import { Schedule, ScheduleExpression, ScheduleTargetInput, TimeWindow } from 'aws-cdk-lib/aws-scheduler';
import { LambdaInvoke } from 'aws-cdk-lib/aws-scheduler-targets';
import { CfnSecret, Secret } from 'aws-cdk-lib/aws-secretsmanager';
import type { Construct } from 'constructs';
import { COGNITO_PROBE_HANDLER } from './cognito-probe-handler.ts';
import {
  ADMIN_MIGRATE_FUNCTION_NAME,
  ADMIN_PASSWORD_SECRET_NAME,
  ANTHROPIC_API_KEY_SECRET_NAME,
  AVAILABILITY_ZONES,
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
  CONTEXT_SECRET_CURRENT,
  CONTEXT_SECRET_PREVIOUS,
  DATA_MCP_FUNCTION_NAME,
  DEMO_TENANT,
  type DemoCoordinates,
  demoHostName,
  demoUrl,
  loginPasswordSecretName,
  MIGRATE_FUNCTION_NAME,
  PRE_TOKEN_FUNCTION_NAME,
  REGION,
} from './names.ts';
import { PRE_TOKEN_HANDLER } from './pre-token-handler.ts';

/** LWA v1.1.0's arm64 layer in us-east-1 (the LWA README, Phase 4 plan P9). */
export const LWA_LAYER_ARN = 'arn:aws:lambda:us-east-1:753240598075:layer:LambdaAdapterLayerArm64:30';

/** The chat API's public path; LWA strips it before the app sees the request (Phase 4 plan P9). */
export const CHAT_API_PATH = '/api/chat';

/**
 * The CDK context flag that grants the chat service Bedrock (`cdk synth -c bedrockEnabled=true`); off by default, so a
 * deploy opens no paid Bedrock turns. The spend cap (#164) and login (#93) it first waited on are built; Bedrock on the
 * demo waits on AWS's verification of the account, and the demo runs on the Claude API (#272) (Phase 7 plan Q12).
 */
export const BEDROCK_ENABLED_CONTEXT = 'bedrockEnabled';

/** The secret source each function reads its secrets through (ADR 0089): the `SECRET_SOURCE` key. */
export const SECRET_SOURCE_KEY = 'aws-secrets-manager';

/** The parameter source the chat function reads its live settings through (ADR 0094): the `PARAMETER_SOURCE` key. */
export const PARAMETER_SOURCE_KEY = 'aws-ssm-parameter-store';

/**
 * The Parameter Store path of the chat function's live settings, such as `MODEL_CALLS_PER_DAY` (#164). The stack
 * grants the read under it and creates no parameter, so no deploy ever writes a value; an unset one is the code's default.
 */
export const CHAT_PARAMETER_PREFIX = '/capstone/demo/chat/';

/**
 * The registry key of the sign-in option the demo uses, in both the chat service (its `AUTH_MODE`) and the host (the
 * `kind` of the registry's `auth`, the `HostAuth` output): the stack is the deployment's composition, so it picks the
 * option once, here (Principle VII, spec 014 research R6).
 */
export const DEMO_AUTH_KIND = 'cognito';

/** The host page's path: its CloudFront behavior, and where sign-in returns to. */
export const HOST_PAGE_PATH = '/capstone';

/**
 * Where Managed Login returns after sign-in and sign-out. A fixed address on the demo domain, not the distribution's
 * generated name, so the user pool client never depends on the distribution, which depends on the chat function, which
 * reads the client: no CloudFormation cycle (ADR 0091).
 */
export function signInReturnUrl(zoneName: string): string {
  return `${demoUrl(zoneName)}${HOST_PAGE_PATH}`;
}

/** The access and ID tokens' lifetime (spec 014 T012); one constant Phase 3 may change. */
export const ACCESS_TOKEN_MINUTES = 60;

/**
 * The nightly reset's one attempt (ADR 0093), set on both retry layers: Scheduler's delivery to Lambda and Lambda's
 * own queue, since Scheduler invokes the function asynchronously and Lambda would otherwise retry a failed run twice
 * and keep a throttled one for up to 6 hours.
 */
export const DEMO_RESET_DELIVERY = { retryAttempts: 0, maxEventAgeMinutes: 30 };

// Each login's name without its tenant, which also names its password's secret (ADR 0070); typed out, since a tool
// project cannot import platform-shared-postgres's loginSuffix
const CHAT_WRITER_LOGIN = 'chat_wrtr_lgn';
const FIN_READER_LOGIN = 'fin_rdr_lgn';
const CHAT_FIN_ORCHESTRATOR_LOGIN = 'chat_fin_orc_lgn';

/**
 * The break-glass admin function's password settings and the secret each names (db-migrate `ADMIN_PASSWORD_SECRET` and
 * `LOGIN_PASSWORD_SECRETS`, typed out, since a tool cannot import an app): its commands connect as the admin and set
 * every tenant login's password, so it reads them all (ADR 0098).
 */
export const MIGRATE_ADMIN_SECRETS: Readonly<Record<string, string>> = {
  ADMIN_PASSWORD_SECRET: ADMIN_PASSWORD_SECRET_NAME,
  DB_MIGRATOR_PASSWORD_SECRET: loginPasswordSecretName('db_mgrtr_lgn'),
  AUDIT_READER_PASSWORD_SECRET: loginPasswordSecretName('audit_rdr_lgn'),
  CHAT_WRITER_PASSWORD_SECRET: loginPasswordSecretName(CHAT_WRITER_LOGIN),
  FIN_READER_PASSWORD_SECRET: loginPasswordSecretName(FIN_READER_LOGIN),
  FIN_WRITER_PASSWORD_SECRET: loginPasswordSecretName('fin_wrtr_lgn'),
  CHAT_FIN_ORCHESTRATOR_PASSWORD_SECRET: loginPasswordSecretName(CHAT_FIN_ORCHESTRATOR_LOGIN),
};

/**
 * The routine function's: `migrate` and `go-live` connect as the tenant's migrator, `seed` and `reset` as its fin
 * writer, and none reads the admin password, so the nightly reset and the deploy can never drop a database (ADR 0098).
 */
export const MIGRATE_ROUTINE_SECRETS: Readonly<Record<string, string>> = {
  DB_MIGRATOR_PASSWORD_SECRET: loginPasswordSecretName('db_mgrtr_lgn'),
  FIN_WRITER_PASSWORD_SECRET: loginPasswordSecretName('fin_wrtr_lgn'),
};

/** The chat service's secret settings (chat `config.ts`, the Claude API adapter) and the secret each names. */
export const CHAT_SECRETS: Readonly<Record<string, string>> = {
  CHAT_APP_PASSWORD_SECRET: loginPasswordSecretName(CHAT_WRITER_LOGIN),
  FIN_READER_PASSWORD_SECRET: loginPasswordSecretName(FIN_READER_LOGIN),
  // The unit of work's login (ADR 0070): POST /actions writes a Form's action only through it (#222 T041)
  CHAT_FIN_ORCHESTRATOR_PASSWORD_SECRET: loginPasswordSecretName(CHAT_FIN_ORCHESTRATOR_LOGIN),
  INTERNAL_CONTEXT_CURRENT_SECRET: CONTEXT_SECRET_CURRENT,
  ANTHROPIC_API_KEY_SECRET: ANTHROPIC_API_KEY_SECRET_NAME,
};

/** The data MCP service's secret settings (data-mcp `config.ts`) and the secret each names. */
export const DATA_MCP_SECRETS: Readonly<Record<string, string>> = {
  FIN_READER_PASSWORD_SECRET: loginPasswordSecretName(FIN_READER_LOGIN),
  INTERNAL_CONTEXT_CURRENT_SECRET: CONTEXT_SECRET_CURRENT,
  INTERNAL_CONTEXT_PREVIOUS_SECRET: CONTEXT_SECRET_PREVIOUS,
};

/**
 * The generated values: 32 letters and digits. No punctuation, so a password needs no escaping in a URL or in SQL,
 * and 32 ASCII characters meet the context key's 32-byte minimum (iam-data `MIN_SECRET_BYTES`).
 */
const GENERATED_VALUE = { passwordLength: 32, excludePunctuation: true };

/**
 * The demo stack's settings. The account, the zone and its domain come from the app, never from inside the stack, so
 * the stack is built in tests without touching the environment.
 */
export interface CapstoneDemoStackProps extends StackProps, Pick<DemoCoordinates, 'account' | 'zoneId' | 'zoneName'> {
  /** The migration job's build output (`main.js`, `lambda-handler.js`, `migrations/`). */
  readonly migrateCodeDir: string;
  /** The chat API's build output (`main.js`, `run.sh`). */
  readonly chatCodeDir: string;
  /** The data MCP service's build output (`main.js`, `run.sh`). */
  readonly dataMcpCodeDir: string;
}

// Rewrites /capstone and /capstone/<route> (no file extension) to the host page; files under /capstone pass through
const HOST_PAGE_REWRITE = `function handler(event) {
  var request = event.request;
  var name = request.uri.substring(request.uri.lastIndexOf('/') + 1);
  if (name.indexOf('.') === -1) request.uri = '/capstone/index.html';
  return request;
}`;

// Two years of logs, kept when the stack goes (Principle VI audit retention, contract AWS 1.1)
function functionLogGroup(scope: Construct, id: string, functionName: string): LogGroup {
  return new LogGroup(scope, id, {
    logGroupName: `/aws/lambda/${functionName}`,
    retention: RetentionDays.TWO_YEARS,
    removalPolicy: RemovalPolicy.RETAIN,
  });
}

function errorAlarm(scope: Construct, id: string, fn: LambdaFunction): Alarm {
  return new Alarm(scope, id, {
    metric: fn.metricErrors(),
    threshold: 1,
    evaluationPeriods: 1,
    treatMissingData: TreatMissingData.NOT_BREACHING,
  });
}

/**
 * The demo walking skeleton (spec 013 contract AWS 1.1; spec 012 Phase 7 plan P5): an IPv6-egress VPC with RDS
 * PostgreSQL 17, interface endpoints for Bedrock and X-Ray, the migration Lambda, the chat API Lambda behind
 * CloudFront, and the data MCP Lambda behind an AWS_IAM Function URL only chat may call, all three inside it; the web
 * bucket, served on the demo host name under the `AWS_DEMO_ZONE_NAME` zone with its own certificate; and Cognito
 * sign-in for the demo personas: Managed Login v2, password only, with a pre-token trigger that removes the
 * self-service scope (spec 014, ADR 0091).
 */
export class CapstoneDemoStack extends Stack {
  /**
   * The contract's two zones, so CDK never asks AWS which zones the account has: synth and the unit tests run
   * without credentials (Phase 4 plan P10; the CDK guide: override availabilityZones to name the zones).
   */
  override get availabilityZones(): string[] {
    return [...AVAILABILITY_ZONES];
  }

  constructor(scope: Construct, id: string, props: CapstoneDemoStackProps) {
    super(scope, id, props);

    // No NAT gateway (the cost ceiling): egress subnets reach AWS's dual-stack endpoints over IPv6 only
    const vpc = new Vpc(this, 'Vpc', {
      ipProtocol: IpProtocol.DUAL_STACK,
      maxAzs: 2,
      natGateways: 0,
      // No public subnet, so no internet gateway: the egress-only gateway is the only way out
      createInternetGateway: false,
      subnetConfiguration: [
        { name: 'egress', subnetType: SubnetType.PRIVATE_WITH_EGRESS, cidrMask: 24 },
        { name: 'db', subnetType: SubnetType.PRIVATE_ISOLATED, cidrMask: 24 },
      ],
    });

    // The default outbound rule covers IPv4 only; this function's only route out is IPv6
    const migrateSecurityGroup = new SecurityGroup(this, 'MigrateSecurityGroup', {
      vpc,
      description: 'capstone demo migration Lambda',
      allowAllOutbound: true,
      allowAllIpv6Outbound: true,
    });
    // The two services' own groups, IPv4 out to the endpoints below and IPv6 out to Secrets Manager's dual-stack
    // endpoint (and, for chat, the Claude API)
    const chatSecurityGroup = new SecurityGroup(this, 'ChatSecurityGroup', {
      vpc,
      description: 'capstone demo chat API Lambda',
      allowAllOutbound: true,
      allowAllIpv6Outbound: true,
    });
    const dataMcpSecurityGroup = new SecurityGroup(this, 'DataMcpSecurityGroup', {
      vpc,
      description: 'capstone demo data MCP Lambda',
      allowAllOutbound: true,
      allowAllIpv6Outbound: true,
    });
    const databaseSecurityGroup = new SecurityGroup(this, 'DatabaseSecurityGroup', {
      vpc,
      description: 'capstone demo PostgreSQL, reached only by the demo Lambdas',
      allowAllOutbound: false,
    });
    databaseSecurityGroup.addIngressRule(migrateSecurityGroup, Port.tcp(5432), 'PostgreSQL from the migration Lambda');
    databaseSecurityGroup.addIngressRule(chatSecurityGroup, Port.tcp(5432), 'PostgreSQL from the chat API Lambda');
    databaseSecurityGroup.addIngressRule(dataMcpSecurityGroup, Port.tcp(5432), 'PostgreSQL from the data MCP Lambda');

    // Bedrock and X-Ray have no dual-stack address, and there is no NAT: interface endpoints with private DNS make their
    // usual names resolve inside the VPC, so the code keeps its endpoints. One zone keeps the hourly cost to two
    // endpoint-hours (Phase 7 plan P5 step 2); only the two service groups may reach them
    const endpointSecurityGroup = new SecurityGroup(this, 'EndpointSecurityGroup', {
      vpc,
      description: 'capstone demo interface endpoints for Bedrock and X-Ray',
      allowAllOutbound: false,
    });
    endpointSecurityGroup.addIngressRule(chatSecurityGroup, Port.tcp(443), 'HTTPS from the chat API Lambda');
    endpointSecurityGroup.addIngressRule(dataMcpSecurityGroup, Port.tcp(443), 'HTTPS from the data MCP Lambda');
    const endpointSubnets = { subnetType: SubnetType.PRIVATE_WITH_EGRESS, availabilityZones: [...AVAILABILITY_ZONES.slice(0, 1)] };
    const endpoint = { privateDnsEnabled: true, subnets: endpointSubnets, securityGroups: [endpointSecurityGroup], open: false };
    vpc.addInterfaceEndpoint('BedrockRuntimeEndpoint', { ...endpoint, service: InterfaceVpcEndpointAwsService.BEDROCK_RUNTIME });
    vpc.addInterfaceEndpoint('XrayEndpoint', { ...endpoint, service: InterfaceVpcEndpointAwsService.XRAY });

    // Every secret the functions read, by name: generated once by Secrets Manager and kept when the stack goes, like
    // the database they open (ADR 0089). The Claude API key is created empty; the owner pastes it in the console
    const secrets = new Map<string, Secret>();
    for (const secretName of new Set([...Object.values(MIGRATE_ADMIN_SECRETS), CONTEXT_SECRET_CURRENT, CONTEXT_SECRET_PREVIOUS])) {
      const description = 'capstone demo, generated by Secrets Manager';
      secrets.set(secretName, new Secret(this, `Secret-${secretName}`, { secretName, description, generateSecretString: GENERATED_VALUE, removalPolicy: RemovalPolicy.RETAIN }));
    }
    const claudeKey = new Secret(this, `Secret-${ANTHROPIC_API_KEY_SECRET_NAME}`, {
      secretName: ANTHROPIC_API_KEY_SECRET_NAME,
      description: 'capstone demo Claude API key, pasted by the owner in the console',
      removalPolicy: RemovalPolicy.RETAIN,
    });
    // CDK generates a value when none is given; without GenerateSecretString the secret is created empty, so no later
    // deploy can replace the key the owner pasted (AWS::SecretsManager::Secret, GenerateSecretString)
    if (claudeKey.node.defaultChild instanceof CfnSecret) {claudeKey.node.defaultChild.addPropertyDeletionOverride('GenerateSecretString');}
    secrets.set(ANTHROPIC_API_KEY_SECRET_NAME, claudeKey);
    const adminPassword = secrets.get(ADMIN_PASSWORD_SECRET_NAME);
    if (adminPassword === undefined) {throw new Error(`no secret is declared for ${ADMIN_PASSWORD_SECRET_NAME}`);}
    // A function's secret settings: each named secret's read granted to that function alone, and the source that reads them
    const readSecrets = (fn: LambdaFunction, settings: Readonly<Record<string, string>>): void => {
      for (const secretName of new Set(Object.values(settings))) {
        const secret = secrets.get(secretName);
        if (secret === undefined) {throw new Error(`no secret is declared for ${secretName}`);}
        secret.grantRead(fn);
      }
      fn.addEnvironment('SECRET_SOURCE', SECRET_SOURCE_KEY);
      for (const [setting, secretName] of Object.entries(settings)) {fn.addEnvironment(setting, secretName);}
    };

    // TLS only, and no statement that sets a password reaches a log or pg_stat_statements (critique R2-C27). pgAudit's
    // ddl class logs every DROP DATABASE and leaves out its role class, where CREATE ROLE and ALTER ROLE ... PASSWORD
    // fall, so R2-C27 holds (ADR 0098). The preload list keeps RDS's own postgres17 default (pg_stat_statements,
    // pg_tle) and adds pgaudit; it is static, so the deploy that changes it may reboot the database
    const engine = DatabaseInstanceEngine.postgres({ version: PostgresEngineVersion.VER_17 });
    const parameterGroup = new ParameterGroup(this, 'DatabaseParameters', {
      engine,
      parameters: {
        'rds.force_ssl': '1',
        log_statement: 'none',
        'pg_stat_statements.track_utility': '0',
        log_min_error_statement: 'panic',
        shared_preload_libraries: 'pg_stat_statements,pg_tle,pgaudit',
        'pgaudit.log': 'ddl',
      },
    });
    const database = new DatabaseInstance(this, 'Database', {
      engine,
      instanceType: InstanceType.of(InstanceClass.T4G, InstanceSize.MICRO),
      vpc,
      vpcSubnets: { subnetType: SubnetType.PRIVATE_ISOLATED },
      securityGroups: [databaseSecurityGroup],
      multiAz: false,
      allocatedStorage: 20,
      storageType: StorageType.GP3,
      storageEncrypted: true,
      publiclyAccessible: false,
      deletionProtection: true,
      removalPolicy: RemovalPolicy.RETAIN,
      backupRetention: Duration.days(7),
      // A plain-text secret, resolved by CloudFormation at deploy (a dynamic reference, never a value in the template).
      // Not fromGeneratedSecret: that secret holds JSON, and the secret source returns a secret's whole text (ADR 0089)
      credentials: Credentials.fromPassword('postgres', adminPassword.secretValue),
      databaseName: 'postgres',
      parameterGroup,
      // pgAudit's lines reach CloudWatch Logs (ADR 0098). No cloudwatchLogsRetention: CDK sets it through a helper
      // function whose own logs would have no retention, against critique R3-C17; the owner sets the two years once
      cloudwatchLogsExports: ['postgresql'],
    });

    // Daily backups that no one, the root user included, can delete or shorten once the lock's 3-day grace ends: a
    // Compliance-mode vault lock (ADR 0098). Each is kept 7 days, the lock's least, and fits in RDS's free backup
    // allowance. The vault is kept when the stack goes, and cannot be deleted while it holds a backup
    const backupVault = new BackupVault(this, 'DatabaseBackupVault', {
      backupVaultName: BACKUP_VAULT_NAME,
      removalPolicy: RemovalPolicy.RETAIN,
      lockConfiguration: { minRetention: Duration.days(7), maxRetention: Duration.days(14), changeableFor: Duration.days(3) },
    });
    const backupPlan = new BackupPlan(this, 'DatabaseBackupPlan', {
      backupVault,
      backupPlanRules: [
        new BackupPlanRule({ ruleName: 'Daily', scheduleExpression: EventsSchedule.cron({ minute: '0', hour: '5' }), deleteAfter: Duration.days(7) }),
      ],
    });
    backupPlan.addSelection('DatabaseSelection', { resources: [BackupResource.fromRdsDatabaseInstance(database)] });

    // Both services connect to the demo tenant's database with TLS; each puts its own login's name in the URL
    // (platform-shared-postgres tenantLoginUrl), and the passwords come from the secret source. The routine migration
    // function does the same
    const databaseUrl = `postgres://${database.dbInstanceEndpointAddress}:5432/${DEMO_TENANT}?sslmode=verify-full&sslrootcert=/var/runtime/ca-cert.pem`;

    // The migration job's two functions, from one build (ADR 0098). Each runs only the commands that read its URL:
    // the routine one (the nightly reset and the deploy call it) holds no admin URL or password; the break-glass admin
    // one is run only by the owner (`invoke-migrate --admin`). They share the security group and subnets, so the admin
    // function uses the network interface the nightly reset keeps in use
    interface MigrationFunction {
      readonly id: string;
      readonly logGroupId: string;
      readonly functionName: string;
      readonly handler: string;
      readonly environment: Record<string, string>;
    }
    const migrationFunction = ({ id, logGroupId, functionName, handler, environment }: MigrationFunction) =>
      new LambdaFunction(this, id, {
        functionName,
        runtime: Runtime.NODEJS_22_X,
        architecture: Architecture.ARM_64,
        code: Code.fromAsset(props.migrateCodeDir),
        // Its own entry beside main.js, so loading it never runs the CLI (Phase 4 plan P6)
        handler: `lambda-handler.${handler}`,
        timeout: Duration.seconds(120),
        memorySize: 512,
        tracing: Tracing.ACTIVE,
        vpc,
        vpcSubnets: { subnetType: SubnetType.PRIVATE_WITH_EGRESS },
        securityGroups: [migrateSecurityGroup],
        ipv6AllowedForDualStack: true,
        logGroup: functionLogGroup(this, logGroupId, functionName),
        // The settings the job's config.ts reads (Phase 4 plan P5). No traces endpoint: X-Ray has no dual-stack
        // address, so the job's spans are made but not sent (Phase 4 plan P4, option a)
        environment: { ...environment, LOG_LEVEL: 'info' },
      });
    const migrate = migrationFunction({
      id: 'CapstoneMigrateLambda',
      logGroupId: 'MigrateLogGroup',
      functionName: MIGRATE_FUNCTION_NAME,
      handler: 'routineHandler',
      environment: { DATABASE_URL: databaseUrl },
    });
    readSecrets(migrate, MIGRATE_ROUTINE_SECRETS);
    const dbAdmin = migrationFunction({
      id: 'CapstoneDbAdminLambda',
      logGroupId: 'DbAdminLogGroup',
      functionName: ADMIN_MIGRATE_FUNCTION_NAME,
      handler: 'adminHandler',
      environment: {
        ADMIN_DATABASE_URL: `postgres://postgres@${database.dbInstanceEndpointAddress}:5432/postgres?sslmode=verify-full&sslrootcert=/var/runtime/ca-cert.pem`,
      },
    });
    readSecrets(dbAdmin, MIGRATE_ADMIN_SECRETS);
    const tracesEndpoint = `https://xray.${REGION}.amazonaws.com/v1/traces`;
    // LWA starts each server through run.sh and owns AWS_LAMBDA_EXEC_WRAPPER (Phase 4 plan P9)
    const webAdapter = LayerVersion.fromLayerVersionArn(this, 'WebAdapterLayer', LWA_LAYER_ARN);
    const webAdapterSettings = {
      AWS_LAMBDA_EXEC_WRAPPER: '/opt/bootstrap',
      PORT: '3000',
      AWS_LWA_PORT: '3000',
      AWS_LWA_READINESS_CHECK_PATH: '/health',
    };

    const dataMcp = new LambdaFunction(this, 'CapstoneDataMcpLambda', {
      functionName: DATA_MCP_FUNCTION_NAME,
      runtime: Runtime.NODEJS_22_X,
      architecture: Architecture.ARM_64,
      code: Code.fromAsset(props.dataMcpCodeDir),
      handler: 'run.sh',
      layers: [webAdapter],
      // One MCP request is one database read; the chat service waits on it within its own turn deadline
      timeout: Duration.seconds(30),
      memorySize: 512,
      tracing: Tracing.ACTIVE,
      vpc,
      vpcSubnets: { subnetType: SubnetType.PRIVATE_WITH_EGRESS },
      securityGroups: [dataMcpSecurityGroup],
      ipv6AllowedForDualStack: true,
      logGroup: functionLogGroup(this, 'DataMcpLogGroup', DATA_MCP_FUNCTION_NAME),
      // No base path to remove: the Function URL passes /mcp as the service routes it
      environment: {
        ...webAdapterSettings,
        OTEL_EXPORTER_OTLP_TRACES_ENDPOINT: tracesEndpoint,
        DATABASE_URL: databaseUrl,
      },
    });
    readSecrets(dataMcp, DATA_MCP_SECRETS);
    // Only callers with an IAM grant reach it: the chat service, below (Phase 7 plan P5 step 2)
    const dataMcpUrl = dataMcp.addFunctionUrl({ authType: FunctionUrlAuthType.AWS_IAM, invokeMode: InvokeMode.BUFFERED });

    // Sign-in for the demo personas only (ADR 0091): no self sign-up, no self-service recovery (admin_only), and password
    // as the only first factor, so choice-based sign-in offers one choice. The plan is pinned, since the V2_0 trigger
    // below needs Essentials or Plus. signInAliases keeps the live value: without username, CDK makes email the
    // username, and the Cognito username must stay the persona's login (spec 014 plan Risk R4)
    const userPool = new UserPool(this, 'UserPool', {
      userPoolName: 'capstone-demo-users',
      selfSignUpEnabled: false,
      signInAliases: { username: true, email: true },
      featurePlan: FeaturePlan.ESSENTIALS,
      accountRecovery: AccountRecovery.NONE,
      signInPolicy: { allowedFirstAuthFactors: { password: true } },
      removalPolicy: RemovalPolicy.RETAIN,
    });
    // Tokens from SDK sign-in (InitiateAuth) always carry aws.cognito.signin.user.admin, which lets a user change their
    // own password or attributes; this trigger removes it from every access token. If it fails, Cognito issues no
    // token (fail closed), and its error alarm says so
    const preToken = new LambdaFunction(this, 'CognitoPreTokenLambda', {
      functionName: PRE_TOKEN_FUNCTION_NAME,
      runtime: Runtime.NODEJS_22_X,
      architecture: Architecture.ARM_64,
      code: Code.fromInline(PRE_TOKEN_HANDLER),
      handler: 'index.handler',
      timeout: Duration.seconds(5),
      memorySize: 128,
      logGroup: functionLogGroup(this, 'PreTokenLogGroup', PRE_TOKEN_FUNCTION_NAME),
    });
    userPool.addTrigger(UserPoolOperation.PRE_TOKEN_GENERATION_CONFIG, preToken, LambdaVersion.V2_0);
    const returnUrl = signInReturnUrl(props.zoneName);
    // Choice-based sign-in (ALLOW_USER_AUTH) and refresh; the code flow with PKCE, scope openid only, back to the host page
    const userPoolClient = userPool.addClient('WebClient', {
      userPoolClientName: 'capstone-demo-web-client',
      generateSecret: false,
      authFlows: { user: true },
      oAuth: {
        flows: { authorizationCodeGrant: true },
        scopes: [OAuthScope.OPENID],
        callbackUrls: [returnUrl],
        logoutUrls: [returnUrl],
      },
      preventUserExistenceErrors: true,
      accessTokenValidity: Duration.minutes(ACCESS_TOKEN_MINUTES),
      idTokenValidity: Duration.minutes(ACCESS_TOKEN_MINUTES),
    });
    // Managed Login v2 on Cognito's prefix domain: the same price as a custom auth domain, with no second certificate
    // and no apex record to build (ADR 0091)
    const domain = userPool.addDomain('ManagedLoginDomain', {
      cognitoDomain: { domainPrefix: COGNITO_DOMAIN_PREFIX },
      managedLoginVersion: ManagedLoginVersion.NEWER_MANAGED_LOGIN,
    });
    // v2 serves an app client only once it has a branding style; Cognito's own look. Created after the v2 domain, for
    // order only
    const branding = new CfnManagedLoginBranding(this, 'ManagedLoginBranding', {
      userPoolId: userPool.userPoolId,
      clientId: userPoolClient.userPoolClientId,
      useCognitoProvidedValues: true,
    });
    branding.node.addDependency(domain);

    const chat = new LambdaFunction(this, 'CapstoneChatLambda', {
      functionName: CHAT_FUNCTION_NAME,
      runtime: Runtime.NODEJS_22_X,
      architecture: Architecture.ARM_64,
      code: Code.fromAsset(props.chatCodeDir),
      handler: 'run.sh',
      layers: [webAdapter],
      // Past the turn's own deadline (MODEL_TIMEOUT_MS, 120 s), so the service ends a slow turn and records it, not Lambda;
      // CloudFront's wait between bytes is not the limit, since the stream pings every 15 s
      timeout: Duration.seconds(150),
      memorySize: 512,
      tracing: Tracing.ACTIVE,
      vpc,
      vpcSubnets: { subnetType: SubnetType.PRIVATE_WITH_EGRESS },
      securityGroups: [chatSecurityGroup],
      ipv6AllowedForDualStack: true,
      logGroup: functionLogGroup(this, 'ChatLogGroup', CHAT_FUNCTION_NAME),
      environment: {
        ...webAdapterSettings,
        AWS_LWA_INVOKE_MODE: 'response_stream',
        AWS_LWA_REMOVE_BASE_PATH: CHAT_API_PATH,
        OTEL_EXPORTER_OTLP_TRACES_ENDPOINT: tracesEndpoint,
        DATABASE_URL: databaseUrl,
        DATA_MCP_URL: `${dataMcpUrl.url}mcp`,
        DATA_MCP_AUTH: 'aws_iam',
        // The Claude API while Bedrock's quotas are zero (#272); the key's secret is in CHAT_SECRETS
        AI_PROVIDER: CHAT_AI_PROVIDER,
        AI_MODEL: CHAT_AI_MODEL,
        MODEL_TIMEOUT_MS: '120000',
        // Live settings, read on each use from Parameter Store over its dual-stack endpoint (ADR 0094)
        PARAMETER_SOURCE: PARAMETER_SOURCE_KEY,
        PARAMETER_PREFIX: CHAT_PARAMETER_PREFIX,
        // The sign-in option and its settings (spec 014 research.md); the chat code reads them from Phase 3
        AUTH_MODE: DEMO_AUTH_KIND,
        COGNITO_USER_POOL_ID: userPool.userPoolId,
        COGNITO_CLIENT_ID: userPoolClient.userPoolClientId,
        COGNITO_REGION: REGION,
        COGNITO_DOMAIN: domain.baseUrl(),
        COGNITO_REDIRECT_URI: returnUrl,
      },
    });
    readSecrets(chat, CHAT_SECRETS);
    // CloudFront signs requests to it with OAC; nothing else can call it (contract AWS 1.1, C2)
    const chatUrl = chat.addFunctionUrl({ authType: FunctionUrlAuthType.AWS_IAM, invokeMode: InvokeMode.RESPONSE_STREAM });

    // The owner's check (spec 014 T008a) that Managed Login's token endpoint, the signing keys' host and Secrets Manager
    // answer from the chat function's subnets over the VPC's IPv6 egress. Its own group, with the chat group's way out
    // and no way in, so it gets none of chat's ways into the database and the endpoints; no secret and no grant. It
    // stays as a diagnostic for later VPC changes; idle, it costs nothing
    const probeSecurityGroup = new SecurityGroup(this, 'ProbeSecurityGroup', {
      vpc,
      description: 'capstone demo Cognito egress probe Lambda',
      allowAllOutbound: true,
      allowAllIpv6Outbound: true,
    });
    new LambdaFunction(this, 'CognitoProbeLambda', {
      functionName: COGNITO_PROBE_FUNCTION_NAME,
      runtime: Runtime.NODEJS_22_X,
      architecture: Architecture.ARM_64,
      code: Code.fromInline(COGNITO_PROBE_HANDLER),
      handler: 'index.handler',
      // Three requests at most 5 s each, after their DNS lookups
      timeout: Duration.seconds(30),
      memorySize: 128,
      vpc,
      vpcSubnets: { subnetType: SubnetType.PRIVATE_WITH_EGRESS },
      securityGroups: [probeSecurityGroup],
      ipv6AllowedForDualStack: true,
      logGroup: functionLogGroup(this, 'CognitoProbeLogGroup', COGNITO_PROBE_FUNCTION_NAME),
      environment: {
        // Any status from the token endpoint proves it answers; an empty POST gets a 4xx
        PROBE_TARGETS: this.toJsonString([
          { method: 'POST', url: `${domain.baseUrl()}/oauth2/token` },
          { method: 'GET', url: `https://cognito-idp.${REGION}.amazonaws.com/${userPool.userPoolId}/.well-known/jwks.json` },
          { method: 'GET', url: `https://secretsmanager.${REGION}.amazonaws.com/` },
        ]),
      },
    });

    // lambda:InvokeFunctionUrl and lambda:InvokeFunction, with the Function URL conditions (research-t032a section 5)
    dataMcpUrl.grantInvokeUrl(chat);
    // Its own live settings only: in a parameter's ARN, the path's leading slash follows `parameter` directly
    chat.addToRolePolicy(
      new PolicyStatement({ actions: ['ssm:GetParameter'], resources: [`arn:aws:ssm:${REGION}:${props.account}:parameter${CHAT_PARAMETER_PREFIX}*`] }),
    );
    // Off until the spend cap and login land (Q12): without the grant the service still starts, and a turn fails at
    // its first model call
    const bedrockEnabled: unknown = this.node.tryGetContext(BEDROCK_ENABLED_CONTEXT);
    if (bedrockEnabled === true || bedrockEnabled === 'true') {
      chat.addToRolePolicy(
        new PolicyStatement({
          actions: ['bedrock:InvokeModel'],
          resources: [
            `arn:aws:bedrock:${REGION}:${props.account}:inference-profile/${BEDROCK_MODEL_ID}`,
            ...BEDROCK_PROFILE_REGIONS.map((region) => `arn:aws:bedrock:${region}::foundation-model/${BEDROCK_FOUNDATION_MODEL_ID}`),
          ],
        }),
      );
    }

    errorAlarm(this, 'MigrateErrorsAlarm', migrate);
    errorAlarm(this, 'DbAdminErrorsAlarm', dbAdmin);
    errorAlarm(this, 'ChatErrorsAlarm', chat);
    errorAlarm(this, 'DataMcpErrorsAlarm', dataMcp);
    errorAlarm(this, 'PreTokenErrorsAlarm', preToken);

    // The nightly demo data reset (ADR 0093). The seed dates its rows by the UTC day, and 04:00 in New York is the
    // same calendar day in UTC all year, outside the 01:00-03:00 daylight-saving change. One attempt, dropped after
    // 30 minutes: two resets at once could each add the sample set, since `reset` takes no lock (#356); a failed night
    // trips MigrateErrorsAlarm and the next night's run puts the data back. Lambda's own async settings apply only to
    // asynchronous calls, so `invoke-migrate` (RequestResponse) is unaffected
    const resetDelivery = {
      retryAttempts: DEMO_RESET_DELIVERY.retryAttempts,
      maxEventAge: Duration.minutes(DEMO_RESET_DELIVERY.maxEventAgeMinutes),
    };
    migrate.configureAsyncInvoke(resetDelivery);
    new Schedule(this, 'DemoResetSchedule', {
      description: 'capstone demo data reset, daily at 04:00 New York time',
      schedule: ScheduleExpression.cron({ minute: '0', hour: '4', timeZone: TimeZone.AMERICA_NEW_YORK }),
      timeWindow: TimeWindow.off(),
      target: new LambdaInvoke(migrate, {
        input: ScheduleTargetInput.fromObject({ command: 'reset', tenant: DEMO_TENANT }),
        ...resetDelivery,
      }),
    });

    const bucket = new Bucket(this, 'CdnBucket', {
      bucketName: cdnBucketName(props.account),
      blockPublicAccess: BlockPublicAccess.BLOCK_ALL,
      encryption: BucketEncryption.S3_MANAGED,
      enforceSSL: true,
    });
    const s3Origin = S3BucketOrigin.withOriginAccessControl(bucket);
    const hostPageRewrite = new CloudFrontFunction(this, 'HostPageRewrite', {
      code: FunctionCode.fromInline(HOST_PAGE_REWRITE),
      runtime: FunctionRuntime.JS_2_0,
      comment: 'capstone host page for client-side routes',
    });
    // The zone is looked up by its id and name, never created or looked up through AWS; the certificate is in
    // us-east-1, where CloudFront needs it, and validated by a record CloudFormation adds to that zone
    const zone = HostedZone.fromHostedZoneAttributes(this, 'DemoZone', { hostedZoneId: props.zoneId, zoneName: props.zoneName });
    const hostName = demoHostName(props.zoneName);
    const certificate = new Certificate(this, 'DemoCertificate', { domainName: hostName, validation: CertificateValidation.fromDns(zone) });
    const distribution = new Distribution(this, 'Distribution', {
      comment: 'capstone demo web apps and chat API',
      // SNI, the default: no dedicated-IP charge
      domainNames: [hostName],
      certificate,
      defaultBehavior: {
        origin: s3Origin,
        cachePolicy: CachePolicy.CACHING_OPTIMIZED,
        viewerProtocolPolicy: ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
      },
      additionalBehaviors: {
        [`${HOST_PAGE_PATH}*`]: {
          origin: s3Origin,
          cachePolicy: CachePolicy.CACHING_OPTIMIZED,
          viewerProtocolPolicy: ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
          functionAssociations: [{ function: hostPageRewrite, eventType: FunctionEventType.VIEWER_REQUEST }],
        },
        [`${CHAT_API_PATH}/*`]: {
          origin: FunctionUrlOrigin.withOriginAccessControl(chatUrl),
          cachePolicy: CachePolicy.CACHING_DISABLED,
          originRequestPolicy: OriginRequestPolicy.ALL_VIEWER_EXCEPT_HOST_HEADER,
          allowedMethods: AllowedMethods.ALLOW_ALL,
          viewerProtocolPolicy: ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
        },
      },
    });
    // The demo name, IPv4 and IPv6, aliased to the distribution (no charge for alias queries to CloudFront)
    const aliasTarget = RecordTarget.fromAlias(new CloudFrontTarget(distribution));
    new ARecord(this, 'DemoAliasRecord', { zone, recordName: hostName, target: aliasTarget });
    new AaaaRecord(this, 'DemoAliasRecordIpv6', { zone, recordName: hostName, target: aliasTarget });

    // The public address: deploy.yml's release and smoke steps and tools-deploy read it
    new CfnOutput(this, 'CloudFrontUrl', { value: demoUrl(props.zoneName) });
    new CfnOutput(this, 'DistributionId', { value: distribution.distributionId });
    new CfnOutput(this, 'CdnBucketName', { value: bucket.bucketName });
    new CfnOutput(this, 'MigrateFunctionName', { value: migrate.functionName });
    new CfnOutput(this, 'DbAdminFunctionName', { value: dbAdmin.functionName });
    new CfnOutput(this, 'BackupVaultName', { value: backupVault.backupVaultName });
    new CfnOutput(this, 'ChatFunctionName', { value: chat.functionName });
    new CfnOutput(this, 'DataMcpFunctionName', { value: dataMcp.functionName });
    new CfnOutput(this, 'CognitoUserPoolId', { value: userPool.userPoolId });
    new CfnOutput(this, 'CognitoUserPoolClientId', { value: userPoolClient.userPoolClientId });
    new CfnOutput(this, 'CognitoUserPoolDomain', { value: domain.baseUrl() });
    // The registry's auth value, which release-s3 copies into registry.json (spec 014 T014); only the host's cognito
    // option reads its settings (contracts/auth-and-api.md)
    new CfnOutput(this, 'HostAuth', {
      value: this.toJsonString({
        kind: DEMO_AUTH_KIND,
        settings: {
          domain: domain.baseUrl(),
          clientId: userPoolClient.userPoolClientId,
          redirectUri: returnUrl,
          logoutUri: returnUrl,
        },
      }),
    });
  }
}
