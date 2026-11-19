import { CfnOutput, Duration, RemovalPolicy, SecretValue, Stack, type StackProps } from 'aws-cdk-lib';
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
import { OAuthScope, UserPool } from 'aws-cdk-lib/aws-cognito';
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
import { BlockPublicAccess, Bucket, BucketEncryption } from 'aws-cdk-lib/aws-s3';
import type { Construct } from 'constructs';
import {
  ACCOUNT,
  AVAILABILITY_ZONES,
  BEDROCK_FOUNDATION_MODEL_ID,
  BEDROCK_MODEL_ID,
  BEDROCK_PROFILE_REGIONS,
  CDN_BUCKET_NAME,
  CHAT_FUNCTION_NAME,
  CONTEXT_SECRET_CURRENT,
  CONTEXT_SECRET_PREVIOUS,
  DATA_MCP_FUNCTION_NAME,
  DEMO_TENANT,
  MIGRATE_FUNCTION_NAME,
  REGION,
  SECRETS_PREFIX,
} from './names.ts';

/** LWA v1.1.0's arm64 layer in us-east-1 (the LWA README, Phase 4 plan P9). */
export const LWA_LAYER_ARN = 'arn:aws:lambda:us-east-1:753240598075:layer:LambdaAdapterLayerArm64:30';

/** The chat API's public path; LWA strips it before the app sees the request (Phase 4 plan P9). */
export const CHAT_API_PATH = '/api/chat';

/**
 * The CDK context flag that grants the chat service Bedrock (`cdk synth -c bedrockEnabled=true`); off by default, so a
 * deploy does not open paid model turns to anyone before the spend cap (#164) and login (#93) land (Phase 7 plan Q12).
 */
export const BEDROCK_ENABLED_CONTEXT = 'bedrockEnabled';

/** Where the functions' secret files go at cold start: Lambda's only writable folder. */
const SECRETS_DIR = '/tmp/secrets';
const CONTEXT_CURRENT_FILE = `${SECRETS_DIR}/context/current`;
const CONTEXT_PREVIOUS_FILE = `${SECRETS_DIR}/context/previous`;
// Each login's name without its tenant, which also names its password's parameter and file (ADR 0070); typed out,
// since a tool project cannot import platform-shared-postgres's loginSuffix
const CHAT_WRITER_LOGIN = 'chat_wrtr_lgn';
const FIN_READER_LOGIN = 'fin_rdr_lgn';
const CHAT_FIN_ORCHESTRATOR_LOGIN = 'chat_fin_orc_lgn';
/** A tenant login's password parameter, by login suffix (ADR 0057 layout, as init-secrets puts it), and the file it becomes. */
const loginParameter = (suffix: string): string => `${SECRETS_PREFIX}/${DEMO_TENANT}/${suffix}`;
const loginFile = (suffix: string): string => `${SECRETS_DIR}/${DEMO_TENANT}/${suffix}`;
const parameterArn = (name: string): string => `arn:aws:ssm:${REGION}:${ACCOUNT}:parameter${name}`;

export interface CapstoneDemoStackProps extends StackProps {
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
 * bucket, and a Cognito pool for later.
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
    // The two services' own groups, IPv4 out to the endpoints below and IPv6 out to SSM's dual-stack endpoint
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

