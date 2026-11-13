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
/**
 * The OIDC subject GitHub signs for this repository's `demo` environment, in GitHub's immutable format (owner and
 * repository IDs after their names): this repository's default (created after July 15, 2026), and the IDs cannot be
 * removed (https://docs.github.com/en/actions/reference/security/oidc). The deploy role trusts only this (#185).
 */
export const DEPLOY_SUBJECT = 'repo:jbarker4682@187717606/capstone@885139004:environment:demo';
