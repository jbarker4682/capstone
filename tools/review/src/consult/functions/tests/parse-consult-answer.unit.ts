import { parseConsultAnswer } from '../parse-consult-answer.ts';

function finding(change: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    finding_kind: 'risk',
    severity: 'medium',
    title: 'Nightly deletion',
    body: 'Rows go for good.',
    file: 'plan.md',
    line_start: 3,
    line_end: 3,
    quote: 'delete',
    secondary_anchor: null,
    searched_files: [],
    confidence: 0.6,
    recommendation: 'Archive first.',
    ...change,
  };
}

function answer(change: Record<string, unknown> = {}): string {
  return JSON.stringify({
    summary: 'One risk.',
    findings: [finding()],
    positions: [{ question_id: 'Q1', position: 'Archive.', reasons: 'History matters.', confidence: 0.7, citations: [], changed_by: [] }],
    responses: [{ item_id: 'B2', stance: 'tradeoff', reason: 'Cost against history.', anchor: null }],
    missing_context: [{ what: 'Retention policy', why: 'Not in the bundle.' }],
    needs_experiment: [{ claim: 'Deletion is fast', experiment: 'Time it on a copy.' }],
    ...change,
  });
}

describe('parseConsultAnswer', () => {
  it('accepts an answer in the schema, with or without a second anchor', () => {
    expect(parseConsultAnswer(answer()).ok).toBe(true);
    const anchored = parseConsultAnswer(answer({ findings: [finding({ secondary_anchor: { file: 'spec.md', line_start: 1, line_end: 2, quote: 'keep' } })] }));
    expect(anchored.ok && anchored.result.findings[0]?.secondary_anchor).toEqual({ file: 'spec.md', line_start: 1, line_end: 2, quote: 'keep' });
  });

  it.each([
    ['text that is not JSON', 'not json', 'the answer is not JSON'],
    ['a missing field', answer({ needs_experiment: undefined }), 'answer.needs_experiment is missing'],
    ['a field the schema does not have', answer({ verdict: 'approve' }), 'answer.verdict is not allowed'],
    ['a value outside an enum', answer({ findings: [finding({ severity: 'urgent' })] }), 'answer.findings[0].severity is not one of critical, high, medium, low'],
    ['a confidence above 1', answer({ findings: [finding({ confidence: 1.5 })] }), 'answer.findings[0].confidence is above 1'],
    ['a line below 1', answer({ findings: [finding({ line_start: 0 })] }), 'answer.findings[0].line_start is below 1'],
    ['a line that is not a whole number', answer({ findings: [finding({ line_end: 2.5 })] }), 'answer.findings[0].line_end is not an integer'],
    ['a second anchor of the wrong shape', answer({ findings: [finding({ secondary_anchor: 'spec.md' })] }), 'answer.findings[0].secondary_anchor matches none of its allowed shapes'],
  ])('names the problem with %s', (_case, content, problem) => {
    const parsed = parseConsultAnswer(content);
    expect(parsed.ok).toBe(false);
    expect(parsed.ok ? '' : parsed.problem).toContain(problem);
  });
});
