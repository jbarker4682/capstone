import { generate, randomSource } from 'tools-test-isolated/generate';
import { summaryQuery, toolResult, type ToolResult } from '../../index.ts';
import { resultsFor } from './mocks/tool-results.mock.ts';

const SEEDS: readonly number[] = Array.from({ length: 10 }, (_, index) => index + 1);

for (const seed of SEEDS) {
  describe(`tool results (seed ${seed})`, () => {
    it('takes a rows result and a summary result generated from the contract, as given', () => {
      const generated: ToolResult = toolResult.parse(generate(toolResult, { seed }));
      expect(toolResult.parse(generated)).toEqual(generated);
      const { rows, summary } = resultsFor(seed);
      expect(toolResult.parse(rows)).toEqual(rows);
      expect(toolResult.parse(summary)).toEqual(summary);
    });

    it('refuses a row value that is an object', () => {
      const random = randomSource(seed);
      const { rows } = resultsFor(seed);
      const row = { ref: random.key(), values: { [random.key()]: { [random.key()]: random.word() } } };
      expect(toolResult.safeParse({ ...rows, rows: [row] }).success).toBe(false);
    });

    it('gives each listed row a base64url handle and each summary row none', () => {
      const random = randomSource(seed);
      const { rows, summary } = resultsFor(seed);
      const values = { [random.key()]: random.word() };
      expect(toolResult.safeParse({ ...rows, rows: [{ ref: null, values }] }).success).toBe(false);
      expect(toolResult.safeParse({ ...rows, rows: [{ ref: `${random.key()}${random.pick(['+', '/', '='])}`, values }] }).success).toBe(false);
      expect(toolResult.safeParse({ ...rows, rows: [{ values }] }).success).toBe(false);
      expect(toolResult.safeParse({ ...summary, rows: [{ ref: random.key(), values, measures: [] }] }).success).toBe(false);
    });

    it('keeps a summary row measures apart from its group values, each with its value', () => {
      const random = randomSource(seed);
      const { summary } = resultsFor(seed);
      const values = { [random.key()]: random.word() };
      expect(toolResult.safeParse({ ...summary, rows: [{ ref: null, values }] }).success).toBe(false);
      expect(toolResult.safeParse({ ...summary, rows: [{ ref: null, values, measures: [{ column: random.key(), fn: 'count' }] }] }).success).toBe(false);
    });

    it('refuses a column the metadata contract refuses, and a kind it does not list', () => {
      const random = randomSource(seed);
      const { rows } = resultsFor(seed);
      const [column] = rows.columns;
      if (column === undefined) {
        throw new Error('the result has generated columns');
      }
      expect(toolResult.safeParse({ ...rows, columns: [{ ...column, role: 'key' }] }).success).toBe(false);
      expect(toolResult.safeParse({ ...rows, kind: `${rows.kind}${random.key()}` }).success).toBe(false);
    });

    it('pairs each kind with its own query', () => {
      const { rows } = resultsFor(seed);
      const query = summaryQuery.parse(generate(summaryQuery, { seed }));
      expect(toolResult.safeParse({ ...rows, query }).success).toBe(false);
    });

    it('requires an offset on asOf and a uuid result id', () => {
      const random = randomSource(seed);
      const { rows } = resultsFor(seed);
      expect(toolResult.safeParse({ ...rows, asOf: random.timestamp().slice(0, 19) }).success).toBe(false);
      expect(toolResult.safeParse({ ...rows, resultId: random.key() }).success).toBe(false);
    });
  });
}
