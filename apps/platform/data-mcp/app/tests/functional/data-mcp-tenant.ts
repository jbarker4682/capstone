import { randomBytes, randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import { Writable } from 'node:stream';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { FIN_READER, FIN_WRITER, finDomain, ROLE_KEYS, roleAccessOf } from 'platform-shared-fin-data';
import {
  createReplayCache,
  groupsOf,
  iamDomain,
  orderDomains,
  REQUIRED_EXTENSIONS,
  signInternalContext,
  SYSTEM_DB_MIGRATE_USER_ID,
  withDataContext,
} from 'platform-shared-iam-data';
import { createLogger, type Logger } from 'platform-shared-logging';
import {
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
import { createTestTenant, type TestTenant } from 'tools-test-isolated/postgres';
import { MCP_PATH, mcpRoute } from '../../src/mcp-route.ts';
import { createAppServer } from '../../src/server.ts';
import { clientTransport } from './client-transport.ts';

export const traceId = (): string => randomBytes(16).toString('hex');
const freshTraceparent = (): string => `00-${traceId()}-${randomBytes(8).toString('hex')}-01`;

const MIGRATION = { userId: SYSTEM_DB_MIGRATE_USER_ID, appId: 'platform-db-migrate-app', appVersion: '0.1.0' };

/** One expense as the tests seed it; amounts are decimal strings, as the contract carries them. */
export interface SeededExpense {
  readonly userId: string;
  readonly spentOn: string;
  readonly description: string;
  readonly categoryId: string;
  readonly amount: string;
}

/** A migrated iam + fin tenant, its expenses, and the MCP service on a free port, reading as `fin_rdr_lgn`. */
export interface DataMcpTenant {
  readonly tenant: TestTenant;
  /** The second user's id, beside the seeded local developer. */
  readonly otherUser: string;
  readonly url: URL;
  readonly secret: Uint8Array;
  /**
   * An MCP client whose every request is signed for `userId` acting as a role with access in fin, as platform-chat-app
   * signs them: `traceparent` (a fresh one when unset) both in the signed context and in the plain header.
   */
  client(userId: string, traceparent?: string): Promise<Client>;
  /** How many times the service asked for its database pool, which it does only when a tool reads. */
  databaseRequests(): number;
  close(): Promise<void>;
}

const quiet = () => createLogger({ name: 'test', level: 'error', stream: new Writable({ write: (_chunk, _encoding, done) => done() }) });

export interface DataMcpTenantOptions {
  readonly tableRowLimit: number;
  readonly expenses: (otherUser: string) => readonly SeededExpense[];
  /** The tools' logger; quiet when unset. */
  readonly logger?: Logger;
}

export async function dataMcpTenant(options: DataMcpTenantOptions): Promise<DataMcpTenant> {
  const domains = orderDomains([iamDomain, finDomain]);
  const tenant = await createTestTenant({ groups: groupsOf(domains), bootstrap: bootstrapTenant, names: tenantRoleNames });
  const migratorLogin = tenant.logins[DB_MIGRATOR_BASE];
  const writerLogin = tenant.logins[baseOfGroup(FIN_WRITER)];
  const readerLogin = tenant.logins[baseOfGroup(FIN_READER)];
  if (migratorLogin === undefined || writerLogin === undefined || readerLogin === undefined) {throw new Error('the test tenant lacks a login');}
  const migrator = createDatabase(migratorLogin);
  const writer = createDatabase(writerLogin);
  const reader: Database = createDatabase({ ...readerLogin, readOnly: true });
  for (const domain of domains) {
    await migrate(migrator, { folder: domain.migrations, domain: domain.name, identity: { ...MIGRATION, traceId: traceId() }, extensions: REQUIRED_EXTENSIONS });
  }
  const otherUser = randomUUID();
  const context = { 'ctx.user_id': MIGRATION.userId, 'ctx.app_id': MIGRATION.appId, 'ctx.app_version': MIGRATION.appVersion, 'ctx.trace_id': traceId() };
  await withSettings(migrator, context, async (tx) => {
    await tx.execute(sql`INSERT INTO iam.users (id, kind) VALUES (${otherUser}::uuid, 'person')`);
  });
  for (const expense of options.expenses(otherUser)) {
    await withDataContext(writer, { userId: expense.userId, appId: 'platform-chat-app', appVersion: '0.1.0', traceId: traceId() }, (tx) =>
      tx.execute(
        sql`INSERT INTO fin.expenses (spent_on, description, category_id, amount)
            VALUES (${expense.spentOn}, ${expense.description}, ${expense.categoryId}, ${expense.amount})`,
      ),
    );
  }

  const secret = randomBytes(32);
  let databaseRequests = 0;
  const server: Server = createAppServer({
    logger: quiet(),
    routes: {
      [MCP_PATH]: mcpRoute({
        secrets: async () => [secret],
        database: () => {
          databaseRequests += 1;
          return Promise.resolve(reader);
        },
        replayCache: createReplayCache(),
        // As main.ts composes it: fin's role access, derived from its schema declaration
        roleAccess: roleAccessOf,
        appVersion: '0.0.1',
        tableRowLimit: options.tableRowLimit,
        logger: options.logger ?? quiet(),
      }),
    },
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (address === null || typeof address === 'string') {throw new Error('expected a TCP address');}
  const url = new URL(MCP_PATH, `http://127.0.0.1:${address.port}`);
  const clients: Client[] = [];

  return {
    tenant,
    otherUser,
    url,
    secret,
    async client(userId, traceparent = freshTraceparent()) {
      const [role] = ROLE_KEYS;
      if (role === undefined) {throw new Error('fin gives no role access');}
      // Signs the exact method, path and body of each request, as the chat service's signing fetch does
      const signing = (input: string | URL, init?: RequestInit): Promise<Response> => {
        const target = new URL(input);
        const body = typeof init?.body === 'string' ? init.body : '';
        const method = init?.method ?? 'GET';
        const headers = new Headers(init?.headers);
        for (const [name, value] of Object.entries(signInternalContext({ userId, role, traceparent, method, path: target.pathname, body }, { secret }))) {
          headers.set(name, value);
        }
        // The plain header too, as the chat service sends it, so the service's server span joins the same trace
        headers.set('traceparent', traceparent);
        return fetch(target, { ...init, headers });
      };
      const client = new Client({ name: 'functional-test', version: '0.0.1' });
      await client.connect(clientTransport(new StreamableHTTPClientTransport(url, { fetch: signing })));
      clients.push(client);
      return client;
    },
    databaseRequests: () => databaseRequests,
    async close() {
      for (const client of clients) {await client.close();}
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
      for (const db of [reader, writer, migrator]) {await db.close();}
      await tenant.drop();
    },
  };
}
