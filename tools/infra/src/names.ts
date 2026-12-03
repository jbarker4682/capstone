// The demo environment's fixed coordinates (spec 013 contract AWS 1.1): one account, one Region, named resources
// the deploy role's policy and the deploy tools refer to by name.

export const ACCOUNT = '<aws-account-id>';
export const REGION = 'us-east-1';
/** Two named zones, so synth needs no availability-zone lookup or credentials (Phase 4 plan P10). */
export const AVAILABILITY_ZONES: readonly string[] = ['us-east-1a', 'us-east-1b'];

export const OIDC_STACK_NAME = 'CapstoneGithubOidcStack';
export const DEMO_STACK_NAME = 'CapstoneDemoStack';

export const CDN_BUCKET_NAME = `capstone-demo-cdn-${ACCOUNT}-${REGION}`;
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
// The Route 53 zone was made by hand on 2026-11-24, outside CDK, so it outlives the stack; the stack only looks it up
// by these two values, which needs no AWS call at synth
export const DEMO_ZONE_ID = '<hosted-zone-id>';
export const DEMO_ZONE_NAME = '<demo-root-domain>';
/** The demo's public name, served by the CloudFront distribution with its own ACM certificate (ADR 0091). */
export const DEMO_HOST_NAME = `demo.${DEMO_ZONE_NAME}`;
export const DEMO_URL = `https://${DEMO_HOST_NAME}`;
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
/** The chat service's model on AWS while Bedrock's quotas are zero (#272): the AI_PROVIDER and AI_MODEL keys. */
export const CHAT_AI_PROVIDER = 'claude-api';
export const CHAT_AI_MODEL = 'claude-haiku-5-5';
/** The chat service's model: the US cross-Region inference profile for Claude Haiku 5.5 and its foundation model. */
export const BEDROCK_MODEL_ID = 'us.anthropic.claude-haiku-5-5';
export const BEDROCK_FOUNDATION_MODEL_ID = 'anthropic.claude-haiku-5-5';
/** The Regions the US profile routes to (the model card's "Geo: US"), each needing a grant on the foundation model. */
export const BEDROCK_PROFILE_REGIONS: readonly string[] = ['us-east-1', 'us-east-2', 'us-west-2'];
/**
 * The OIDC subject GitHub signs for this repository's `demo` environment, in GitHub's immutable format (owner and
 * repository IDs after their names): this repository's default (created after July 15, 2026), and the IDs cannot be
 * removed (https://docs.github.com/en/actions/reference/security/oidc). The deploy role trusts only this (#185).
 */
export const DEPLOY_SUBJECT = 'repo:jbarker4682@187717606/capstone@885139004:environment:demo';
