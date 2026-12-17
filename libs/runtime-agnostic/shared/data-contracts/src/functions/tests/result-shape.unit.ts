import { resultShape, type ToolResult } from '../../index.ts';
import { resultsFor } from '../../zod-schemas/tests/mocks/tool-results.mock.ts';

const SEEDS: readonly number[] = Array.from({ length: 10 }, (_, index) => index + 1);
const KINDS: readonly ToolResult['kind'][] = ['rows', 'summary'];

for (const seed of SEEDS) {
  describe(`resultShape (seed ${seed})`, () => {
    it.each(KINDS)('gives the model what a %s result is, never a row value', (kind) => {
      const results = resultsFor(seed);
      const result: ToolResult = kind === 'rows'
        ? results.rows
        : results.summary;
      expect(resultShape(result)).toEqual({
        resultId: result.resultId,
        kind: result.kind,
        dataset: result.query.dataset,
        columns: result.columns.map(({ key, type }) => ({ key, type })),
        rowCount: result.rows.length,
        totalRows: result.totalRows,
        asOf: result.asOf,
      });
    });
  });
}
