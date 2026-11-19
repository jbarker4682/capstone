import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checkConfig } from '../config.ts';
import { DatabaseConfigError } from '../errors.ts';

const URL_OK = 'postgres://app:secret@localhost:5432/app';

function configError(run: () => unknown): DatabaseConfigError {
  try {
    run();
  } catch (error) {
    if (error instanceof DatabaseConfigError) return error;
    throw error;
  }
  throw new Error('expected a DatabaseConfigError');
}

describe('checkConfig', () => {
  it('fills in the defaults', () => {
    expect(checkConfig({ url: URL_OK })).toEqual({
      url: URL_OK,
      maxConnections: 10,
      connectTimeoutMs: 5000,
      statementTimeoutMs: 30000,
      readOnly: false,
    });
  });

  it('keeps settings that are given', () => {
    const config = { url: URL_OK, maxConnections: 2, connectTimeoutMs: 1000, statementTimeoutMs: 500, readOnly: true };
    expect(checkConfig(config)).toEqual(config);
  });

  it('accepts the postgresql: scheme', () => {
    expect(checkConfig({ url: 'postgresql://localhost/app' }).url).toBe('postgresql://localhost/app');
  });

  it.each([
    ['empty', ''],
    ['not a URL', 'not a url'],
    ['another scheme', 'mysql://localhost/app'],
    ['no host', 'postgres:///app'],
    ['no database name', 'postgres://localhost'],
    ['an empty database name', 'postgres://localhost/'],
  ])('rejects a url that is %s', (_label, url) => {
    expect(configError(() => checkConfig({ url })).setting).toBe('url');
  });

  it('never repeats the url in its message', () => {
    expect(configError(() => checkConfig({ url: 'mysql://app:secret@localhost/app' })).message).not.toContain('secret');
  });

  describe('passwordFile', () => {
    let folder: string;

    beforeEach(() => {
      folder = mkdtempSync(join(tmpdir(), 'password-file-'));
    });

    afterEach(() => {
      rmSync(folder, { recursive: true, force: true });
    });

    function passwordFile(contents: string): string {
      const file = join(folder, 'password');
      writeFileSync(file, contents);
      return file;
    }

    it('connects with the file contents, one trailing newline removed', () => {
      const file = passwordFile('p%41ss\'\\"\n\n');
      const checked = checkConfig({ url: 'postgres://app@localhost:5432/app', passwordFile: file });
      expect(decodeURIComponent(new URL(checked.url).password)).toBe('p%41ss\'\\"\n');
    });

    // TLS on AWS is set in the URL (sslmode, sslrootcert), which pg reads; adding the password must keep it
    it('keeps the url query parameters', () => {
      const checked = checkConfig({
        url: 'postgres://app@db.example:5432/app?sslmode=verify-full&sslrootcert=/var/runtime/ca-cert.pem',
        passwordFile: passwordFile('pw'),
      });
      const url = new URL(checked.url);
      expect(url.searchParams.get('sslmode')).toBe('verify-full');
      expect(url.searchParams.get('sslrootcert')).toBe('/var/runtime/ca-cert.pem');
    });

    it('refuses a url that already holds a password, without naming the file contents', () => {
      const error = configError(() => checkConfig({ url: URL_OK, passwordFile: passwordFile('from-the-file') }));
      expect(error.setting).toBe('passwordFile');
      expect(error.message).not.toContain('from-the-file');
      expect(error.message).not.toContain('secret');
    });

    it('refuses a file that cannot be read', () => {
      const error = configError(() =>
        checkConfig({ url: 'postgres://app@localhost/app', passwordFile: join(folder, 'missing') }),
      );
      expect(error.setting).toBe('passwordFile');
    });
  });

  it.each(['maxConnections', 'connectTimeoutMs', 'statementTimeoutMs'] as const)(
    'rejects %s below 1 or not an integer',
    (setting) => {
      for (const value of [0, -1, 1.5, Number.NaN]) {
        const error = configError(() => checkConfig({ url: URL_OK, [setting]: value }));
        expect(error.setting).toBe(setting);
        expect(error.message).toContain(setting);
      }
    },
  );
});
