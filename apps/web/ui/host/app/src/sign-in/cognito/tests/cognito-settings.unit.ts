import { cognitoSettings } from '../cognito-settings.ts';

const settings = {
  domain: 'https://demo.auth.us-east-1.amazoncognito.com',
  clientId: 'abc123',
  redirectUri: 'https://d1.example/capstone',
  logoutUri: 'https://d1.example/capstone',
};

describe('cognitoSettings', () => {
  it('keeps valid settings, http allowed for a localhost test', () => {
    expect(cognitoSettings(settings)).toEqual(settings);
    expect(cognitoSettings({ ...settings, redirectUri: 'http://localhost:4300/capstone' }).redirectUri).toBe('http://localhost:4300/capstone');
  });

  it.each(Object.keys(settings))('requires %s as non-blank text', (field) => {
    expect(() => cognitoSettings({ ...settings, [field]: undefined })).toThrow(`sign-in cognito: settings.${field} is required`);
    expect(() => cognitoSettings({ ...settings, [field]: ' ' })).toThrow(`sign-in cognito: settings.${field} is required`);
  });

  it.each([
    [undefined, 'sign-in cognito: settings must be an object'],
    [[settings], 'sign-in cognito: settings must be an object'],
    [{ ...settings, clientSecret: 'x' }, "sign-in cognito: settings: unknown field 'clientSecret'"],
    [{ ...settings, domain: `${settings.domain}/` }, 'sign-in cognito: settings.domain must be an origin (https://<host>, no path)'],
    [{ ...settings, domain: `${settings.domain}/oauth2` }, 'sign-in cognito: settings.domain must be an origin (https://<host>, no path)'],
    [{ ...settings, redirectUri: '/capstone' }, 'sign-in cognito: settings.redirectUri must be an http(s) URL'],
    [{ ...settings, logoutUri: 'ftp://d1.example/capstone' }, 'sign-in cognito: settings.logoutUri must be an http(s) URL'],
  ])('refuses %j', (raw, message) => {
    expect(() => cognitoSettings(raw)).toThrow(message);
  });
});
