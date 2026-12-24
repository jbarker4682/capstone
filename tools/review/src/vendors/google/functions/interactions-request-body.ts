import type { ReviewRequestInput } from '../../types.ts';

// The output cap of one streamed Interactions call, thinking included: "`background: false`, `max_output_tokens`
// not set | 65,536 tokens" (https://aistudio.google.com/docs/long-decode.md, Output limits; #134). It is sent
// anyway so the request names it. The 32,768 that `gemini-api models get` reports is a non-streamed call's cap.
// There is no separate thinking budget: `thinking_budget` in generation_config is refused (400, #132).
const GEMINI_OUTPUT_LIMIT = 65536;

// Fixed decoding seed sent on every Gemini Interactions request for reproducibility (#134, failure seam 31).
const GEMINI_SEED = 42;

// store false: opts out of Interactions storage and Google AI Studio logs; the interaction then has no id to fetch
// later (#130). Paid Services retain prompts and outputs 55 days solely for abuse monitoring
// (https://ai.google.dev/gemini-api/docs/usage-policies.md L31-41; logs-datasets.md L67). The effort is Gemini's
// thinking level, one of the model's `efforts`.
export function interactionsRequestBody({ model, effort, prompt, format }: ReviewRequestInput): string {
  return JSON.stringify({
    model,
    system_instruction: prompt.system,
    input: prompt.user,
    response_format: { type: 'text', mime_type: 'application/json', schema: format.schema },
    generation_config: { ...(effort === undefined ? {} : { thinking_level: effort }), thinking_summaries: 'auto', max_output_tokens: GEMINI_OUTPUT_LIMIT, seed: GEMINI_SEED },
    stream: true,
    store: false,
  });
}
