export const ARTIFACTS = ['spec.md', 'plan.md', 'tasks.md'] as const;
// Plan-phase outputs that decide data shapes and interfaces; reviewed when a spec has them (ADR 0044).
export const DESIGN_DOCUMENTS = ['data-model.md', 'research.md', 'quickstart.md'];

export const HASHES_KEY = 'Artifact hashes';

// Output schema adapted from the Grok Build Claude Code plugin's schemas/review-output.schema.json
// (grok-build@xai-grok-build 0.2.1, xai-org/grok-build-plugin-cc, Apache License 2.0); `next_steps`
// removed because the record does not keep it. Leaves out `$schema` and `minLength`, which Google's
// Interactions API schema validator may reject (#134, failure seam 18).
export const OUTPUT_SCHEMA: Readonly<Record<string, unknown>> = {
  type: 'object',
  additionalProperties: false,
  required: ['verdict', 'summary', 'findings', 'notes'],
  properties: {
    verdict: { type: 'string', enum: ['approve', 'needs-attention'] },
    summary: { type: 'string' },
    notes: { type: 'array', items: { type: 'string' } },
    findings: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['severity', 'title', 'body', 'file', 'line_start', 'line_end', 'confidence', 'recommendation'],
        properties: {
          severity: { type: 'string', enum: ['critical', 'high', 'medium', 'low'] },
          title: { type: 'string' },
          body: { type: 'string' },
          file: { type: 'string' },
          line_start: { type: 'integer', minimum: 1 },
          line_end: { type: 'integer', minimum: 1 },
          confidence: { type: 'number', minimum: 0, maximum: 1 },
          recommendation: { type: 'string' },
        },
      },
    },
  },
};

// Critical or high findings kept from one seat in a round; the rest go to rejected.json (#56).
export const MAX_HIGH_FINDINGS_PER_SEAT = 5;

// Earlier rounds follow the files under this line, so no finding can cite them as a file (#56).
export const PRIOR_ROUNDS_HEADING = '=== Prior critique rounds (read-only context, not a file to cite) ===';

// Sent with every round as citable context, never hashed into the record: a round must not run on uncommitted copies
// of them (spec 016 FR-008).
export const CONSTITUTION = '.specify/memory/constitution.md';
export const STANDING_RULES = 'docs/ai-workflow/standing-rules.md';

// Rounds per review cycle; findings still valid after the last one go to the backlog.
export const ROUND_CAP = 3;
