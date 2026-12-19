/** The `cognito` option's registry settings, all public: a PKCE app client has no secret. */
export interface CognitoSettings {
  /** The Cognito domain's origin, e.g. `https://<prefix>.auth.us-east-1.amazoncognito.com` (no path, no trailing slash). */
  readonly domain: string;
  /** The user pool app client's id. */
  readonly clientId: string;
  /** Where Cognito returns the browser with the sign-in code; one of the app client's callback URLs. */
  readonly redirectUri: string;
  /** Where Cognito returns the browser after sign-out; one of the app client's sign-out URLs. */
  readonly logoutUri: string;
}

const FIELDS = ['domain', 'clientId', 'redirectUri', 'logoutUri'] as const;

function fail(message: string): never {
  throw new Error(`sign-in cognito: ${message}`);
}

function httpUrl(value: string): URL | undefined {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url : undefined;
  } catch {
    return undefined;
  }
}

/** Checks the settings `HostAuth` carries (`tools/infra/src/demo-stack.ts`); http as well as https for localhost tests. */
export function cognitoSettings(raw: unknown): CognitoSettings {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {return fail('settings must be an object');}
  const fields = new Map<string, unknown>(Object.entries(raw));
  for (const field of fields.keys()) {
    if (!(FIELDS as readonly string[]).includes(field)) {fail(`settings: unknown field '${field}'`);}
  }
  const text = (field: (typeof FIELDS)[number]): string => {
    const value = fields.get(field);
    return typeof value === 'string' && value.trim() !== '' ? value : fail(`settings.${field} is required`);
  };
  const settings: CognitoSettings = {
    domain: text('domain'),
    clientId: text('clientId'),
    redirectUri: text('redirectUri'),
    logoutUri: text('logoutUri'),
  };
  // The option appends /oauth2/authorize and /logout, so the domain is an origin only
  if (httpUrl(settings.domain)?.origin !== settings.domain) {fail('settings.domain must be an origin (https://<host>, no path)');}
  for (const field of ['redirectUri', 'logoutUri'] as const) {
    if (httpUrl(settings[field]) === undefined) {fail(`settings.${field} must be an http(s) URL`);}
  }
  return settings;
}
