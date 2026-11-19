import { randomBytes, randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import { Writable } from 'node:stream';
import { auditChat, CHAT_WRITER, chatDomain } from 'platform-shared-chat-data';
import { changesSince, FIN_READER, FIN_WRITER, finDatasets, finDomain, recordHistory } from 'platform-shared-fin-data';
import {
  groupsOf,
  iamDomain,
  LOCAL_USER_ID,
  orchestrationsOf,
  orderDomains,
  REQUIRED_EXTENSIONS,
  SYSTEM_AUDIT_USER_ID,
  SYSTEM_DB_MIGRATE_USER_ID,
  withDataContext,
} from 'platform-shared-iam-data';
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
import type { AuditEvent, ColumnMetadata, RowsResult } from 'runtime-agnostic-shared-data-contracts';
import type { ChatRequest, ChatResponse, ModelClient } from 'runtime-agnostic-shared-model-contracts';
import { createTestTenant, type TestTenant } from 'tools-test-isolated/postgres';
import type { SurfaceOptions } from '../../src/a2ui/build-surface.ts';
import { actionsRoute } from '../../src/api/actions.ts';
import { conversationsRoutes } from '../../src/api/conversations.ts';
import { historyRoute } from '../../src/api/history.ts';
import { ownerFromSetting } from '../../src/api/owner.ts';
import { rateLimited, type RateLimiter } from '../../src/api/rate-limit.ts';
import { refreshRoute } from '../../src/api/refresh.ts';
import { turnsRoute, type TurnsRouteOptions } from '../../src/api/turns.ts';
import type { DataTools, ToolOutcome } from '../../src/agent/data-tools.ts';
import type { Model } from '../../src/model.ts';
import { publishedActions } from '../../src/published-actions.ts';
import { createAppServer } from '../../src/server.ts';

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
  const context = { 'ctx.user_id': MIGRATION.userId, 'ctx.app_id': MIGRATION.appId, 'ctx.app_version': MIGRATION.appVersion, 'ctx.trace_id': traceId() };
  await withSettings(migrator, context, async (tx) => {
    await tx.execute(sql`INSERT INTO iam.users (id, kind) VALUES (${otherUser}::uuid, 'person')`);
    await tx.execute(sql`INSERT INTO iam.user_profiles (user_id, display_name) VALUES (${otherUser}::uuid, 'Second user')`);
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
 * settings, fin's datasets, and the actions they publish.
 */
export const SURFACE_OPTIONS: SurfaceOptions = { currency: 'USD', timeZone: 'America/New_York', datasets: finDatasets, actions: publishedActions(finDatasets) };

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

export type Reply = ChatResponse | ((request: ChatRequest) => Promise<ChatResponse>);

/** A model that answers each call with the next reply; a function reply sees the request, its signal included. */
export function scripted(replies: Reply[]): ModelClient {
  return {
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

export const callTool = (name = 'query_dataset'): ChatResponse => ({ content: '', toolCalls: [{ id: 'c1', name, arguments: { dataset: 'expenses' } }] });
export const done: ChatResponse = { content: 'found it', toolCalls: [] };
export const planOf = (value: unknown): ChatResponse => ({ content: JSON.stringify(value), toolCalls: [] });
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

export interface ChatServer {
  readonly url: URL;
  close(): Promise<void>;
}

type ServeOptions = Partial<Pick<TurnsRouteOptions, 'promptMaxLength' | 'agentMaxSteps' | 'modelTimeoutMs' | 'dataTools'>> & {
  readonly model: ModelClient;
  readonly tools?: DataTools;
  /** Limits the route as cli.ts does; unlimited when unset. */
  readonly limiter?: RateLimiter;
  /** What each step records as its provider and model; `fake` and `fake-model` when unset (a live eval names the real one). */
  readonly provider?: Model['provider'];
  readonly modelName?: string;
};

/** The chat service's `POST /turns` on a free port, for the seeded local developer, with a scripted model and tools. */
export async function serveTurns(chat: ChatTenant, options: ServeOptions): Promise<ChatServer> {
  const tools = options.tools ?? scriptedTools();
  const route = turnsRoute({
    database: () => chat.chatApp,
    model: () => ({ client: options.model, provider: options.provider ?? 'fake', model: options.modelName ?? 'fake-model' }),
    dataTools: options.dataTools ?? (async () => tools),
    appVersion: '0.0.1',
    promptMaxLength: options.promptMaxLength ?? 2000,
    agentMaxSteps: options.agentMaxSteps ?? 3,
    modelTimeoutMs: options.modelTimeoutMs ?? 5000,
    surface: SURFACE_OPTIONS,
    logger: quiet(),
  });
  const server: Server = createAppServer({
    logger: quiet(),
    ownerOf: ownerFromSetting(LOCAL_USER_ID),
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
    ownerOf: ownerFromSetting(LOCAL_USER_ID),
    routes: [
      actionsRoute({
        database: () => chat.chatApp,
        orchestrator: () => orchestrator,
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
  readonly model?: ModelClient;
  readonly logger?: Logger;
};

/**
 * Every chat route on one free port, for the seeded local developer, as the service wires them (cli.ts): turns,
 * conversations, Refresh, and row history, on fin's datasets and readers. `url` is the server's root.
 */
export async function serveChat(chat: ChatTenant, options: ChatServeOptions): Promise<ChatServer> {
  const logger = options.logger ?? quiet();
  const base = { appVersion: '0.0.1', logger };
  const server: Server = createAppServer({
    logger: quiet(),
    ownerOf: ownerFromSetting(LOCAL_USER_ID),
    routes: [
      turnsRoute({
        ...base,
        database: () => chat.chatApp,
        model: () => ({ client: options.model ?? scripted([]), provider: 'fake', model: 'fake-model' }),
        dataTools: async () => options.tools,
        promptMaxLength: 2000,
        agentMaxSteps: 3,
        modelTimeoutMs: 5000,
        surface: SURFACE_OPTIONS,
      }),
      ...conversationsRoutes({ database: () => chat.chatApp, reader: () => chat.finReader, changesSince, appVersion: base.appVersion, surface: SURFACE_OPTIONS }),
      refreshRoute({ ...base, database: () => chat.chatApp, dataTools: async () => options.tools, surface: SURFACE_OPTIONS }),
      historyRoute({ ...base, reader: () => chat.finReader, datasets: finDatasets, readHistory: recordHistory }),
    ],
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (address === null || typeof address === 'string') throw new Error('expected a TCP address');
  return {
    url: new URL(`http://127.0.0.1:${address.port}/`),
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
