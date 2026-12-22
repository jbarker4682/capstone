import { isRecord } from '../../../functions/is-record.ts';
import { CUT_AT_LIMIT } from '../../constants.ts';
import { errorText } from '../../functions/error-text.ts';
import { failedReply } from '../../functions/failed-reply.ts';
import { nothingSeen } from '../../functions/nothing-seen.ts';
import { numberAt } from '../../functions/number-at.ts';
import { streamEvents } from '../../functions/stream-events.ts';
import { textAt } from '../../functions/text-at.ts';
import type { Usage, Reply, Billed } from '../../types.ts';

function responsesUsage(value: unknown): Usage {
  const usage = isRecord(value) ? value : {};
  const details = isRecord(usage['output_tokens_details']) ? usage['output_tokens_details'] : {};
  const inputDetails = isRecord(usage['input_tokens_details']) ? usage['input_tokens_details'] : {};
  const cached = numberAt(inputDetails, 'cached_tokens');
  return {
    input: numberAt(usage, 'input_tokens'),
    output: numberAt(usage, 'output_tokens'),
    reasoning: numberAt(details, 'reasoning_tokens'),
    ...(cached === undefined ? {} : { cached }),
  };
}

// The text and refusal parts of a completed response's output messages: `output_text`, or `{"type": "refusal",
// "refusal": "The reason for the refusal."}` (https://docs.x.ai/openapi.json,
// #/components/schemas/OutputMessageContent/oneOf/1).
function completedContent(output: unknown): { text: string; refusal: string } {
  const parts = { text: '', refusal: '' };
  const items: unknown[] = Array.isArray(output) ? output : [];
  for (const item of items) {
    const content: unknown = isRecord(item) ? item['content'] : undefined;
    const pieces: unknown[] = Array.isArray(content) ? content : [];
    for (const piece of pieces) {
      if (!isRecord(piece)) {continue;}
      if (piece['type'] === 'refusal' && typeof piece['refusal'] === 'string') {parts.refusal += piece['refusal'];}
      if (piece['type'] === 'output_text' && typeof piece['text'] === 'string') {parts.text += piece['text'];}
    }
  }
  return parts;
}

// The answer from a streamed Responses API reply: the text in response.output_text.delta events, then
// response.completed with the model and usage ("the final `response.completed` event carries the full response",
// best-practices.md L257); response.incomplete, response.failed, or error end it early.
export function parseResponses(body: string): Reply {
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
  let refusal = '';
  let id: string | undefined;
  for (const event of parsed.events) {
    const type = event['type'];
    const response = isRecord(event['response']) ? event['response'] : {};
    id = textAt(response, 'id') ?? id;
    const seen = { usage: responsesUsage(response['usage']), rawUsage: response['usage'], id };
    const billed: Billed = seen.rawUsage !== undefined ? 'yes' : 'maybe';
    if (type === 'response.output_text.delta' && typeof event['delta'] === 'string') {content += event['delta'];}
    if (type === 'response.refusal.delta' && typeof event['delta'] === 'string') {refusal += event['delta'];}
    // A failure after the 200 is an infrastructure failure, retried like a 5xx (owner decision D1, C-K10).
    if (type === 'error') {
      return failedReply({
        seen,
        problem: `the stream reported an error: ${errorText(event['message'] ?? event['error'])}`,
        outcome: 'server-error',
        allowance: 4,
        billed,
        code: textAt(isRecord(event['error']) ? event['error'] : event, 'code'),
      });
    }
    if (type === 'response.failed') {
      return failedReply({
        seen,
        problem: `the stream reported an error: ${errorText(response['error'])}`,
        outcome: 'server-error',
        allowance: 4,
        billed,
        code: textAt(isRecord(response['error']) ? response['error'] : {}, 'code'),
      });
    }
    // "treat responses with `status: "incomplete"` as truncated" (best-practices.md L263): never sent again.
    if (type === 'response.incomplete') {
      const details = isRecord(response['incomplete_details']) ? response['incomplete_details'] : {};
      const reason = textAt(details, 'reason');
      const cut = reason === 'max_output_tokens';
      return failedReply({
        seen,
        problem: cut ? CUT_AT_LIMIT : `the answer is incomplete: ${errorText(details['reason'])}`,
        outcome: cut ? 'cut' : reason === 'content_filter' ? 'blocked' : 'incomplete',
        allowance: 0,
        billed,
        code: reason,
      });
    }
    if (type === 'response.completed') {
      const parts = completedContent(response['output']);
      // The final response repeats what the deltas streamed; it is read only when they sent nothing.
      if (refusal === '') {refusal = parts.refusal;}
      if (content === '') {content = parts.text;}
      if (refusal !== '') {return { ok: false, problem: `the model refused: ${refusal}`, outcome: 'refused', code: 'refusal', allowance: 0, billed: 'yes', refusal, ...seen };}
      if (content === '') {
        return failedReply({
          seen,
          problem: 'the reply has no answer',
          outcome: 'no-answer',
          allowance: 0,
          billed: 'yes',
        });
      }
      return { ok: true, content, model: textAt(response, 'model'), outcome: 'ok', billed: 'yes', ...seen };
    }
  }
  return failedReply({
    seen: nothingSeen(id),
    problem: 'the stream ended before the answer was finished',
    outcome: 'dropped',
    allowance: 4,
    billed: 'maybe',
  });
}
