// The levels claude's --effort takes, a setting of this harness rather than of the model: "Opus 5.5, Sonnet 5.5,
// Haiku 5.5, Opus 5, Sonnet 5, Opus 4.8, and Opus 4.7 | `low`, `medium`, `high`, `xhigh`, `max`"
// (https://code.claude.com/docs/en/model-config.md L607-612; --effort in cli-reference.md L88; C6-1).
export const CLAUDE_EFFORTS: readonly string[] = ['low', 'medium', 'high', 'xhigh', 'max'];

export const CLAUDE_DEFAULT_EFFORT = 'high';
