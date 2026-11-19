// The demo environment's fixed coordinates (spec 013 contract AWS 1.1): one account, one Region, named resources
// the deploy role's policy and the deploy tools refer to by name.

export const ACCOUNT = '<aws-account-id>';
export const REGION = 'us-east-1';
/** Two named zones, so synth needs no availability-zone lookup or credentials (Phase 4 plan P10). */
export const AVAILABILITY_ZONES: readonly string[] = ['us-east-1a', 'us-east-1b'];

export const OIDC_STACK_NAME = 'CapstoneGithubOidcStack';
export const DEMO_STACK_NAME = 'CapstoneDemoStack';

export const CDN_BUCKET_NAME = `capstone-demo-cdn-${ACCOUNT}-${REGION}`;
export const MIGRATE_FUNCTION_NAME = 'capstone-demo-db-migrate';
export const CHAT_FUNCTION_NAME = 'capstone-demo-chat-api';
export const DATA_MCP_FUNCTION_NAME = 'capstone-demo-data-mcp';
/** The tenant the demo serves: its database, and the first part of its logins' names (`demo_chat_wrtr_lgn`). */
export const DEMO_TENANT = 'demo';
/** The SSM folder the passwords live under (ADR 0057 layout below it). */
export const SECRETS_PREFIX = '/capstone/demo/secrets';
/**
 * The SSM folder of the internal context secret: `current` signs and verifies, `previous` is still verified while it
 * rotates (Phase 7 plan P5 step 5, Q10).
 */
export const CONTEXT_SECRET_PREFIX = '/capstone/demo/context';
export const CONTEXT_SECRET_CURRENT = `${CONTEXT_SECRET_PREFIX}/current`;
export const CONTEXT_SECRET_PREVIOUS = `${CONTEXT_SECRET_PREFIX}/previous`;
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
