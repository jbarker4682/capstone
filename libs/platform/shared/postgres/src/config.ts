import { readFileSync } from 'node:fs';
import { DatabaseConfigError } from './errors.ts';

export interface DatabaseConfig {
  /** Never holds a password when `passwordFile` is given. */
  url: string;
  /** File holding the login's password; one trailing newline is removed (ADR 0043, spec 011 FR-059). */
  passwordFile?: string;
  /** Default 10. */
  maxConnections?: number;
  /** Default 5000. */
  connectTimeoutMs?: number;
  /** Default 30000. */
  statementTimeoutMs?: number;
  /**
   * Every transaction starts read only (`default_transaction_read_only = on`), so a write fails even where the
   * login's grants would allow it; a second control beside the grants for a read-only service (spec 012
   * contracts/mcp-server.md). Default false.
   */
  readOnly?: boolean;
}

/** `url` is the connection URL, with the password file's password in it when one was given. Internal only. */
export type CheckedConfig = Required<Omit<DatabaseConfig, 'passwordFile'>>;

const DEFAULTS = { maxConnections: 10, connectTimeoutMs: 5000, statementTimeoutMs: 30000 };

function checkUrl(value: string): void {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    // The message never repeats the URL: one that doesn't parse can't have its password redacted
    throw new DatabaseConfigError('url is not a valid URL', '', 'url');
  }
  const schemeOk = url.protocol === 'postgres:' || url.protocol === 'postgresql:';
  if (!schemeOk || url.hostname === '' || url.pathname.length <= 1) {
    throw new DatabaseConfigError('url must be a postgres: or postgresql: URL with a host and database name', '', 'url');
  }
}

function checkLimit(setting: keyof typeof DEFAULTS, value: number): void {
  if (!Number.isInteger(value) || value < 1) {
    throw new DatabaseConfigError(`${setting} must be an integer of 1 or more`, '', setting);
  }
}

function readPassword(file: string): string {
  let text: string;
  try {
    text = readFileSync(file, 'utf8');
  } catch {
    throw new DatabaseConfigError('passwordFile could not be read', '', 'passwordFile');
  }
  return text.endsWith('\n') ? text.slice(0, -1) : text;
}

// pg lets a connection string's empty password override a separate `password` option, so the file's password goes
// into the connection URL itself. Percent-encoded first: the URL setter keeps `%XX` as is and pg decodes it. Every
// library error redacts this URL's password, so the file's contents are covered too (FR-009).
function withPasswordFile(url: string, file: string): string {
  const withPassword = new URL(url);
  if (withPassword.password !== '') {
    throw new DatabaseConfigError('url must not hold a password when passwordFile is given', '', 'passwordFile');
  }
  withPassword.password = encodeURIComponent(readPassword(file));
  return withPassword.href;
}

/** Checks the settings and fills in defaults (FR-003). */
export function checkConfig(config: DatabaseConfig): CheckedConfig {
  checkUrl(config.url);
  const checked = {
    url: config.passwordFile === undefined ? config.url : withPasswordFile(config.url, config.passwordFile),
    maxConnections: config.maxConnections ?? DEFAULTS.maxConnections,
    connectTimeoutMs: config.connectTimeoutMs ?? DEFAULTS.connectTimeoutMs,
    statementTimeoutMs: config.statementTimeoutMs ?? DEFAULTS.statementTimeoutMs,
    readOnly: config.readOnly ?? false,
  };
  checkLimit('maxConnections', checked.maxConnections);
  checkLimit('connectTimeoutMs', checked.connectTimeoutMs);
  checkLimit('statementTimeoutMs', checked.statementTimeoutMs);
  return checked;
}
