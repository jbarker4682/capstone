import type { ConsultAnswer, ConsultResponse } from '../../types.ts';
import { checkAnswer } from '../check-answer.ts';
import { anchor, consultFinding, manifest, target } from '../../tests/mocks/check-answer.mock.ts';

function answer(change: Partial<ConsultAnswer> = {}): ConsultAnswer {
  return { summary: 'One conflict.', findings: [], positions: [], responses: [], missing_context: [], needs_experiment: [], ...change };
}

describe('checkAnswer', () => {
  const context = { manifest, questionIds: new Set(['Q1']), knownIds: new Set(['A1', 'B1', 'B:Q1']), ownIds: new Set(['A1']) };

  // The text of plan.md lines 2 and 3, as a rejection of a citation of them records it.
  const planLines = ['Step 1: store every reading.', 'Step 2: delete old readings.'];

  it('keeps findings whose citations hold and rejects the others, with the reason, the finding, its failed citation and the cited lines', () => {
    const wrong = consultFinding({ title: 'Wrong quote', quote: 'keep everything' });
    const checked = checkAnswer(context, answer({ findings: [consultFinding(), wrong] }));
    expect(checked.findings.map((one) => one.title)).toEqual(['Deletion contradicts retention']);
    expect(checked.rejected).toEqual([{ kind: 'finding', title: 'Wrong quote', reason: 'the quote is not on plan.md:2-3', item: wrong, anchor: anchor({ quote: 'keep everything' }), cited: planLines }]);
  });

  it('keeps a finding, a citation and a response whose quote is within 2 lines, as cited, and notes where the quote was found', () => {
    const shifted = consultFinding({ title: 'Shifted finding', ...target(4) });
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
    const far = consultFinding({ title: 'Far quote', ...target(1) });
    const checked = checkAnswer(context, answer({ findings: [far] }));
    expect(checked.rejected).toEqual([{ kind: 'finding', title: 'Far quote', reason: 'the quote is not on brief.md:1-1', item: far, anchor: target(1), cited: ['Line 1'], found_on: [5] }]);
  });

  it('records where the quote really is when the cited lines are past the end of the file', () => {
    const past = consultFinding({ title: 'Past the end', line_end: 4 });
    const checked = checkAnswer(context, answer({ findings: [past] }));
    expect(checked.rejected).toEqual([{ kind: 'finding', title: 'Past the end', reason: 'cites plan.md:2-4, but the file has 3 lines', item: past, anchor: anchor({ line_end: 4 }), found_on: [3] }]);
  });

  it('names the second anchor of a finding when that is the one that fails, and records no lines for a file not in the bundle', () => {
    const second = { file: 'tasks.md', line_start: 1, line_end: 1, quote: 'Task 1' };
    const checked = checkAnswer(context, answer({ findings: [consultFinding({ secondary_anchor: second })] }));
    expect(checked.rejected).toEqual([{ kind: 'finding', title: 'Deletion contradicts retention', reason: 'cites tasks.md, which is not in the bundle', item: consultFinding({ secondary_anchor: second }), anchor: second }]);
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
