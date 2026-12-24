import type { ReviewRequestInput } from '../../types.ts';

// The visible-answer cap on the Responses API: "`max_output_tokens` caps only the visible answer; reasoning and
// function call tokens do not count toward it. When unset, it defaults to 128,000 tokens"
// (https://docs.x.ai/developers/model-capabilities/text/best-practices.md L263; responses.md L36; #134).
const GROK_OUTPUT_LIMIT = 128000;

// store false: opts out of response retrieval storage; xAI retains API requests and responses 30 days for audit and
// abuse prevention (https://docs.x.ai/developers/enterprise/security.md L11; responses.md L13, L89).
export function responsesRequestBody({ model, effort, prompt, format, cacheKey }: ReviewRequestInput): string {
  return JSON.stringify({
    model,
    input: [
      { role: 'system', content: prompt.system },
      { role: 'user', content: prompt.user },
    ],
    text: { format: { type: 'json_schema', name: format.name, strict: true, schema: format.schema } },
    ...(effort === undefined ? {} : { reasoning: { effort } }),
    temperature: 0.7,
    top_p: 0.95,
    max_output_tokens: GROK_OUTPUT_LIMIT,
    ...(cacheKey === undefined ? {} : { prompt_cache_key: cacheKey }),
    stream: true,
    store: false,
  });
}
