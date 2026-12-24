import { insertRow } from 'platform-shared-iam-data';
import type { Queryable } from 'platform-shared-postgres';
import { agentSteps, conversations, toolCalls, turnResults, turns } from '../schema/index.ts';
import { turnBundle } from './turn-bundle.ts';

/**
 * Writes a finished turn: its conversation when the turn starts one, then the turn, its steps, tool calls, and
 * results, parents first, in the caller's one transaction (data-model.md persistence protocol), so a failing row rolls
 * the whole turn back. The bundle is checked before any SQL; run it inside `withDataContext`.
 */
export async function recordTurn(tx: Queryable, input: unknown): Promise<{ readonly conversationId: string; readonly turnId: string }> {
  const bundle = turnBundle.parse(input);
  if (bundle.conversation !== undefined) {await insertRow(tx, conversations, bundle.conversation);}
  await insertRow(tx, turns, bundle.turn);
  for (const step of bundle.agentSteps) {await insertRow(tx, agentSteps, step);}
  for (const call of bundle.toolCalls) {await insertRow(tx, toolCalls, call);}
  for (const result of bundle.turnResults) {await insertRow(tx, turnResults, { ...result, reason: 'answer' });}
  return { conversationId: bundle.turn.conversationId, turnId: bundle.turn.id };
}
