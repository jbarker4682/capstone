import { randomUUID } from 'node:crypto';
import { turnBundle } from '../turn-bundle.ts';

const trace = { traceId: 'a'.repeat(32), spanId: 'b'.repeat(16) };

function bundle() {
  const conversationId = randomUUID();
  const turnId = randomUUID();
  const stepId = randomUUID();
  return {
    conversation: { id: conversationId, title: 'Spending', titleSource: 'agent' },
    turn: {
      id: turnId,
      conversationId,
      prompt: 'How much did I spend?',
      status: 'answered',
      reason: null,
      sectionTitle: null,
      presentationPlan: { outcome: 'answered' },
      messages: [],
      traceId: trace.traceId,
    },
    agentSteps: [
      {
        id: stepId,
        turnId,
        stepNumber: 1,
        provider: 'fake',
        model: 'm',
        messagesSent: [],
        rawReply: '{}',
        toolCallsRequested: null,
        validationOutcome: null,
        validationErrors: null,
        durationMs: 3,
        ...trace,
      },
    ],
    toolCalls: [
      {
        id: randomUUID(),
        agentStepId: stepId,
        turnId,
        toolName: 'query_dataset',
        arguments: {},
        outcome: 'ok',
        resultId: 'r1',
        errorCode: null,
        durationMs: 1,
        ...trace,
      },
    ],
    turnResults: [
      { id: randomUUID(), turnId, resultId: 'r1', toolResult: {}, fingerprint: 'c'.repeat(64), asOf: '2026-11-14T12:00:00Z', ...trace },
    ],
  };
}

const issuePaths = (input: unknown) => {
  const result = turnBundle.safeParse(input);
  return result.success ? [] : result.error.issues.map((issue) => issue.path.join('.'));
};

describe('turnBundle', () => {
  it('accepts a whole turn', () => {
    expect(issuePaths(bundle())).toEqual([]);
  });

  it('refuses a child of another turn', () => {
    const input = bundle();
    const [step] = input.agentSteps;
    if (step !== undefined) {step.turnId = randomUUID();}
    expect(issuePaths(input)).toContain('agentSteps.0.turnId');
  });

  it('refuses a tool call of a step that is not in the turn', () => {
    const input = bundle();
    const [call] = input.toolCalls;
    if (call !== undefined) {call.agentStepId = randomUUID();}
    expect(issuePaths(input)).toEqual(['toolCalls.0.agentStepId']);
  });

  it('refuses a repeated result id', () => {
    const input = bundle();
    const [result] = input.turnResults;
    if (result !== undefined) {input.turnResults.push({ ...result, id: randomUUID() });}
    expect(issuePaths(input)).toEqual(['turnResults.1.resultId']);
  });

  it('refuses a new conversation that is not the turn’s', () => {
    const input = bundle();
    input.conversation.id = randomUUID();
    expect(issuePaths(input)).toEqual(['turn.conversationId']);
  });
});
