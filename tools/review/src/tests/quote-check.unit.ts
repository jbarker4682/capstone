import type { ConsultAnswer, ConsultFinding, ConsultResponse } from '../consult-schema.ts';
import { anchorProblem, checkAnswer, findingProblem, manifestOf } from '../quote-check.ts';

const manifest = manifestOf([
  { name: 'plan.md', text: '# Plan\nStep 1: store every reading.\nStep 2: delete old readings.\n' },
  { name: 'spec.md', text: '# Spec\nReadings are kept for a year.' },
  // A quote on line 5 only, so citations of lines 3 to 7 are within 2 lines of it and line 1 is not.
  { name: 'brief.md', text: 'Line 1\nLine 2\nLine 3\nLine 4\ntarget quote on line 5\nLine 6\nLine 7\n' },
]);

const target = (line: number) => ({ file: 'brief.md', line_start: line, line_end: line, quote: 'target quote on line 5' });

const anchor = (change: Partial<{ file: string; line_start: number; line_end: number; quote: string }> = {}) => ({ file: 'plan.md', line_start: 2, line_end: 3, quote: 'delete old readings', ...change });

function finding(change: Partial<ConsultFinding> = {}): ConsultFinding {
  return {
    finding_kind: 'conflict',
    severity: 'high',
    title: 'Deletion contradicts retention',
    body: 'The plan deletes what the spec keeps.',
    ...anchor(),
    secondary_anchor: null,
    searched_files: [],
    confidence: 0.8,
    recommendation: 'Keep readings for a year.',
    ...change,
  };
}

function answer(change: Partial<ConsultAnswer> = {}): ConsultAnswer {
  return { summary: 'One conflict.', findings: [], positions: [], responses: [], missing_context: [], needs_experiment: [], ...change };
}

describe('anchorProblem', () => {
  it('accepts a quote found on one of the cited lines, ignoring spaces around it', () => {
    expect(anchorProblem(manifest, anchor({ quote: '  store every reading  ' }))).toBeUndefined();
    expect(anchorProblem(manifest, { file: 'spec.md', line_start: 2, line_end: 2, quote: 'kept for a year' })).toBeUndefined();
  });

  it('accepts a quote within 2 lines of the cited range, the offsets the Grok calibration had', () => {
    expect(anchorProblem(manifest, anchor({ line_start: 1, line_end: 1 }))).toBeUndefined();
    expect([3, 4, 6, 7].map((line) => anchorProblem(manifest, target(line)))).toEqual([undefined, undefined, undefined, undefined]);
  });

  it.each([
    ['a file not in the bundle', { file: 'tasks.md' }, 'cites tasks.md, which is not in the bundle'],
    ['lines past the end of the file', { line_end: 4 }, 'cites plan.md:2-4, but the file has 3 lines'],
    ['a range that runs backwards', { line_start: 3, line_end: 2 }, 'cites plan.md:3-2, but the file has 3 lines'],
    ['an empty quote', { quote: '   ' }, 'cites plan.md:2-3 with an empty quote'],
    ['a quote more than 2 lines from the cited range', target(1), 'the quote is not on brief.md:1-1'],
    ['a quote with the line-number prefix', { quote: '3→Step 2: delete old readings.' }, 'the quote is not on plan.md:2-3'],
    ['a quote that runs across two lines', { quote: 'reading.\nStep 2' }, 'the quote is not on plan.md:2-3'],
    ['a quote with an ellipsis', { quote: 'Step 2: … readings' }, 'the quote is not on plan.md:2-3'],
  ])('rejects %s', (_case, change, problem) => {
    expect(anchorProblem(manifest, anchor(change))).toBe(problem);
  });
});

describe('findingProblem', () => {
  it('checks the second anchor of a conflict too', () => {
    expect(findingProblem(manifest, finding({ secondary_anchor: { file: 'spec.md', line_start: 2, line_end: 2, quote: 'kept for a year' } }))).toBeUndefined();
    expect(findingProblem(manifest, finding({ secondary_anchor: { file: 'spec.md', line_start: 2, line_end: 2, quote: 'kept forever' } }))).toBe('the quote is not on spec.md:2-2');
  });

  it('rejects a searched file that is not in the bundle', () => {
    expect(findingProblem(manifest, finding({ finding_kind: 'missing_coverage', searched_files: ['plan.md', 'tasks.md'] }))).toBe('says it searched tasks.md, which is not in the bundle');
  });
});

