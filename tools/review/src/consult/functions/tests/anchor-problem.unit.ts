import { manifest, anchor, target } from '../../tests/mocks/check-answer.mock.ts';
import { anchorProblem } from '../anchor-problem.ts';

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
