import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { WebServerOptions } from 'tools-test-e2e/config';

// The services behind the test CDN's /api/chat route, as production runs them. A second copy of platform-chat-e2e's
// settings: one e2e project cannot import another's files

// The tenant the e2e target's setup steps install with the migration job, in the database with-postgres started
export const TENANT = 'e2e';
// Clear of the test CDN (4350); e2e targets run one at a time (nx.json), so suites share them
export const CHAT_PORT = 4360;
export const DATA_MCP_PORT = 4361;
export const MODEL_PORT = 4362;
/** The owner's time zone, in which the chat service checks that an expense is not dated after today; set, not defaulted, so a test computes today the same way. */
export const TIME_ZONE = 'America/New_York';

const CHAT_MAIN = fileURLToPath(new URL('../../../../../../../dist/apps/platform/chat/app/main.js', import.meta.url));
const DATA_MCP_MAIN = fileURLToPath(new URL('../../../../../../../dist/apps/platform/data-mcp/app/main.js', import.meta.url));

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

const commandSettings = (settings: Readonly<Record<string, string>>) =>
  Object.entries(settings)
    .map(([name, value]) => `${name}=${value}`)
    .join(' ');

/** The fake model answering from fixtures/model-replies.json, or a real Ollama. */
export type ModelSettings = { readonly provider: 'fake' } | { readonly provider: 'ollama'; readonly host: string; readonly model: string | undefined };

/** The data service on the tenant's fin reader login and the shared signing key. */
export function dataMcpService(): WebServerOptions {
  const settings = {
    DATABASE_URL: tenantUrl(),
    FIN_READER_PASSWORD_FILE: secretFile('fin_rdr_lgn'),
    INTERNAL_CONTEXT_SECRET_FILE: secretFile('internal_context'),
    PORT: String(DATA_MCP_PORT),
  };
  return { command: `${commandSettings(settings)} node ${DATA_MCP_MAIN}`, port: DATA_MCP_PORT, readyPath: '/health' };
}

/** The fake model, answering each prompt from the scripted replies. */
export function fakeModelService(): WebServerOptions {
  return { command: `fake-ollama --replies fixtures/model-replies.json --port ${MODEL_PORT}`, port: MODEL_PORT, readyPath: '/' };
}

/** The chat service, as production passes its settings (spec 012 T026), calling the local data service. */
export function chatService(model: ModelSettings): WebServerOptions {
  const settings = {
    DATABASE_URL: tenantUrl(),
    CHAT_APP_PASSWORD_FILE: secretFile('chat_wrtr_lgn'),
    FIN_READER_PASSWORD_FILE: secretFile('fin_rdr_lgn'),
    CHAT_FIN_ORCHESTRATOR_PASSWORD_FILE: secretFile('chat_fin_orc_lgn'),
    INTERNAL_CONTEXT_SECRET_FILE: secretFile('internal_context'),
    // The client signs the URL's path, and the data service answers only /mcp
    DATA_MCP_URL: `http://127.0.0.1:${DATA_MCP_PORT}/mcp`,
    TIME_ZONE,
    PORT: String(CHAT_PORT),
    ...(model.provider === 'fake'
      ? { MODEL_PROVIDER: 'fake', OLLAMA_HOST: `http://127.0.0.1:${MODEL_PORT}` }
      : { MODEL_PROVIDER: 'ollama', OLLAMA_HOST: model.host, ...(model.model !== undefined && { OLLAMA_MODEL: model.model }) }),
  };
  return { command: `${commandSettings(settings)} node ${CHAT_MAIN}`, port: CHAT_PORT, readyPath: '/health' };
}