    // TLS only, and no statement that sets a password reaches a log or pg_stat_statements (critique R2-C27)
    const engine = DatabaseInstanceEngine.postgres({ version: PostgresEngineVersion.VER_17 });
    const parameterGroup = new ParameterGroup(this, 'DatabaseParameters', {
      engine,
      parameters: {
        'rds.force_ssl': '1',
        log_statement: 'none',
        'pg_stat_statements.track_utility': '0',
        log_min_error_statement: 'panic',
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
      // The owner puts the password in SSM first (tools-infra:init-secrets); CloudFormation resolves it at deploy
      credentials: Credentials.fromPassword('postgres', SecretValue.ssmSecure(`${SECRETS_PREFIX}/admin`)),
      databaseName: 'postgres',
      parameterGroup,
    });

    const migrate = new LambdaFunction(this, 'CapstoneMigrateLambda', {
      functionName: MIGRATE_FUNCTION_NAME,
      runtime: Runtime.NODEJS_22_X,
      architecture: Architecture.ARM_64,
      code: Code.fromAsset(props.migrateCodeDir),
      // Its own entry beside main.js, so loading it never runs the CLI (Phase 4 plan P6)
      handler: 'lambda-handler.handler',
      timeout: Duration.seconds(120),
      memorySize: 512,
      tracing: Tracing.ACTIVE,
      vpc,
      vpcSubnets: { subnetType: SubnetType.PRIVATE_WITH_EGRESS },
      securityGroups: [migrateSecurityGroup],
      ipv6AllowedForDualStack: true,
      logGroup: functionLogGroup(this, 'MigrateLogGroup', MIGRATE_FUNCTION_NAME),
      // The settings the job's config.ts reads (Phase 4 plan P5). No traces endpoint: X-Ray has no dual-stack
      // address, so the job's spans are made but not sent (Phase 4 plan P4, option a)
      environment: {
        ADMIN_DATABASE_URL: `postgres://postgres@${database.dbInstanceEndpointAddress}:5432/postgres?sslmode=verify-full&sslrootcert=/var/runtime/ca-cert.pem`,
        SSM_PARAMETER_PREFIX: SECRETS_PREFIX,
        LOG_LEVEL: 'info',
      },
    });
    // GetParametersByPath is authorized against the path itself as well as what is below it (critique R2-C31)
    migrate.addToRolePolicy(
      new PolicyStatement({
        actions: ['ssm:GetParameter', 'ssm:GetParameters', 'ssm:GetParametersByPath'],
        resources: [`arn:aws:ssm:${REGION}:${ACCOUNT}:parameter${SECRETS_PREFIX}`, `arn:aws:ssm:${REGION}:${ACCOUNT}:parameter${SECRETS_PREFIX}/*`],
      }),
    );

    // Both services connect to the demo tenant's database with TLS; each puts its own login's name in the URL
    // (platform-shared-postgres tenantLoginUrl), and the passwords come as files
    const databaseUrl = `postgres://${database.dbInstanceEndpointAddress}:5432/${DEMO_TENANT}?sslmode=verify-full&sslrootcert=/var/runtime/ca-cert.pem`;
    const tracesEndpoint = `https://xray.${REGION}.amazonaws.com/v1/traces`;
    // The parameters each function reads at cold start, and the file each becomes (platform-shared-postgres
    // materializeSsmFiles); each function's grant below names exactly these
    const chatSecrets: Record<string, string> = {
      [loginParameter(CHAT_WRITER_LOGIN)]: loginFile(CHAT_WRITER_LOGIN),
      [loginParameter(FIN_READER_LOGIN)]: loginFile(FIN_READER_LOGIN),
      [loginParameter(CHAT_FIN_ORCHESTRATOR_LOGIN)]: loginFile(CHAT_FIN_ORCHESTRATOR_LOGIN),
      [CONTEXT_SECRET_CURRENT]: CONTEXT_CURRENT_FILE,
    };
    const dataMcpSecrets: Record<string, string> = {
      [loginParameter(FIN_READER_LOGIN)]: loginFile(FIN_READER_LOGIN),
      [CONTEXT_SECRET_CURRENT]: CONTEXT_CURRENT_FILE,
      [CONTEXT_SECRET_PREVIOUS]: CONTEXT_PREVIOUS_FILE,
    };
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
        FIN_READER_PASSWORD_FILE: loginFile(FIN_READER_LOGIN),
        INTERNAL_CONTEXT_SECRET_FILE: CONTEXT_CURRENT_FILE,
        INTERNAL_CONTEXT_PREVIOUS_SECRET_FILE: CONTEXT_PREVIOUS_FILE,
        SSM_SECRET_FILES: JSON.stringify(dataMcpSecrets),
      },
    });
    // Only callers with an IAM grant reach it: the chat service, below (Phase 7 plan P5 step 2)
    const dataMcpUrl = dataMcp.addFunctionUrl({ authType: FunctionUrlAuthType.AWS_IAM, invokeMode: InvokeMode.BUFFERED });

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
        CHAT_APP_PASSWORD_FILE: loginFile(CHAT_WRITER_LOGIN),
        FIN_READER_PASSWORD_FILE: loginFile(FIN_READER_LOGIN),
        // The unit of work's login (ADR 0070): POST /actions writes a Form's action only through it (#222 T041)
        CHAT_FIN_ORCHESTRATOR_PASSWORD_FILE: loginFile(CHAT_FIN_ORCHESTRATOR_LOGIN),
        INTERNAL_CONTEXT_SECRET_FILE: CONTEXT_CURRENT_FILE,
        DATA_MCP_URL: `${dataMcpUrl.url}mcp`,
        DATA_MCP_AUTH: 'aws_iam',
        MODEL_PROVIDER: 'bedrock',
        BEDROCK_MODEL_ID,
        MODEL_TIMEOUT_MS: '120000',
        SSM_SECRET_FILES: JSON.stringify(chatSecrets),
      },
    });
    // CloudFront signs requests to it with OAC; nothing else can call it (contract AWS 1.1, C2)
    const chatUrl = chat.addFunctionUrl({ authType: FunctionUrlAuthType.AWS_IAM, invokeMode: InvokeMode.RESPONSE_STREAM });

    // lambda:InvokeFunctionUrl and lambda:InvokeFunction, with the Function URL conditions (research-t032a section 5)
    dataMcpUrl.grantInvokeUrl(chat);
    // Each function reads exactly its own parameters: no path grant, since GetParametersByPath is not authorized against
    // the parameters it returns, and the path also holds the admin and migrator passwords (Phase 7 plan P5 step 2)
    for (const [fn, secrets] of [
      [chat, chatSecrets],
      [dataMcp, dataMcpSecrets],
    ] satisfies [LambdaFunction, Record<string, string>][]) {
      fn.addToRolePolicy(new PolicyStatement({ actions: ['ssm:GetParameters'], resources: Object.keys(secrets).map(parameterArn) }));
    }
    // Off until the spend cap and login land (Q12): without the grant the service still starts, and a turn fails at
    // its first model call
    const bedrockEnabled: unknown = this.node.tryGetContext(BEDROCK_ENABLED_CONTEXT);
    if (bedrockEnabled === true || bedrockEnabled === 'true') {
      chat.addToRolePolicy(
        new PolicyStatement({
          actions: ['bedrock:InvokeModel'],
          resources: [
            `arn:aws:bedrock:${REGION}:${ACCOUNT}:inference-profile/${BEDROCK_MODEL_ID}`,
            ...BEDROCK_PROFILE_REGIONS.map((region) => `arn:aws:bedrock:${region}::foundation-model/${BEDROCK_FOUNDATION_MODEL_ID}`),
          ],
        }),
      );
    }

    errorAlarm(this, 'MigrateErrorsAlarm', migrate);
    errorAlarm(this, 'ChatErrorsAlarm', chat);
    errorAlarm(this, 'DataMcpErrorsAlarm', dataMcp);

    const bucket = new Bucket(this, 'CdnBucket', {
      bucketName: CDN_BUCKET_NAME,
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
    const distribution = new Distribution(this, 'Distribution', {
      comment: 'capstone demo web apps and chat API',
      defaultBehavior: {
        origin: s3Origin,
        cachePolicy: CachePolicy.CACHING_OPTIMIZED,
        viewerProtocolPolicy: ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
      },
      additionalBehaviors: {
        '/capstone*': {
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

    // Ready for the login that comes after spec 012: no self sign-up, code flow with PKCE
    const userPool = new UserPool(this, 'UserPool', {
      userPoolName: 'capstone-demo-users',
      selfSignUpEnabled: false,
      signInAliases: { username: true, email: true },
      removalPolicy: RemovalPolicy.RETAIN,
    });
    const userPoolClient = userPool.addClient('WebClient', {
      userPoolClientName: 'capstone-demo-web-client',
      generateSecret: false,
      oAuth: { flows: { authorizationCodeGrant: true }, scopes: [OAuthScope.OPENID, OAuthScope.EMAIL, OAuthScope.PROFILE] },
    });

    new CfnOutput(this, 'CloudFrontUrl', { value: `https://${distribution.distributionDomainName}` });
    new CfnOutput(this, 'DistributionId', { value: distribution.distributionId });
    new CfnOutput(this, 'CdnBucketName', { value: bucket.bucketName });
    new CfnOutput(this, 'MigrateFunctionName', { value: migrate.functionName });
    new CfnOutput(this, 'ChatFunctionName', { value: chat.functionName });
    new CfnOutput(this, 'DataMcpFunctionName', { value: dataMcp.functionName });
    new CfnOutput(this, 'CognitoUserPoolId', { value: userPool.userPoolId });
    new CfnOutput(this, 'CognitoUserPoolClientId', { value: userPoolClient.userPoolClientId });
  }
}
