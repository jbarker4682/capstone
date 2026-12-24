import { randomUUID } from 'node:crypto';
import { createContext, Script } from 'node:vm';
import { OAuthScope } from 'aws-cdk-lib/aws-cognito';
import { PRE_TOKEN_HANDLER } from '../pre-token-handler.ts';

// The trigger's inline code, run as Lambda runs it (CommonJS `exports.handler`) with no global but `exports`, so it
// can make no call and read no setting
function loadHandler(): (event: unknown) => Promise<unknown> {
  const moduleExports: Record<string, unknown> = {};
  new Script(PRE_TOKEN_HANDLER).runInContext(createContext({ exports: moduleExports }));
  const handler = moduleExports['handler'];
  if (typeof handler !== 'function') {throw new Error('the trigger exports no handler');}
  return async (event) => {
    const result: unknown = await Reflect.apply(handler, undefined, [event]);
    return result;
  };
}

const ADMIN_SCOPE = OAuthScope.COGNITO_ADMIN.scopeName;

// The user sign-ins that fire the trigger with event version V2_0 (the pre-token-generation page's trigger sources
// table: a published contract, so written out). ClientCredentials fires only on V3_0
const USER_TRIGGER_SOURCES = [
  'TokenGeneration_HostedAuth',
  'TokenGeneration_Authentication',
  'TokenGeneration_RefreshTokens',
  'TokenGeneration_NewPasswordChallenge',
  'TokenGeneration_AuthenticateDevice',
];

// A V2_0 event with generated values; its request names the self-service scope among others
function eventFor(triggerSource: string) {
  const userName = `user-${randomUUID()}`;
  return {
    version: '2',
    triggerSource,
    region: 'region-1',
    userPoolId: `pool-${randomUUID()}`,
    userName,
    callerContext: { awsSdkVersion: 'sdk', clientId: `client-${randomUUID()}` },
    request: {
      userAttributes: { sub: randomUUID(), 'cognito:user_status': 'CONFIRMED' },
      groupConfiguration: { groupsToOverride: [`group-${randomUUID()}`], iamRolesToOverride: [], preferredRole: null },
      scopes: [`scope-${randomUUID()}`, ADMIN_SCOPE],
    },
    response: { claimsAndScopeOverrideDetails: null },
  };
}

describe('pre-token trigger', () => {
  it.each(USER_TRIGGER_SOURCES)('removes only the self-service scope on %s, and changes nothing else', async (triggerSource) => {
    const event = eventFor(triggerSource);
    const before = structuredClone(event);
    const result: unknown = await loadHandler()(event);
    expect(result).toEqual({
      ...before,
      response: { claimsAndScopeOverrideDetails: { accessTokenGeneration: { scopesToSuppress: [ADMIN_SCOPE] } } },
    });
  });
});
