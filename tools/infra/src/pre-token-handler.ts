import { OAuthScope } from 'aws-cdk-lib/aws-cognito';

/**
 * The pre-token-generation trigger's code (event version V2_0), inline like the stack's CloudFront Function: it removes
 * `aws.cognito.signin.user.admin` from every access token, whatever sign-in produced it, so no signed-in user can call
 * Cognito's self-service APIs (ChangePassword, UpdateUserAttributes) with their own token (ADR 0091). It never logs:
 * the event holds the user's attributes.
 */
export const PRE_TOKEN_HANDLER = `exports.handler = async (event) => {
  event.response = {
    claimsAndScopeOverrideDetails: {
      accessTokenGeneration: { scopesToSuppress: [${JSON.stringify(OAuthScope.COGNITO_ADMIN.scopeName)}] },
    },
  };
  return event;
};`;
