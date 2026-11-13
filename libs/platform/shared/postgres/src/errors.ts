import { redact } from './redact.ts';

// Each constructor redacts its own message, so no caller can build an error that shows the password (FR-009).
// No `cause` is attached: the driver's error stays inside the library.

/** An invalid connection setting, found before any connection is made (FR-003). */
export class DatabaseConfigError extends Error {
  override readonly name = 'DatabaseConfigError';
  readonly setting: string;

  constructor(message: string, url: string, setting: string) {
    super(redact(message, url));
    this.setting = setting;
  }
}

/** A failed query; `code` and `constraint` keep the database's reason (FR-009). */
export class DatabaseQueryError extends Error {
  override readonly name = 'DatabaseQueryError';
  readonly code?: string;
  readonly constraint?: string;

  constructor(message: string, url: string, reason: { code?: string; constraint?: string } = {}) {
    super(redact(message, url));
    if (reason.code !== undefined) this.code = reason.code;
    if (reason.constraint !== undefined) this.constraint = reason.constraint;
  }
}

/** Unreachable database, connect timeout, or a connection lost mid-query (FR-010). */
export class DatabaseConnectionError extends Error {
  override readonly name = 'DatabaseConnectionError';

  constructor(message: string, url: string) {
    super(redact(message, url));
  }
}

/** Reading the passwords from SSM failed, or a parameter is outside the layout; names parameters, never values. */
export class SsmSecretsError extends Error {
  override readonly name = 'SsmSecretsError';
}

/** Failed or mismatched migration; names the migration file (FR-014, FR-015). */
export class MigrationError extends Error {
  override readonly name = 'MigrationError';
  readonly migration: string;

  constructor(message: string, url: string, migration: string) {
    super(redact(message, url));
    this.migration = migration;
  }
}
