import { CognitoJwtVerifier } from 'aws-jwt-verify';
import { nonEmpty, readSetting, urlWith, type Env, type Setting, type SettingResult } from 'runtime-agnostic-shared-config';

/** The `cognito` option's settings, as the demo stack sets them (tools/infra demo-stack.ts). */
export interface CognitoSettings {
  /** `<region>_<id>`; the token's issuer and the keys' address come from it (aws-jwt-verify `parseUserPoolId`). */
  readonly userPoolId: string;
  readonly clientId: string;
  readonly region: string;
  /** Managed Login's domain, whose `/oauth2/token` trades a sign-in code for tokens. */
  readonly domain: string;
  /** Where Managed Login returns after sign-in; its origin is the only `Origin` `POST /session` accepts. */
  readonly redirectUri: string;
}

// The library's own check of a user pool id, so a setting it would refuse when verifying is refused at start
function userPoolIdOf(raw: string): string | undefined {
  try {
    CognitoJwtVerifier.parseUserPoolId(raw);
    return raw;
  } catch {
    return undefined;
  }
}

// No value is ever repeated in a message: the start error names the settings only
export const COGNITO_USER_POOL_ID: Setting<string> = { name: 'COGNITO_USER_POOL_ID', parse: userPoolIdOf, expected: 'a user pool id, <region>_<id>', hideValue: true };
export const COGNITO_CLIENT_ID: Setting<string> = { name: 'COGNITO_CLIENT_ID', parse: nonEmpty, expected: 'an app client id', hideValue: true };
export const COGNITO_REGION: Setting<string> = { name: 'COGNITO_REGION', parse: nonEmpty, expected: "the user pool id's Region", hideValue: true };
export const COGNITO_DOMAIN: Setting<string> = {
  name: 'COGNITO_DOMAIN',
  parse: (raw) => urlWith(raw, ['https:']),
  expected: 'an https: URL',
  hideValue: true,
};
export const COGNITO_REDIRECT_URI: Setting<string> = {
  name: 'COGNITO_REDIRECT_URI',
  parse: (raw) => urlWith(raw, ['https:']),
  expected: 'an https: URL',
  hideValue: true,
};

/**
 * Refused when set (spec 014 Phase 3 D2): the issuer comes from the user pool id, so a second source could only
 * disagree with it.
 */
export const COGNITO_ISSUER = 'COGNITO_ISSUER';

export type CognitoSettingsResult = { readonly ok: true; readonly settings: CognitoSettings } | { readonly ok: false; readonly names: string[] };

/** Every `COGNITO_*` setting checked at once; a failure names the settings, never their values. */
export function readCognitoSettings(env: Env): CognitoSettingsResult {
  const userPoolId = readSetting(env, COGNITO_USER_POOL_ID);
  const clientId = readSetting(env, COGNITO_CLIENT_ID);
  const region = readSetting(env, COGNITO_REGION);
  const domain = readSetting(env, COGNITO_DOMAIN);
  const redirectUri = readSetting(env, COGNITO_REDIRECT_URI);
  if ('value' in userPoolId && 'value' in clientId && 'value' in region && 'value' in domain && 'value' in redirectUri) {
    // The pool id starts with its Region; a different COGNITO_REGION names another pool's Region
    if (!userPoolId.value.startsWith(`${region.value}_`)) {return { ok: false, names: [COGNITO_REGION.name] };}
    return { ok: true, settings: { userPoolId: userPoolId.value, clientId: clientId.value, region: region.value, domain: domain.value, redirectUri: redirectUri.value } };
  }
  const read: readonly [Setting<string>, SettingResult<string>][] = [
    [COGNITO_USER_POOL_ID, userPoolId],
    [COGNITO_CLIENT_ID, clientId],
    [COGNITO_REGION, region],
    [COGNITO_DOMAIN, domain],
    [COGNITO_REDIRECT_URI, redirectUri],
  ];
  return { ok: false, names: read.flatMap(([setting, result]) => ('error' in result ? [setting.name] : [])) };
}
