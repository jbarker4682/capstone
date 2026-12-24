import { randomBytes, randomUUID } from 'node:crypto';
import {
  groupsOf,
  iamDomain,
  insertRow,
  orderDomains,
  REQUIRED_EXTENSIONS,
  roles,
  SYSTEM_DB_MIGRATE_USER_ID,
  titles,
  withDataContext,
} from 'platform-shared-iam-data';
import { lookupRows } from 'platform-shared-iam-data/schema';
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
  type Queryable,
} from 'platform-shared-postgres';
import { createTestTenant, type TestTenant } from 'tools-test-isolated/postgres';
import { CHAT_WRITER, chatDomain, turnEvents } from '../../src/index.ts';

export const traceId = (): string => randomBytes(16).toString('hex');
export const spanId = (): string => randomBytes(8).toString('hex');

const MIGRATION = { userId: SYSTEM_DB_MIGRATE_USER_ID, appId: 'platform-db-migrate-app', appVersion: '0.1.0' };

/** A migrated test tenant with iam and chat, a database per login, and a second person beside the seeded local developer. */
export interface ChatTestTenant {
  readonly tenant: TestTenant;
  readonly migrator: Database;
  readonly chatApp: Database;
  readonly auditor: Database;
  /** The second user's id; their display name is `Second user`. */
  readonly otherUser: string;
  /** Closes every database, then drops the tenant. */
  close(): Promise<void>;
}

/** Each login of the tenant's groups, created once per test file in `beforeAll`. */
export async function chatTestTenant(): Promise<ChatTestTenant> {
  const domains = orderDomains([iamDomain, chatDomain]);
  const tenant = await createTestTenant({ groups: groupsOf(domains), bootstrap: bootstrapTenant, names: tenantRoleNames });
  const migratorLogin = tenant.logins[DB_MIGRATOR_BASE];
  const chatAppLogin = tenant.logins[baseOfGroup(CHAT_WRITER)];
  const auditorLogin = tenant.logins[baseOfGroup(AUDIT_READER)];
  if (migratorLogin === undefined || chatAppLogin === undefined || auditorLogin === undefined) {throw new Error('the test tenant lacks a login');}
  const migrator = createDatabase(migratorLogin);
  const chatApp = createDatabase(chatAppLogin);
  const auditor = createDatabase(auditorLogin);
  for (const domain of domains) {
    await migrate(migrator, { folder: domain.migrations, domain: domain.name, identity: { ...MIGRATION, traceId: traceId() }, extensions: REQUIRED_EXTENSIONS });
  }
  const otherUser = randomUUID();
  // Any declared role and title: the profile's role_id and title_id must name a row
  const [role] = lookupRows(roles);
  const [title] = lookupRows(titles);
  if (role === undefined || title === undefined) {throw new Error('iam declares no role or no title');}
  const context = { 'ctx.user_id': MIGRATION.userId, 'ctx.app_id': MIGRATION.appId, 'ctx.app_version': MIGRATION.appVersion, 'ctx.trace_id': traceId() };
  await withSettings(migrator, context, async (tx) => {
    await tx.execute(sql`INSERT INTO iam.users (id, kind) VALUES (${otherUser}::uuid, 'person')`);
    await tx.execute(
      sql`INSERT INTO iam.user_profiles (user_id, display_name, login, role_id, title_id)
        VALUES (${otherUser}::uuid, 'Second user', 'second.user', ${role.key}, ${title.key})`,
    );
  });
  return {
    tenant,
    migrator,
    chatApp,
    auditor,
    otherUser,
    async close() {
      for (const db of [auditor, chatApp, migrator]) {await db.close();}
      await tenant.drop();
    },
  };
}

/** Runs `work` on `db` in a request context for `userId` and `trace`, as the chat service would. */
export function as<T>(db: Database, userId: string, work: (tx: Queryable) => Promise<T>, trace = traceId()): Promise<T> {
  return withDataContext(db, { userId, appId: 'platform-chat-app', appVersion: '0.1.0', traceId: trace }, work);
}

/** A whole answered turn that starts a new conversation, every row with `trace`. */
export function newTurn(trace = traceId()) {
  const conversationId = randomUUID();
  const turnId = randomUUID();
  const stepId = randomUUID();
  const ids = { traceId: trace, spanId: spanId() };
  return {
    conversation: { id: conversationId, title: 'Spending by month', titleSource: 'agent' },
    turn: {
      id: turnId,
      conversationId,
      prompt: 'How much did I spend each month?',
      status: 'answered',
      reason: null,
      sectionTitle: null,
      presentationPlan: { outcome: 'answered', title: 'Spending by month', components: [] },
      messages: [],
      traceId: trace,
    },
    agentSteps: [
      {
        id: stepId,
        turnId,
        stepNumber: 1,
        provider: 'fake',
        model: 'fake-model',
        messagesSent: [{ role: 'user', content: 'How much did I spend each month?' }],
        rawReply: null,
        toolCallsRequested: [{ id: 'c1', name: 'aggregate_dataset', arguments: {} }],
        validationOutcome: null,
        validationErrors: null,
        durationMs: 5,
        ...ids,
      },
    ],
    toolCalls: [
      {
        id: randomUUID(),
        agentStepId: stepId,
        turnId,
        toolName: 'aggregate_dataset',
        arguments: { dataset: 'expenses' },
        outcome: 'ok',
        resultId: 'r1',
        errorCode: null,
        durationMs: 2,
        ...ids,
      },
    ],
    turnResults: [
      { id: randomUUID(), turnId, resultId: 'r1', toolResult: { kind: 'summary' }, fingerprint: 'c'.repeat(64), asOf: '2026-11-14T12:00:00Z', ...ids },
    ],
  };
}

/** The user's submit of one Form of `turnId`, with the values as sent, with `trace`. */
export function turnEvent(turnId: string, trace = traceId()) {
  return {
    id: randomUUID(),
    turnId,
    componentId: 'c2',
    kind: 'submitted',
    actionName: 'addExpense',
    payload: { spentOn: '2026-11-14', description: 'Lunch', categoryId: 'Food', amount: '12.50' },
    traceId: trace,
    spanId: spanId(),
  };
}

/** Writes one turn event as the unit of work's `recordTurnEvent` item does: one row, its owner the context's user. */
export const recordEvent = (event: Readonly<Record<string, unknown>>) => (tx: Queryable) => insertRow(tx, turnEvents, event);
