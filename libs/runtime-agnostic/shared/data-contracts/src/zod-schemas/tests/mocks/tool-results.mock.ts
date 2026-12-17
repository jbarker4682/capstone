import { generate, randomSource, type RandomSource } from 'tools-test-isolated/generate';
import { columnMetadata, columnType, fieldConstraints, rowsResult, summaryResult, type ColumnMetadata, type RowsResult, type SummaryResult } from '../../../index.ts';

// The constraints a column may leave out (null), read from the contract rather than listed here
const OPTIONAL_CONSTRAINTS = Object.entries(fieldConstraints.shape)
  .filter(([, schema]) => schema.safeParse(null).success)
  .map(([key]) => key);

/** Generated columns, each with none of the optional constraints, so any type fits. */
function columnsFor(seed: number, random: RandomSource): ColumnMetadata[] {
  return Array.from({ length: random.int(1, 4) }, (_, index) => {
    const overrides = Object.fromEntries([['/type', () => random.pick(columnType.options)], ...OPTIONAL_CONSTRAINTS.map((key) => [`/constraints/${key}`, () => null])]);
    return columnMetadata.parse(generate(columnMetadata, { seed: seed * 10 + index, overrides }));
  });
}

/** A result of each kind, with generated columns in place of the generator's own. */
export function resultsFor(seed: number): { rows: RowsResult; summary: SummaryResult } {
  const random = randomSource(seed);
  const columns = columnsFor(seed, random);
  const overrides = { '/columns': () => columns };
  return {
    rows: rowsResult.parse(generate(rowsResult, { seed, overrides })),
    summary: summaryResult.parse(generate(summaryResult, { seed, overrides })),
  };
}
