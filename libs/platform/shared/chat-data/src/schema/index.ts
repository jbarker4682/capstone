// The chat schema entry, read by tools-schema and drizzle-kit (contracts/schema-dsl.md)
import { chat } from './domain.ts';

export { domainHelperObjects, helperObjects, lookupRows, lookupSql, requiredTables } from 'platform-shared-iam-data/schema';
export const chatSchema = chat.schema;
export { agentSteps } from './agent-steps.ts';
export { conversationChanges, conversations } from './conversations.ts';
export { toolCalls } from './tool-calls.ts';
export { turnEvents } from './turn-events.ts';
export { turnResults } from './turn-results.ts';
export { turns } from './turns.ts';
