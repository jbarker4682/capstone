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
/** The SSM folder the passwords live under (ADR 0057 layout below it). */
export const SECRETS_PREFIX = '/capstone/demo/secrets';
