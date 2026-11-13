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
import { InstanceClass, InstanceSize, InstanceType, IpProtocol, Port, SecurityGroup, SubnetType, Vpc } from 'aws-cdk-lib/aws-ec2';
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
import { ACCOUNT, AVAILABILITY_ZONES, CDN_BUCKET_NAME, CHAT_FUNCTION_NAME, MIGRATE_FUNCTION_NAME, REGION, SECRETS_PREFIX } from './names.ts';

/** LWA v1.1.0's arm64 layer in us-east-1 (the LWA README, Phase 4 plan P9). */
export const LWA_LAYER_ARN = 'arn:aws:lambda:us-east-1:753240598075:layer:LambdaAdapterLayerArm64:30';

/** The chat API's public path; LWA strips it before the app sees the request (Phase 4 plan P9). */
export const CHAT_API_PATH = '/api/chat';

export interface CapstoneDemoStackProps extends StackProps {
  /** The migration job's build output (`main.js`, `lambda-handler.js`, `migrations/`). */
  readonly migrateCodeDir: string;
  /** The chat API's build output (`main.js`, `run.sh`). */
  readonly chatCodeDir: string;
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
 * The demo walking skeleton (spec 013 contract AWS 1.1): an IPv6-egress VPC with RDS PostgreSQL 17, the migration
 * Lambda inside it, the chat API Lambda outside it behind CloudFront, the web bucket, and a Cognito pool for later.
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
    const databaseSecurityGroup = new SecurityGroup(this, 'DatabaseSecurityGroup', {
      vpc,
      description: 'capstone demo PostgreSQL, reached only by the migration Lambda',
      allowAllOutbound: false,
    });
    databaseSecurityGroup.addIngressRule(migrateSecurityGroup, Port.tcp(5432), 'PostgreSQL from the migration Lambda');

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

    const chat = new LambdaFunction(this, 'CapstoneChatLambda', {
      functionName: CHAT_FUNCTION_NAME,
      runtime: Runtime.NODEJS_22_X,
      architecture: Architecture.ARM_64,
      code: Code.fromAsset(props.chatCodeDir),
      // LWA starts the server through run.sh and owns AWS_LAMBDA_EXEC_WRAPPER (Phase 4 plan P9)
      handler: 'run.sh',
      layers: [LayerVersion.fromLayerVersionArn(this, 'WebAdapterLayer', LWA_LAYER_ARN)],
      timeout: Duration.seconds(60),
      memorySize: 512,
      tracing: Tracing.ACTIVE,
      logGroup: functionLogGroup(this, 'ChatLogGroup', CHAT_FUNCTION_NAME),
      environment: {
        AWS_LAMBDA_EXEC_WRAPPER: '/opt/bootstrap',
        PORT: '3000',
        AWS_LWA_PORT: '3000',
        AWS_LWA_INVOKE_MODE: 'response_stream',
        AWS_LWA_READINESS_CHECK_PATH: '/health',
        AWS_LWA_REMOVE_BASE_PATH: CHAT_API_PATH,
        OTEL_EXPORTER_OTLP_TRACES_ENDPOINT: `https://xray.${REGION}.amazonaws.com/v1/traces`,
        // Workaround: config.ts requires both, and in spec 013 the function serves only /health and POST /traces,
        // which use neither; spec 012 sets the real ones when /turns runs on AWS (Phase 4 plan P9)
        DATABASE_URL: 'postgres://unused@127.0.0.1:1/unused',
        OLLAMA_HOST: 'http://127.0.0.1:1',
      },
    });
    // CloudFront signs requests to it with OAC; nothing else can call it (contract AWS 1.1, C2)
    const chatUrl = chat.addFunctionUrl({ authType: FunctionUrlAuthType.AWS_IAM, invokeMode: InvokeMode.RESPONSE_STREAM });

    errorAlarm(this, 'MigrateErrorsAlarm', migrate);
    errorAlarm(this, 'ChatErrorsAlarm', chat);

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
    new CfnOutput(this, 'CognitoUserPoolId', { value: userPool.userPoolId });
    new CfnOutput(this, 'CognitoUserPoolClientId', { value: userPoolClient.userPoolClientId });
  }
}
