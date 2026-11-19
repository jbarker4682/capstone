import { z } from 'zod';

const TRACE_ID = /^[0-9a-f]{32}$/;
const SPAN_ID = /^[0-9a-f]{16}$/;
const trace = { traceId: z.string().regex(TRACE_ID), spanId: z.string().regex(SPAN_ID) };
const durationMs = z.int().nonnegative();

const conversation = z.strictObject({
  id: z.uuid(),
  title: z.string(),
  titleSource: z.enum(['agent', 'prompt']),
});

const turn = z.strictObject({
  id: z.uuid(),
  conversationId: z.uuid(),
  prompt: z.string(),
  status: z.enum(['answered', 'refused', 'failed', 'timed_out', 'aborted']),
  reason: z.string().nullable(),
  sectionTitle: z.string().nullable(),
  presentationPlan: z.unknown(),
  messages: z.array(z.unknown()),
  traceId: z.string().regex(TRACE_ID),
});

const agentStep = z.strictObject({
  id: z.uuid(),
  turnId: z.uuid(),
  stepNumber: z.int().positive(),
  provider: z.enum(['ollama', 'bedrock', 'fake']),
  model: z.string().min(1),
  messagesSent: z.unknown(),
  rawReply: z.string().nullable(),
  toolCallsRequested: z.unknown(),
  validationOutcome: z.enum(['valid', 'invalid', 'error', 'timeout']).nullable(),
  validationErrors: z.unknown(),
  durationMs,
  ...trace,
});

const toolCall = z.strictObject({
  id: z.uuid(),
  agentStepId: z.uuid(),
  turnId: z.uuid(),
  toolName: z.string().min(1),
  arguments: z.unknown(),
  outcome: z.enum(['ok', 'refused', 'error']),
  resultId: z.string().nullable(),
  errorCode: z.string().nullable(),
  durationMs,
  ...trace,
});

const turnResult = z.strictObject({
  id: z.uuid(),
  turnId: z.uuid(),
  resultId: z.string().min(1),
  toolResult: z.unknown(),
  fingerprint: z.string().regex(/^[0-9a-f]{64}$/),
  asOf: z.iso.datetime({ offset: true }),
  ...trace,
});

/**
 * Everything one turn writes, checked before any SQL (data-model.md persistence protocol): every child belongs to
 * this turn, every tool call to one of its steps, and result ids are unique within the turn. Issues name the field,
 * never a value.
 */
export const turnBundle = z
  .strictObject({
    /** Given only for a turn that starts a conversation. */
    conversation: conversation.optional(),
    turn,
    agentSteps: z.array(agentStep),
    toolCalls: z.array(toolCall),
    turnResults: z.array(turnResult),
  })
  .superRefine((bundle, context) => {
    const turnId = bundle.turn.id;
    if (bundle.conversation !== undefined && bundle.conversation.id !== bundle.turn.conversationId) {
      context.addIssue({ code: 'custom', path: ['turn', 'conversationId'], message: 'is not the new conversation' });
    }
    const children: readonly (readonly [string, readonly { readonly turnId: string }[]])[] = [
      ['agentSteps', bundle.agentSteps],
      ['toolCalls', bundle.toolCalls],
      ['turnResults', bundle.turnResults],
    ];
    for (const [name, rows] of children) {
      rows.forEach((row, index) => {
        if (row.turnId !== turnId) context.addIssue({ code: 'custom', path: [name, index, 'turnId'], message: 'is not this turn' });
      });
    }
    const steps = new Set(bundle.agentSteps.map((step) => step.id));
    bundle.toolCalls.forEach((call, index) => {
      if (!steps.has(call.agentStepId)) context.addIssue({ code: 'custom', path: ['toolCalls', index, 'agentStepId'], message: 'is not a step of this turn' });
    });
    const seen = new Set<string>();
    bundle.turnResults.forEach((result, index) => {
      if (seen.has(result.resultId)) context.addIssue({ code: 'custom', path: ['turnResults', index, 'resultId'], message: 'is repeated' });
      seen.add(result.resultId);
    });
  });
export type TurnBundle = z.infer<typeof turnBundle>;
