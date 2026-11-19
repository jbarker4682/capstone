import { loginName, roleBase } from '../role-names.ts';
import { tenantLoginUrl } from '../tenant-login.ts';

const FIN_WRITER = roleBase('fin', 'writer');
const CHAT_WRITER = roleBase('chat', 'writer');

describe('tenantLoginUrl', () => {
  it("connects as the URL's tenant login for the base, keeping host, database and TLS parameters", () => {
    const given = `postgres://${loginName('acme', CHAT_WRITER)}@db.example:5432/acme?sslmode=verify-full&sslrootcert=/ca.pem`;
    const url = new URL(tenantLoginUrl(given, FIN_WRITER));
    expect(url.username).toBe(loginName('acme', FIN_WRITER));
    expect(url.host).toBe('db.example:5432');
    expect(url.pathname).toBe('/acme');
    expect(url.searchParams.get('sslmode')).toBe('verify-full');
    expect(url.searchParams.get('sslrootcert')).toBe('/ca.pem');
  });

  it('adds the login to a URL without a user name', () => {
    expect(new URL(tenantLoginUrl('postgres://db.example/acme', CHAT_WRITER)).username).toBe(loginName('acme', CHAT_WRITER));
  });

  it.each(['postgres://db.example/', 'postgres://db.example/Acme'])('refuses %s, which names no tenant database', (given) => {
    expect(() => tenantLoginUrl(given, CHAT_WRITER)).toThrow(TypeError);
  });
});