describe('checkAnswer', () => {
  const context = { manifest, questionIds: new Set(['Q1']), knownIds: new Set(['A1', 'B1', 'B:Q1']), ownIds: new Set(['A1']) };

  // The text of plan.md lines 2 and 3, as a rejection of a citation of them records it.
  const planLines = ['Step 1: store every reading.', 'Step 2: delete old readings.'];

  it('keeps findings whose citations hold and rejects the others, with the reason, the finding, its failed citation and the cited lines', () => {
    const wrong = finding({ title: 'Wrong quote', quote: 'keep everything' });
    const checked = checkAnswer(context, answer({ findings: [finding(), wrong] }));
    expect(checked.findings.map((one) => one.title)).toEqual(['Deletion contradicts retention']);
    expect(checked.rejected).toEqual([{ kind: 'finding', title: 'Wrong quote', reason: 'the quote is not on plan.md:2-3', item: wrong, anchor: anchor({ quote: 'keep everything' }), cited: planLines }]);
  });

  it('keeps a finding, a citation and a response whose quote is within 2 lines, as cited, and notes where the quote was found', () => {
    const shifted = finding({ title: 'Shifted finding', ...target(4) });
    const position = { question_id: 'Q1', position: 'Keep a year.', reasons: 'The brief says so.', confidence: 0.9, citations: [target(6)], changed_by: [] };
    const response: ConsultResponse = { item_id: 'B:Q1', stance: 'disagree', reason: 'Because.', anchor: target(7) };
    const checked = checkAnswer(context, answer({ findings: [shifted], positions: [position], responses: [response] }));
    expect(checked.findings).toEqual([shifted]);
    expect(checked.positions).toEqual([position]);
    expect(checked.responses).toEqual([response]);
    expect(checked.rejected).toEqual([]);
    expect(checked.notes).toEqual([
      { title: 'Shifted finding', problem: 'cites brief.md:4-4, found on line 5', anchor: target(4), cited: ['Line 4'], found_on: [5] },
      { title: 'position on Q1', problem: 'cites brief.md:6-6, found on line 5', anchor: target(6), cited: ['Line 6'], found_on: [5] },
      { title: 'disagree on B:Q1', problem: 'cites brief.md:7-7, found on line 5', anchor: target(7), cited: ['Line 7'], found_on: [5] },
    ]);
  });

  it('rejects a quote more than 2 lines away with the cited lines and where the quote really is', () => {
    const far = finding({ title: 'Far quote', ...target(1) });
    const checked = checkAnswer(context, answer({ findings: [far] }));
    expect(checked.rejected).toEqual([{ kind: 'finding', title: 'Far quote', reason: 'the quote is not on brief.md:1-1', item: far, anchor: target(1), cited: ['Line 1'], found_on: [5] }]);
  });

  it('records where the quote really is when the cited lines are past the end of the file', () => {
    const past = finding({ title: 'Past the end', line_end: 4 });
    const checked = checkAnswer(context, answer({ findings: [past] }));
    expect(checked.rejected).toEqual([{ kind: 'finding', title: 'Past the end', reason: 'cites plan.md:2-4, but the file has 3 lines', item: past, anchor: anchor({ line_end: 4 }), found_on: [3] }]);
  });

  it('names the second anchor of a finding when that is the one that fails, and records no lines for a file not in the bundle', () => {
    const second = { file: 'tasks.md', line_start: 1, line_end: 1, quote: 'Task 1' };
    const checked = checkAnswer(context, answer({ findings: [finding({ secondary_anchor: second })] }));
    expect(checked.rejected).toEqual([{ kind: 'finding', title: 'Deletion contradicts retention', reason: 'cites tasks.md, which is not in the bundle', item: finding({ secondary_anchor: second }), anchor: second }]);
  });

  it('keeps a position with its citations that hold, and rejects a position on an unknown question', () => {
    const position = { question_id: 'Q1', position: 'Keep a year.', reasons: 'The spec says so.', confidence: 0.9, citations: [{ file: 'spec.md', line_start: 2, line_end: 2, quote: 'kept for a year' }, anchor({ quote: 'nothing' })], changed_by: [] };
    const checked = checkAnswer(context, answer({ positions: [position, { ...position, question_id: 'Q9' }] }));
    expect(checked.positions).toEqual([{ ...position, citations: [position.citations[0]] }]);
    expect(checked.rejected).toEqual([
      { kind: 'citation', title: 'position on Q1', reason: 'the quote is not on plan.md:2-3', item: anchor({ quote: 'nothing' }), anchor: anchor({ quote: 'nothing' }), cited: planLines },
      { kind: 'position', title: 'position on Q9', reason: 'answers Q9, which is not a question', item: { ...position, question_id: 'Q9' } },
    ]);
    expect(checked.notes).toEqual([]);
  });

  it('rejects a second position on the same question and keeps the first', () => {
    const first = { question_id: 'Q1', position: 'Keep a year.', reasons: 'The spec says so.', confidence: 0.9, citations: [], changed_by: [] };
    const second = { ...first, position: 'Delete nightly.' };
    const checked = checkAnswer(context, answer({ positions: [first, second] }));
    expect(checked.positions).toEqual([first]);
    expect(checked.rejected).toEqual([{ kind: 'position', title: 'position on Q1', reason: 'a second position on Q1; the first is kept', item: second }]);
  });

  it('notes a question with no position, and a changed_by id that names no item', () => {
    const position = { question_id: 'Q1', position: 'Keep a year.', reasons: 'B1 changed my mind.', confidence: 0.9, citations: [], changed_by: ['B1', 'Z9'] };
    const twoQuestions = { ...context, questionIds: new Set(['Q1', 'Q2']) };
    const checked = checkAnswer(twoQuestions, answer({ positions: [position] }));
    expect(checked.positions).toEqual([position]);
    expect(checked.notes).toEqual([
      { title: 'position on Q1', problem: 'changed_by names Z9, which is not an item' },
      { title: 'position on Q2', problem: 'no position on Q2' },
    ]);
  });

  // The last column says whether the failure is the response's own citation.
  const rejectedResponses: [string, ConsultResponse, string, boolean][] = [
    ['an unknown item', { item_id: 'C7', stance: 'agree', reason: 'Because.', anchor: null }, 'answers C7, which is not an item', false],
    ['a retraction of another reviewer item', { item_id: 'B1', stance: 'retract', reason: 'Because.', anchor: anchor() }, "retracts B1, which is another reviewer's item", false],
    ['a retraction without a citation', { item_id: 'A1', stance: 'retract', reason: 'Because.', anchor: null }, 'retracts without a citation', false],
    ['a retraction whose citation does not hold', { item_id: 'A1', stance: 'retract', reason: 'Because.', anchor: anchor({ quote: 'never said' }) }, 'the quote is not on plan.md:2-3', true],
    ['agreement with its own item', { item_id: 'A1', stance: 'agree', reason: 'Because.', anchor: null }, 'answers its own item A1', false],
    ['a disagreement whose citation does not hold', { item_id: 'B:Q1', stance: 'disagree', reason: 'Because.', anchor: target(1) }, 'the quote is not on brief.md:1-1', true],
  ];

  it.each(rejectedResponses)('rejects %s', (_case, response, reason, citationFailed) => {
    const checked = checkAnswer(context, answer({ responses: [response] }));
    expect(checked.responses).toEqual([]);
    expect(checked.rejected).toHaveLength(1);
    expect(checked.rejected[0]).toMatchObject({ kind: 'response', title: `${response.stance} on ${response.item_id}`, reason, item: response });
    expect(checked.rejected[0]?.anchor).toEqual(citationFailed ? response.anchor : undefined);
  });

  it('keeps a retraction of its own item with a citation that holds, and agreement without one', () => {
    const responses: ConsultResponse[] = [
      { item_id: 'A1', stance: 'retract', reason: 'The spec settles it.', anchor: { file: 'spec.md', line_start: 2, line_end: 2, quote: 'kept for a year' } },
      { item_id: 'B1', stance: 'agree', reason: 'Right.', anchor: null },
    ];
    const checked = checkAnswer(context, answer({ responses }));
    expect(checked.responses).toEqual(responses);
    expect(checked.rejected).toEqual([]);
  });
});
