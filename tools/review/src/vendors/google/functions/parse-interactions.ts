import { isRecord } from '../../../functions/is-record.ts';
import { NO_USAGE, CUT_AT_LIMIT } from '../../constants.ts';
import { errorText } from '../../functions/error-text.ts';
import { failedReply } from '../../functions/failed-reply.ts';
import { nothingSeen } from '../../functions/nothing-seen.ts';
import { numberAt } from '../../functions/number-at.ts';
import { streamEvents } from '../../functions/stream-events.ts';
import { textAt } from '../../functions/text-at.ts';
import type { Usage, Reply, Seen, Billed } from '../../types.ts';
import { geminiErrorDecision } from './gemini-error-decision.ts';

function interactionsUsage(value: unknown): Usage {
  const usage = isRecord(value) ? value : {};
  const cached = numberAt(usage, 'total_cached_tokens');
  return {
    input: numberAt(usage, 'total_input_tokens'),
    output: numberAt(usage, 'total_output_tokens'),
    reasoning: numberAt(usage, 'total_thought_tokens'),
    ...(cached === undefined ? {} : { cached }),
  };
}

// The text of a model_output step.start, where the answer's first text can come (interactions-breaking-changes-
// may-2026.md L653-654): `text`, or `content` as one text part or a list of them.
function stepText(step: Record<string, unknown>): string {
  if (typeof step['text'] === 'string') {return step['text'];}
  const content = step['content'];
  if (isRecord(content)) {return typeof content['text'] === 'string' ? content['text'] : '';}
  const parts: unknown[] = Array.isArray(content) ? content : [];
  return parts.map((part) => (isRecord(part) && part['type'] === 'text' && typeof part['text'] === 'string' ? part['text'] : '')).join('');
}

// The answer from a streamed Interactions API reply (#130): thought summaries, then the answer in step.start and
// step.delta events of type text, then interaction.completed with the model, the final status and the usage.
// Every event is read to the end, so usage reported after an error event is kept.
export function parseInteractions(body: string): Reply {
  const parsed = streamEvents(body);
  if (!parsed.ok) {
    return failedReply({
      seen: nothingSeen(undefined),
      problem: parsed.problem,
      outcome: 'bad-answer',
      allowance: 0,
      billed: 'maybe',
    });
  }
  let content = '';
  let id: string | undefined;
  let createdModel: string | undefined;
  let usage = NO_USAGE;
  let rawUsage: unknown;
  let lastStatus: string | undefined;
  let errors: unknown;
  let streamError: unknown;
  let completed: Record<string, unknown> | undefined;
  for (const event of parsed.events) {
    const type = event['event_type'];
    const delta = isRecord(event['delta']) ? event['delta'] : {};
    const interaction = isRecord(event['interaction']) ? event['interaction'] : {};
    const step = isRecord(event['step']) ? event['step'] : {};
    id = textAt(interaction, 'id') ?? textAt(event, 'interaction_id') ?? id;
    // interaction.completed can come without `model` (interactions-breaking-changes-may-2026.md L663);
    // interaction.created "Contains the interaction ID, model, and initial status" (streaming.md L215).
    if (type === 'interaction.created') {createdModel = textAt(interaction, 'model') ?? createdModel;}
    // Usage is cumulative: the latest report is the whole, never a part to add (long-decode.md L414).
    const reported = isRecord(interaction['usage']) ? interaction['usage'] : isRecord(event['usage']) ? event['usage'] : undefined;
    if (reported !== undefined) {
      rawUsage = reported;
      usage = interactionsUsage(reported);
    }
    if (type === 'interaction.status_update') {lastStatus = textAt(event, 'status') ?? textAt(interaction, 'status') ?? lastStatus;}
    const faults = interaction['errors'];
    if (Array.isArray(faults) && faults.length > 0) {errors = faults;}
    if (type === 'step.start' && step['type'] === 'model_output') {content += stepText(step);}
    if (type === 'step.delta' && delta['type'] === 'text' && typeof delta['text'] === 'string') {content += delta['text'];}
    if ((type === 'error' || event['error'] !== undefined) && streamError === undefined) {streamError = event['error'];}
    if (type === 'interaction.completed') {completed = interaction;}
  }
  const seen: Seen = { usage, rawUsage, id, ...(errors === undefined ? {} : { errors }) };
  if (streamError !== undefined) {
    const code = isRecord(streamError) ? textAt(streamError, 'code') : undefined;
    const decision = geminiErrorDecision(code, undefined, true);
    return failedReply({
      seen,
      problem: `the stream reported an error: ${errorText(streamError)}`,
      outcome: decision.outcome,
      allowance: decision.allowance,
      billed: 'maybe',
      code,
    });
  }
  if (completed !== undefined) {
    const status = textAt(completed, 'status');
    if (status === 'incomplete') {
      return failedReply({
        seen,
        problem: CUT_AT_LIMIT,
        outcome: 'cut',
        allowance: 0,
        billed: 'yes',
        code: 'incomplete',
      });
    }
    // "Retry the request. If it fails again, share the interaction `id` with support" (long-decode.md L376); the
    // work done is billed (L421).
    if (status === 'failed') {
      return failedReply({
        seen,
        problem: 'the interaction ended failed',
        outcome: 'failed',
        allowance: 1,
        billed: 'yes',
        code: 'failed',
      });
    }
    if (status === 'cancelled') {
      return failedReply({
        seen,
        problem: 'the interaction ended cancelled',
        outcome: 'cancelled',
        allowance: 0,
        billed: 'yes',
        code: 'cancelled',
      });
    }
    if (status !== 'completed') {
      return failedReply({
        seen,
        problem: `the interaction ended ${errorText(completed['status'])}`,
        outcome: 'incomplete',
        allowance: 0,
        billed: 'yes',
        code: status,
      });
    }
    if (content === '') {
      return failedReply({
        seen,
        problem: 'the reply has no answer',
        outcome: 'no-answer',
        allowance: 0,
        billed: 'yes',
      });
    }
    return { ok: true, content, model: textAt(completed, 'model') ?? createdModel, outcome: 'ok', billed: 'yes', ...seen };
  }
  // A stream that stopped after a terminal status_update ends as that status said.
  const partBilled: Billed = rawUsage !== undefined ? 'yes' : 'maybe';
  if (lastStatus === 'failed') {
    return failedReply({
      seen,
      problem: 'the interaction ended failed',
      outcome: 'failed',
      allowance: 1,
      billed: partBilled,
      code: 'failed',
    });
  }
  if (lastStatus === 'incomplete') {
    return failedReply({
      seen,
      problem: CUT_AT_LIMIT,
      outcome: 'cut',
      allowance: 0,
      billed: partBilled,
      code: 'incomplete',
    });
  }
  if (lastStatus === 'cancelled') {
    return failedReply({
      seen,
      problem: 'the interaction ended cancelled',
      outcome: 'cancelled',
      allowance: 0,
      billed: partBilled,
      code: 'cancelled',
    });
  }
  return failedReply({
    seen,
    problem: 'the stream ended before the answer was finished',
    outcome: 'dropped',
    allowance: 4,
    billed: 'maybe',
  });
}
