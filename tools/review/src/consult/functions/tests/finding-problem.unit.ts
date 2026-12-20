import { manifest, finding } from '../../tests/mocks/quote-check.mock.ts';
import { findingProblem } from '../finding-problem.ts';

describe('findingProblem', () => {
  it('checks the second anchor of a conflict too', () => {
    expect(findingProblem(manifest, finding({ secondary_anchor: { file: 'spec.md', line_start: 2, line_end: 2, quote: 'kept for a year' } }))).toBeUndefined();
    expect(findingProblem(manifest, finding({ secondary_anchor: { file: 'spec.md', line_start: 2, line_end: 2, quote: 'kept forever' } }))).toBe('the quote is not on spec.md:2-2');
  });

  it('rejects a searched file that is not in the bundle', () => {
    expect(findingProblem(manifest, finding({ finding_kind: 'missing_coverage', searched_files: ['plan.md', 'tasks.md'] }))).toBe('says it searched tasks.md, which is not in the bundle');
  });
});
