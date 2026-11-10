import { DatabaseError } from 'pg';
import { createDatabase, toDatabaseError } from '../database.ts';
import { DatabaseConfigError, DatabaseConnectionError, DatabaseQueryError } from '../errors.ts';

const URL_WITH_PASSWORD = 'postgres://app:p%40ss%2Fword@localhost:5432/app';

function databaseError(message: string, code: string, constraint?: string): DatabaseError {
  const error = new DatabaseError(message, message.length, 'error');
  error.code = code;
  error.constraint = constraint;
  return error;
}

function systemError(message: string, code: string): Error {
  return Object.assign(new Error(message), { code });
}

describe('createDatabase', () => {
  it('throws DatabaseConfigError for an invalid url before any connection', () => {
    expect(() => createDatabase({ url: '' })).toThrow(DatabaseConfigError);
  });
});

describe('toDatabaseError', () => {
  it('keeps the code and constraint of a PostgreSQL error', () => {
    const error = toDatabaseError(
      databaseError('duplicate key value violates unique constraint', '23505', 'sample_records_name_key'),
      URL_WITH_PASSWORD,
    );
    expect(error).toBeInstanceOf(DatabaseQueryError);
    expect(error).toMatchObject({ code: '23505', constraint: 'sample_records_name_key' });
  });

  it.each(['ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'ENOTFOUND', 'EAI_AGAIN', 'EHOSTUNREACH', 'ENETUNREACH'])(
    'maps network code %s to DatabaseConnectionError',
    (code) => {
      expect(toDatabaseError(systemError(`connect ${code}`, code), URL_WITH_PASSWORD)).toBeInstanceOf(
        DatabaseConnectionError,
      );
    },
  );

  it.each([
    'timeout expired',
    'Connection terminated due to connection timeout',
    'Connection terminated unexpectedly',
    'Query read timeout',
  ])('maps the driver message "%s" to DatabaseConnectionError', (message) => {
    expect(toDatabaseError(new Error(message), URL_WITH_PASSWORD)).toBeInstanceOf(DatabaseConnectionError);
  });

  it('maps any other error to DatabaseQueryError without a code', () => {
    const error = toDatabaseError(new Error('something else'), URL_WITH_PASSWORD);
    expect(error).toBeInstanceOf(DatabaseQueryError);
    expect(error).toMatchObject({ code: undefined });
  });

  it('redacts a password-file password, which the checked url carries percent-encoded', () => {
    const url = new URL('postgres://app@localhost/app');
    url.password = encodeURIComponent('file p@ss/word%41');
    const error = toDatabaseError(new Error('rejected file p@ss/word%41'), url.href);
    expect(error.message).not.toContain('file p@ss/word%41');
  });

  it('redacts the password from every message', () => {
    const errors = [
      toDatabaseError(databaseError('bad p@ss/word', '28P01'), URL_WITH_PASSWORD),
      toDatabaseError(systemError(`cannot reach ${URL_WITH_PASSWORD}`, 'ENOTFOUND'), URL_WITH_PASSWORD),
      toDatabaseError(new Error(`failed for ${URL_WITH_PASSWORD}`), URL_WITH_PASSWORD),
    ];
    for (const error of errors) {
      expect(error.message).not.toContain('p@ss/word');
      expect(error.message).not.toContain('p%40ss%2Fword');
    }
  });
});
