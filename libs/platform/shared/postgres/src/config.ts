import { DatabaseConfigError } from './errors.ts';

export interface DatabaseConfig {
  url: string;
  /** Default 10. */
  maxConnections?: number;
  /** Default 5000. */
  connectTimeoutMs?: number;
  /** Default 30000. */
  statementTimeoutMs?: number;
}

export type CheckedConfig = Required<DatabaseConfig>;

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

/** Checks the settings and fills in defaults (FR-003). */
export function checkConfig(config: DatabaseConfig): CheckedConfig {
  checkUrl(config.url);
  const checked = {
    url: config.url,
    maxConnections: config.maxConnections ?? DEFAULTS.maxConnections,
    connectTimeoutMs: config.connectTimeoutMs ?? DEFAULTS.connectTimeoutMs,
    statementTimeoutMs: config.statementTimeoutMs ?? DEFAULTS.statementTimeoutMs,
  };
  checkLimit('maxConnections', checked.maxConnections);
  checkLimit('connectTimeoutMs', checked.connectTimeoutMs);
  checkLimit('statementTimeoutMs', checked.statementTimeoutMs);
  return checked;
}
