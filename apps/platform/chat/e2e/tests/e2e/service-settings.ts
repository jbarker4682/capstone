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
  if (value === undefined) {throw new Error(`${name} is not set; run the e2e target, which starts with-postgres`);}
  return value;
}

// One URL with no password, naming the tenant's database; each service sets its own login (ADR 0070). Each login's
// password and the signing key are the variables with-postgres filled, which the services read through the env secret
// source under their default secret names (ADR 0089), so no setting here names one
function tenantUrl(): string {
  const url = new URL(fromEnv('ADMIN_DATABASE_URL'));
  url.pathname = `/${TENANT}`;
  return url.href;
}

/** The chat service's settings as production passes them (spec 012 T026), with the fake model and the local data service. */
export function chatSettings(port: number): Readonly<Record<string, string>> {
  return {
    DATABASE_URL: tenantUrl(),
    // The client signs the URL's path, and the data service answers only /mcp
    DATA_MCP_URL: `http://127.0.0.1:${DATA_MCP_PORT}/mcp`,
    // The ollama provider's fake model, which is tools-test-e2e's fake Ollama server (ADR 0088)
    AI_PROVIDER: 'ollama',
    AI_MODEL: 'fake-model',
    OLLAMA_HOST: `http://127.0.0.1:${MODEL_PORT}`,
    PORT: String(port),
    AUTH_MODE: 'local',
  };
}

/** The data service's settings, on the same tenant and signing key. */
export function dataMcpSettings(): Readonly<Record<string, string>> {
  return {
    DATABASE_URL: tenantUrl(),
    PORT: String(DATA_MCP_PORT),
  };
}

/** Settings as a command's leading `NAME=value` words. */
export const commandSettings = (settings: Readonly<Record<string, string>>) =>
  Object.entries(settings)
    .map(([name, value]) => `${name}=${value}`)
    .join(' ');
