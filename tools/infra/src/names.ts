// The demo environment's names (spec 013 contract AWS 1.1): one Region and the named resources the deploy role's
// policy and the deploy tools refer to by name. The account, the Route 53 zone and the demo domain are not in source:
// each command reads them from the environment (spec 015 contracts/infra-env-coordinates.md).

import { CLAUDE_HAIKU_5_5 } from '@jrb-capstone/ai-models';

export const REGION = 'us-east-1';
/** Two named zones, so synth needs no availability-zone lookup or credentials (Phase 4 plan P10). */
export const AVAILABILITY_ZONES: readonly string[] = ['us-east-1a', 'us-east-1b'];

export const OIDC_STACK_NAME = 'CapstoneGithubOidcStack';
export const DEMO_STACK_NAME = 'CapstoneDemoStack';

/** The web bucket's name: the account and Region keep it unique across AWS. */
export function cdnBucketName(account: string, region: string = REGION): string {
  return `capstone-demo-cdn-${account}-${region}`;
}
/** The routine migration function: the nightly reset and the deploy call it; it holds no admin secret (ADR 0098). */
export const MIGRATE_FUNCTION_NAME = 'capstone-demo-db-migrate';
/** The break-glass admin function: the commands that connect as the admin, run only by the owner (ADR 0098). */
export const ADMIN_MIGRATE_FUNCTION_NAME = 'capstone-demo-db-admin';
/** The database's daily backups, in a Compliance-mode locked vault (ADR 0098). */
export const BACKUP_VAULT_NAME = 'capstone-demo-rds-backups';
export const CHAT_FUNCTION_NAME = 'capstone-demo-chat-api';
export const DATA_MCP_FUNCTION_NAME = 'capstone-demo-data-mcp';
export const PRE_TOKEN_FUNCTION_NAME = 'capstone-demo-cognito-pre-token';
export const COGNITO_PROBE_FUNCTION_NAME = 'capstone-demo-cognito-probe';
/** The demo's public name, served by the CloudFront distribution with its own ACM certificate (ADR 0091). */
export function demoHostName(zoneName: string): string {
  return `demo.${zoneName}`;
}
export function demoUrl(zoneName: string): string {
  return `https://${demoHostName(zoneName)}`;
}

/**
 * Where a deployment goes, read from the environment so no source file names it, and the names built from that.
 * The Route 53 zone was made by hand on 2026-11-24, outside CDK, so it outlives the stack; the stack only looks it up
 * by its id and name, which needs no AWS call at synth.
 */
export interface DemoCoordinates {
  /** The AWS account, 12 digits (`AWS_DEMO_ACCOUNT_ID`). */
  readonly account: string;
  /** The Route 53 hosted zone's id (`AWS_DEMO_ZONE_ID`). */
  readonly zoneId: string;
  /** The zone's domain name, lowercase (`AWS_DEMO_ZONE_NAME`). */
  readonly zoneName: string;
  readonly hostName: string;
  readonly demoUrl: string;
  readonly cdnBucketName: string;
}

// One environment setting: its name, how its raw value is normalized, and what a valid value looks like, as a pattern
// and in words for the error
interface CoordinateSetting {
  readonly name: string;
  readonly normalize: (raw: string) => string;
  readonly pattern: RegExp;
  readonly expected: string;
}

const trimmed = (raw: string): string => raw.trim();

const ACCOUNT_ID: CoordinateSetting = { name: 'AWS_DEMO_ACCOUNT_ID', normalize: trimmed, pattern: /^\d{12}$/, expected: '12 digits' };
const ZONE_ID: CoordinateSetting = {
  name: 'AWS_DEMO_ZONE_ID',
  normalize: trimmed,
  pattern: /^Z[A-Z0-9]+$/,
  expected: 'Z followed by capital letters and digits',
};
// Lowercased: the stack builds the demo URL from it, and GitHub masks that URL in logs only when the stored value
// matches the printed one
const ZONE_NAME: CoordinateSetting = {
  name: 'AWS_DEMO_ZONE_NAME',
  normalize: (raw) => raw.trim().toLowerCase(),
  pattern: /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/,
  expected: 'a domain name such as example.test',
};

interface CheckedSetting {
  readonly value: string;
  /** What is wrong, naming the setting and its format; never the value, which has to stay out of every log. */
  readonly problem: string | undefined;
}

function checkSetting(setting: CoordinateSetting, env: NodeJS.ProcessEnv): CheckedSetting {
  const value = setting.normalize(env[setting.name] ?? '');
  if (value === '') {return { value, problem: `${setting.name} is not set (expected ${setting.expected})` };}
  if (!setting.pattern.test(value)) {return { value, problem: `${setting.name} is not valid (expected ${setting.expected})` };}
  return { value, problem: undefined };
}

