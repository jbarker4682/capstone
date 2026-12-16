import { randomBytes, randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import { Writable } from 'node:stream';
import { auditChat, CHAT_WRITER, chatDomain } from 'platform-shared-chat-data';
import { changesSince, FIN_READER, FIN_WRITER, finDatasets, finDefaultMessages, finDomain, finMessageKeys, recordHistory, ROLE_KEYS } from 'platform-shared-fin-data';
import {
  auditDefaultMessages,
  groupsOf,
  iamDomain,
  orchestrationsOf,
  orderDomains,
  REQUIRED_EXTENSIONS,
  SYSTEM_AUDIT_USER_ID,
  SYSTEM_DB_MIGRATE_USER_ID,
  titles,
  withDataContext,
} from 'platform-shared-iam-data';
import { lookupRows } from 'platform-shared-iam-data/schema';
import { createLogger, type Logger } from 'platform-shared-logging';
import {
  AUDIT_READER,
  baseOfGroup,
  bootstrapTenant,
  createDatabase,
  DB_MIGRATOR_BASE,
  migrate,
  sql,
  tenantRoleNames,
  withSettings,
  type Database,
} from 'platform-shared-postgres';
import { FAKE_MODEL, type ClientRequest, type ClientResponse, type ServiceProviderClient } from 'platform-shared-service-providers';
import type { MeResponse } from 'runtime-agnostic-chat-contracts';
import type { AuditEvent, ColumnMetadata, RowsResult } from 'runtime-agnostic-shared-data-contracts';
import { createTestTenant, type TestTenant } from 'tools-test-isolated/postgres';
import { z } from 'zod';
import type { SurfaceOptions } from '../../src/a2ui/build-surface.ts';
import { actionsRoute } from '../../src/api/actions.ts';
import { conversationsRoutes } from '../../src/api/conversations.ts';
import { historyRoute } from '../../src/api/history.ts';
import { meRoute } from '../../src/api/me.ts';
import { rateLimited, type RateLimiter } from '../../src/api/rate-limit.ts';
import { refreshRoute } from '../../src/api/refresh.ts';
import type { PublicRoute, Route } from '../../src/api/router.ts';
import { tracesRoute } from '../../src/api/traces.ts';
import { turnsRoute, type DataSigning, type TurnsRouteOptions } from '../../src/api/turns.ts';
import type { DataTools, ToolOutcome } from '../../src/agent/data-tools.ts';
import type { AuthStrategy } from '../../src/auth/auth-strategy.ts';
import { createLocalAuth, LOCAL_OWNER_LOGIN } from '../../src/auth/local/local-auth.ts';
import { publishedActions } from '../../src/published-actions.ts';
import { createAppServer, DEFAULT_ROUTES } from '../../src/server.ts';

const traceId = (): string => randomBytes(16).toString('hex');

const MIGRATION = { userId: SYSTEM_DB_MIGRATE_USER_ID, appId: 'platform-db-migrate-app', appVersion: '0.1.0' };

export const quiet = () => createLogger({ name: 'test', level: 'error', stream: new Writable({ write: (_chunk, _encoding, done) => done() }) });

/** A migrated iam + fin + chat tenant, with the chat service's logins, the audit reader's, and a second user. */
export interface ChatTenant {
  readonly tenant: TestTenant;
  readonly chatApp: Database;
  /** The fin writer's login, which tests seed expenses with; the service itself writes only through the orchestrator. */
  readonly finWriter: Database;
  /** The login tests read expenses and their change rows with, as the owner sees them. */
  readonly finReader: Database;
  /** The chat and fin orchestrator's login, which runs a Form submit's unit of work (ADR 0070). */
  readonly orchestrator: Database;
  /** The audit reader's login: every row and change row, whoever owns it. */
  readonly auditor: Database;
  /** A second person beside the seeded local developer. */
  readonly otherUser: string;
  /** Every record the owner's conversation holds, as the audit app reads it. */
  trail(query: unknown): Promise<AuditEvent[]>;
  close(): Promise<void>;
}

export async function chatTenant(): Promise<ChatTenant> {
  const domains = orderDomains([iamDomain, finDomain, chatDomain]);
  // The orchestrator the chat service's unit of work runs on, as db-migrate provisions it for every tenant
  const orchestrations = orchestrationsOf(domains, [[chatDomain.name, finDomain.name]]);
  const tenant = await createTestTenant({ groups: groupsOf(domains), orchestrations, bootstrap: bootstrapTenant, names: tenantRoleNames });
  // By login base (ADR 0070)
  const migratorLogin = tenant.logins[DB_MIGRATOR_BASE];
  const chatAppLogin = tenant.logins[baseOfGroup(CHAT_WRITER)];
  const auditorLogin = tenant.logins[baseOfGroup(AUDIT_READER)];
  const writerLogin = tenant.logins[baseOfGroup(FIN_WRITER)];
  const readerLogin = tenant.logins[baseOfGroup(FIN_READER)];
  const orchestratorLogin = tenant.logins[orchestrations[0]?.base ?? ''];
  if (
    migratorLogin === undefined ||
    chatAppLogin === undefined ||
    auditorLogin === undefined ||
    writerLogin === undefined ||
    readerLogin === undefined ||
    orchestratorLogin === undefined
  ) {
    throw new Error('the test tenant lacks a login');
  }
  const migrator = createDatabase(migratorLogin);
  const chatApp = createDatabase(chatAppLogin);
  const auditor = createDatabase(auditorLogin);
  const finWriter = createDatabase(writerLogin);
  const finReader = createDatabase(readerLogin);
  const orchestrator = createDatabase(orchestratorLogin);
  for (const domain of domains) {
    await migrate(migrator, { folder: domain.migrations, domain: domain.name, identity: { ...MIGRATION, traceId: traceId() }, extensions: REQUIRED_EXTENSIONS });
  }
  const otherUser = randomUUID();
  // A role with access in fin and any declared title: the profile's role_id and title_id must name a row
  const [role] = ROLE_KEYS;
  const [title] = lookupRows(titles);
  if (role === undefined || title === undefined) throw new Error('fin gives no role access, or iam declares no title');
  const context = { 'ctx.user_id': MIGRATION.userId, 'ctx.app_id': MIGRATION.appId, 'ctx.app_version': MIGRATION.appVersion, 'ctx.trace_id': traceId() };
  await withSettings(migrator, context, async (tx) => {
    await tx.execute(sql`INSERT INTO iam.users (id, kind) VALUES (${otherUser}::uuid, 'person')`);
    await tx.execute(
      sql`INSERT INTO iam.user_profiles (user_id, display_name, login, role_id, title_id)
        VALUES (${otherUser}::uuid, 'Second user', 'second.user', ${role}, ${title.key})`,
    );
  });
  return {
    tenant,
    chatApp,
    finWriter,
    finReader,
    orchestrator,
    auditor,
    otherUser,
    trail: (query) =>
      withDataContext(auditor, { userId: SYSTEM_AUDIT_USER_ID, appId: 'platform-audit-app', appVersion: '0.1.0', traceId: traceId() }, (tx) => auditChat(tx, query)),
    async close() {
      for (const db of [orchestrator, auditor, finReader, finWriter, chatApp, migrator]) await db.close();
      await tenant.drop();
    },
  };
}

// A real rows result always carries its dataset's column metadata, and the catalog refuses a table without columns
const DESCRIPTION: ColumnMetadata = {
  key: 'description',
  messageKey: finMessageKeys.Data.Expenses.Description,
  role: 'dimension',
  type: 'text',
  filters: [],
  sortable: true,
  group: false,
  aggregates: [],
  values: null,
  measure: null,
  pii: null,
  constraints: { required: false, minLength: null, maxLength: null, trim: false, minValue: null, maxValue: null, pattern: null },
};

/**
 * What every test server builds surfaces from, composed as cli.ts composes it: the `CURRENCY` and `TIME_ZONE`
 * settings, fin's datasets, the actions they publish, and the messages of their columns.
 */
export const SURFACE_OPTIONS: SurfaceOptions = {
  currency: 'USD',
  timeZone: 'America/New_York',
  datasets: finDatasets,
  actions: publishedActions(finDatasets),
  messages: { ...auditDefaultMessages, ...finDefaultMessages },
};

export const RESULT: RowsResult = {
  kind: 'rows',
  resultId: '11111111-1111-4111-8111-111111111111',
  query: { dataset: 'expenses', filters: [], sort: [], page: { size: 20, after: null } },
  columns: [DESCRIPTION],
  rows: [{ ref: 'r1', values: { description: 'Lunch' } }],
  totalRows: 1,
  nextCursor: null,
  asOf: '2026-11-14T12:00:00Z',
};

export type Reply = ClientResponse | ((request: ClientRequest) => Promise<ClientResponse>);

/** A model that answers each call with the next reply; a function reply sees the request, its signal included. */
export function scripted(replies: Reply[]): ServiceProviderClient {
  return {
    languageModel: FAKE_MODEL,
    providerModelKey: FAKE_MODEL.name,
    async chat(request) {
      const reply = replies.shift();
      if (reply === undefined) throw new Error('the script has no more replies');
      return typeof reply === 'function' ? reply(request) : reply;
    },
  };
}

/** A reply that never comes: the call fails only when its signal aborts, as the real client's does. */
export const hang: Reply = (request) =>
  new Promise((_resolve, reject) => {
    request.signal?.addEventListener('abort', () => reject(new Error('aborted')), { once: true });
  });

export const callTool = (name = 'query_dataset'): ClientResponse => ({ content: '', toolCalls: [{ id: 'c1', name, arguments: { dataset: 'expenses' } }] });
export const done: ClientResponse = { content: 'found it', toolCalls: [] };
export const planOf = (value: unknown): ClientResponse =>({ content: JSON.stringify(value), toolCalls: [] });
export const tablePlan = planOf({ outcome: 'answered', title: 'Your expenses', components: [{ component: 'DataTable', resultId: RESULT.resultId }] });
export const badPlan = planOf({ outcome: 'answered', title: 'Your expenses', components: [{ component: 'DataTable', resultId: 'missing' }] });

export function scriptedTools(outcome: ToolOutcome = { outcome: 'ok', content: JSON.stringify(RESULT), result: RESULT }): DataTools {
  return {
    list: async () => [
      { name: 'describe_datasets', description: 'datasets', parameters: { type: 'object' } },
      { name: 'query_dataset', description: 'rows', parameters: { type: 'object' } },
    ],
    call: async () => outcome,
    close: async () => undefined,
  };
}

const profileRow = z.object({ login: z.string(), first_name: z.string(), last_name: z.string(), role_id: z.string(), label: z.string() });

/** A person's profile as `GET /me` answers it, read from the migrated iam tables, so no test restates a persona. */
export async function profileOf(chat: ChatTenant, userId: string): Promise<MeResponse> {
  const [row] = await chat.finReader.query(
    sql`SELECT p.login, p.first_name, p.last_name, p.role_id, t.label FROM iam.user_profiles p JOIN iam.titles t ON t.id = p.title_id
      WHERE p.user_id = ${userId}::uuid`,
    (value) => profileRow.parse(value),
  );
  if (row === undefined) throw new Error('the user has no profile');
  return { userId, login: row.login, firstName: row.first_name, lastName: row.last_name, role: row.role_id, title: row.label };
}

/** A user's login, a system user's included, read from the migrated iam tables. */
export async function loginOf(chat: ChatTenant, userId: string): Promise<string> {
  const [row] = await chat.finReader.query(sql`SELECT login FROM iam.user_profiles WHERE user_id = ${userId}::uuid`, (value) =>
    z.object({ login: z.string() }).parse(value),
  );
  if (row === undefined) throw new Error('the user has no profile');
  return row.login;
}

/**
 * The `local` option `AUTH_MODE=local` picks, with `OWNER_ID`'s default: every request without a person cookie acts as
 * the seeded local developer, found through the same active-person lookup as a signed-in session (spec 014 T008b).
 */
export function localAuthOf(chat: ChatTenant, logger: Logger = quiet()): AuthStrategy {
  return createLocalAuth({ login: LOCAL_OWNER_LOGIN }, { people: () => Promise.resolve(chat.finReader), logger });
}

export interface ChatServer {
  readonly url: URL;
  close(): Promise<void>;
}

// No daily model-call cap: the harnesses' turns never reach one unless a test sets its own
const unlimited = (): Promise<number> => Promise.resolve(Number.MAX_SAFE_INTEGER);

type ServeOptions =Partial<Pick<TurnsRouteOptions, 'promptMaxLength' | 'agentMaxSteps' | 'modelTimeoutMs' | 'dataTools'>> & {
  readonly model: ServiceProviderClient;
  readonly tools?: DataTools;
  /** Limits the route as cli.ts does; unlimited when unset. */
  readonly limiter?: RateLimiter;
  /** The daily model-call cap; unlimited when unset, so no other test depends on how many calls ran before it. */
  readonly modelCallsPerDay?: number;
  /** What each step records as its provider; `fake` when unset (a live eval names the real one). The model is the client's `providerModelKey`. */
  readonly provider?: string;
  /** The time a turn starts at, which sets the day the model is told; the route's own clock when unset. */
  readonly clock?: () => Date;
};

/** The chat service's `POST /turns` on a free port, for the seeded local developer, with a scripted model and tools. */
export async function serveTurns(chat: ChatTenant, options: ServeOptions): Promise<ChatServer> {
  const tools = options.tools ?? scriptedTools();
  const cap = options.modelCallsPerDay;
  const route = turnsRoute({
    database: () => Promise.resolve(chat.chatApp),
    serviceProvider: { id: options.provider ?? 'fake', client: options.model },
    dataTools: options.dataTools ?? (async () => tools),
    appVersion: '0.0.1',
    promptMaxLength: options.promptMaxLength ?? 2000,
    agentMaxSteps: options.agentMaxSteps ?? 3,
    modelTimeoutMs: options.modelTimeoutMs ?? 5000,
    modelCallsPerDay: cap === undefined ? unlimited : () => Promise.resolve(cap),
    surface: SURFACE_OPTIONS,
    logger: quiet(),
    ...(options.clock !== undefined && { clock: options.clock }),
  });
  const server: Server = createAppServer({
    logger: quiet(),
    resolveCaller: localAuthOf(chat).resolve,
    routes: [options.limiter === undefined ? route : rateLimited(route, options.limiter)],
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (address === null || typeof address === 'string') throw new Error('expected a TCP address');
  return {
    url: new URL('/turns', `http://127.0.0.1:${address.port}`),
    async close() {
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

type ActionsServeOptions = {
  readonly tools: DataTools;
  /** The submit's login; tests wrap it to make the transaction fail after the writes. */
  readonly orchestrator?: Database;
  readonly logger?: Logger;
};

/** The chat service's `POST /actions` on a free port, for the seeded local developer, with scripted tools. */
export async function serveActions(chat: ChatTenant, options: ActionsServeOptions): Promise<ChatServer> {
  const orchestrator = options.orchestrator ?? chat.orchestrator;
  const server: Server = createAppServer({
    logger: quiet(),
    resolveCaller: localAuthOf(chat).resolve,
    routes: [
      actionsRoute({
        database: () => Promise.resolve(chat.chatApp),
        orchestrator: () => Promise.resolve(orchestrator),
        dataTools: async () => options.tools,
        appVersion: '0.0.1',
        surface: SURFACE_OPTIONS,
        logger: options.logger ?? quiet(),
      }),
    ],
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (address === null || typeof address === 'string') throw new Error('expected a TCP address');
  return {
    url: new URL('/actions', `http://127.0.0.1:${address.port}`),
    async close() {
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

type ChatServeOptions = {
  /** The tools both a turn and a Refresh read through. */
  readonly tools: DataTools;
  /** Builds the tools for each signed call; `tools` for anyone when unset. Session tests spy on the signing here. */
  readonly dataTools?: (signing: DataSigning) => Promise<DataTools>;
  readonly model?: ServiceProviderClient;
  readonly logger?: Logger;
  /** The sign-in option; the `local` one when unset. Its session routes are registered too. */
  readonly auth?: AuthStrategy;
  /** The server's own log, where its refusals go; quiet when unset. */
  readonly serverLogger?: Logger;
};

/** A server on every chat route, with the route table it registered, so a test can derive what it covers. */
export interface FullChatServer extends ChatServer {
  readonly routes: readonly (Route | PublicRoute)[];
}

/**
 * Every chat route on one free port, as the service wires them (cli.ts): health and the trace relay (relaying
 * nowhere), the sign-in option's session routes, `GET /me`, turns, conversations, Refresh and row history, on fin's
 * datasets and readers. The caller is the seeded local developer unless `auth` is another option. `url` is the
 * server's root.
 */
export async function serveChat(chat: ChatTenant, options: ChatServeOptions): Promise<FullChatServer> {
  const logger = options.logger ?? quiet();
  const base = { appVersion: '0.0.1', logger };
  const auth = options.auth ?? localAuthOf(chat);
  const dataTools = options.dataTools ?? (async () => options.tools);
  const routes: readonly (Route | PublicRoute)[] = [
    ...DEFAULT_ROUTES,
    tracesRoute({ relay: () => Promise.resolve() }),
    ...auth.routes,
    meRoute(),
    turnsRoute({
      ...base,
      database: () => Promise.resolve(chat.chatApp),
      serviceProvider: { id: 'fake', client: options.model ?? scripted([]) },
      dataTools,
      promptMaxLength: 2000,
      agentMaxSteps: 3,
      modelTimeoutMs: 5000,
      modelCallsPerDay: unlimited,
      surface: SURFACE_OPTIONS,
    }),
    ...conversationsRoutes({ database: () => Promise.resolve(chat.chatApp), reader: () => Promise.resolve(chat.finReader), changesSince, appVersion: base.appVersion, surface: SURFACE_OPTIONS }),
    refreshRoute({ ...base, database: () => Promise.resolve(chat.chatApp), dataTools, surface: SURFACE_OPTIONS }),
    historyRoute({ ...base, reader: () => Promise.resolve(chat.finReader), datasets: finDatasets, readHistory: recordHistory }),
  ];
  const server: Server = createAppServer({ logger: options.serverLogger ?? quiet(), resolveCaller: auth.resolve, routes });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (address === null || typeof address === 'string') throw new Error('expected a TCP address');
  return {
    url: new URL(`http://127.0.0.1:${address.port}/`),
    routes,
    async close() {
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

export interface StreamEvent {
  readonly event: string;
  readonly data: unknown;
}

/** One SSE event per blank-line-separated block; `: ping` comments are skipped. */
export function parseEvents(text: string): StreamEvent[] {
  return text
    .split('\n\n')
    .filter((block) => block.startsWith('event: '))
    .map((block) => {
      const [eventLine = '', dataLine = ''] = block.split('\n');
      return { event: eventLine.slice('event: '.length), data: JSON.parse(dataLine.slice('data: '.length)) };
    });
}

/** Posts a turn and reads the whole reply: the status, and the events of a stream. */
export async function postTurn(url: URL, body: unknown): Promise<{ status: number; events: StreamEvent[]; json: unknown }> {
  const reply = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const text = await reply.text();
  const stream = reply.headers.get('content-type')?.startsWith('text/event-stream') === true;
  return { status: reply.status, events: stream ? parseEvents(text) : [], json: stream ? undefined : JSON.parse(text) };
}
