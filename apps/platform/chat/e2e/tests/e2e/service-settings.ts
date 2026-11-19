import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// The tenant the e2e target's setup steps install with the migration job, in the database with-postgres started
export const TENANT = 'e2e';
// Clear of the test CDN (4350) and the default 3000; e2e targets run one at a time (nx.json), so suites share them
export const CHAT_PORT = 4360;
export const DATA_MCP_PORT = 4361;
export const MODEL_PORT = 4362;

export const CHAT_MAIN = fileURLToPath(new URL('../../../../../../dist/apps/platform/chat/app/main.js', import.meta.url));
export const DATA_MCP_MAIN = fileURLToPath(new URL('../../../../../../dist/apps/platform/data-mcp/app/main.js', import.meta.url));

function fromEnv(name: string): string {
  const value = process.env[name];
  if (value === undefined) throw new Error(`${name} is not set; run the e2e target, which starts with-postgres`);
  return value;
}

// A file in this run's secrets folder for the tenant: a login's password (`<base>_lgn`) or the signing key
const secretFile = (name: string) => join(fromEnv('SECRETS_DIR'), TENANT, name);

// One URL with no password, naming the tenant's database; each service sets its own login (ADR 0043, ADR 0070)
function tenantUrl(): string {
  const url = new URL(fromEnv('ADMIN_DATABASE_URL'));
  url.pathname = `/${TENANT}`;
  return url.href;
}

/** The chat service's settings as production passes them (spec 012 T026), with the fake model and the local data service. */
export function chatSettings(port: number): Readonly<Record<string, string>> {
  return {
    DATABASE_URL: tenantUrl(),
    CHAT_APP_PASSWORD_FILE: secretFile('chat_wrtr_lgn'),
    FIN_READER_PASSWORD_FILE: secretFile('fin_rdr_lgn'),
    CHAT_FIN_ORCHESTRATOR_PASSWORD_FILE: secretFile('chat_fin_orc_lgn'),
    INTERNAL_CONTEXT_SECRET_FILE: secretFile('internal_context'),
    // The client signs the URL's path, and the data service answers only /mcp
    DATA_MCP_URL: `http://127.0.0.1:${DATA_MCP_PORT}/mcp`,
    MODEL_PROVIDER: 'fake',
    OLLAMA_HOST: `http://127.0.0.1:${MODEL_PORT}`,
    PORT: String(port),
  };
}

/** The data service's settings, on the same tenant and signing key. */
export function dataMcpSettings(): Readonly<Record<string, string>> {
  return {
    DATABASE_URL: tenantUrl(),
    FIN_READER_PASSWORD_FILE: secretFile('fin_rdr_lgn'),
    INTERNAL_CONTEXT_SECRET_FILE: secretFile('internal_context'),
    PORT: String(DATA_MCP_PORT),
  };
}

/** Settings as a command's leading `NAME=value` words. */
export const commandSettings = (settings: Readonly<Record<string, string>>) =>
  Object.entries(settings)
    .map(([name, value]) => `${name}=${value}`)
    .join(' ');