// Every problem in one error, so one run names all the settings to fix
function failOnProblems(checked: readonly CheckedSetting[]): void {
  const problems = checked.flatMap((entry) => (entry.problem === undefined ? [] : [entry.problem]));
  if (problems.length > 0) {throw new Error(problems.join('\n'));}
}

/** The account alone, for the commands that need nothing else (`aws-check`, `verify-guardrails`, `bootstrap`). */
export function readAccountId(env: NodeJS.ProcessEnv = process.env): string {
  const account = checkSetting(ACCOUNT_ID, env);
  failOnProblems([account]);
  return account.value;
}

/** All three settings, for the CDK app and `check-env`. */
export function readDemoCoordinates(env: NodeJS.ProcessEnv = process.env): DemoCoordinates {
  const account = checkSetting(ACCOUNT_ID, env);
  const zoneId = checkSetting(ZONE_ID, env);
  const zoneName = checkSetting(ZONE_NAME, env);
  failOnProblems([account, zoneId, zoneName]);
  return {
    account: account.value,
    zoneId: zoneId.value,
    zoneName: zoneName.value,
    hostName: demoHostName(zoneName.value),
    demoUrl: demoUrl(zoneName.value),
    cdnBucketName: cdnBucketName(account.value),
  };
}

/** Managed Login's prefix domain: `<prefix>.auth.us-east-1.amazoncognito.com` (ADR 0091). */
export const COGNITO_DOMAIN_PREFIX = 'capstone-demo-users';
/**
 * The demo personas' logins, which are also their Cognito usernames (spec 014 data-model.md, the persona rows of
 * iam-data); typed out, since a tool project cannot import a library.
 */
export const DEMO_PERSONA_LOGINS: readonly string[] = ['avery.collins', 'jordan.patel', 'riley.morgan'];
/** The tenant the demo serves: its database, and the first part of its logins' names (`demo_chat_wrtr_lgn`). */
export const DEMO_TENANT = 'demo';
/** The AWS Secrets Manager folder of the demo's secrets (ADR 0089); the functions read them by these names. */
export const SECRET_NAME_PREFIX = 'capstone/demo';
/** The RDS master user's password, plain text, so the secret source hands the job the password itself (ADR 0089). */
export const ADMIN_PASSWORD_SECRET_NAME = `${SECRET_NAME_PREFIX}/postgres/admin`;
/** A tenant login's password, by the login's name without its tenant (`fin_rdr_lgn`, ADR 0070). */
export const loginPasswordSecretName = (suffix: string): string => `${SECRET_NAME_PREFIX}/postgres/${DEMO_TENANT}_${suffix}`;
/**
 * The internal context secret: `current` signs and verifies, `previous` is still verified while it rotates (Phase 7
 * plan P5 step 5, Q10).
 */
export const CONTEXT_SECRET_CURRENT = `${SECRET_NAME_PREFIX}/context/current`;
export const CONTEXT_SECRET_PREVIOUS = `${SECRET_NAME_PREFIX}/context/previous`;
/** The Claude API key: created empty; the owner pastes the key in the Secrets Manager console (ADR 0089). */
export const ANTHROPIC_API_KEY_SECRET_NAME = `${SECRET_NAME_PREFIX}/anthropic-api-key`;
/**
 * The chat service's model on AWS while Bedrock's quotas are zero (#272): the AI_PROVIDER and AI_MODEL keys. The
 * provider key belongs to platform-shared-ai-providers' registry, which a tool may not import, so it stays a literal;
 * the model's name comes from its model module (ADR 0110).
 */
export const CHAT_AI_PROVIDER = 'claude-api';
export const CHAT_AI_MODEL = CLAUDE_HAIKU_5_5.name;
/**
 * The chat service's model: the US cross-Region inference profile for Claude Haiku 5.5 and its foundation model.
 * Bedrock's own ids, so they stay with the provider side rather than in the model module (ADR 0110).
 */
export const BEDROCK_MODEL_ID = 'us.anthropic.claude-haiku-5-5';
export const BEDROCK_FOUNDATION_MODEL_ID = 'anthropic.claude-haiku-5-5';
/** The Regions the US profile routes to (the model card's "Geo: US"), each needing a grant on the foundation model. */
export const BEDROCK_PROFILE_REGIONS: readonly string[] = ['us-east-1', 'us-east-2', 'us-west-2'];
/**
 * The OIDC subject GitHub signs for this repository's `demo` environment, in GitHub's immutable format (owner and
 * repository IDs after their names): this repository's default (created after July 15, 2026), and the IDs cannot be
 * removed (https://docs.github.com/en/actions/reference/security/oidc). The deploy role trusts only this (#185).
 */
export const DEPLOY_SUBJECT = 'repo:jbarker4682@187717606/capstone@1487368614:environment:demo';
