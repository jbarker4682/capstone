import { generate, randomSource, type RandomSource } from 'tools-test-isolated/generate';
import { datasetQuery, datePart, filter, filterOperator, measure, summaryQuery, type DatasetQuery, type FilterOperator } from '../../index.ts';

const SEEDS: readonly number[] = Array.from({ length: 10 }, (_, index) => index + 1);

const queryFor = (seed: number): DatasetQuery => datasetQuery.parse(generate(datasetQuery, { seed }));
const outside = (random: RandomSource, options: readonly string[]) => `${random.pick(options)}${random.key()}`;

// Each operator with the value shape it takes (the published contract)
const SHAPES: { readonly [Op in FilterOperator]: (random: RandomSource) => Readonly<Record<string, unknown>> } = {
  eq: (random) => ({ value: random.bool() ? random.word() : random.int(-99, 99) }),
  in: (random) => ({ values: Array.from({ length: random.int(1, 4) }, () => random.word()) }),
  range: (random) => (random.bool() ? { from: random.decimal() } : { to: random.date() }),
  contains: (random) => ({ value: random.word(1) }),
  like: (random) => ({ value: random.word(1) }),
};

for (const seed of SEEDS) {
  describe(`dataset queries (seed ${seed})`, () => {
    it('takes a list query generated from the contract and refuses a field it does not list', () => {
      const random = randomSource(seed);
      const query = queryFor(seed);
      expect(datasetQuery.parse(query)).toEqual(query);
      expect(datasetQuery.safeParse({ ...query, [`${random.key()}Extra`]: random.int(1, 9) }).success).toBe(false);
    });

    it('takes a positive whole page size only', () => {
      const random = randomSource(seed);
      const query = queryFor(seed);
      for (const size of [random.int(-99, 0), random.int(1, 99) + 0.5]) {
        expect(datasetQuery.safeParse({ ...query, page: { ...query.page, size } }).success).toBe(false);
      }
    });

    it.each(filterOperator.options)('takes the %s operator with its own value shape only', (op) => {
      const random = randomSource(seed);
      const column = random.key();
      const own = SHAPES[op](random);
      expect(filter.safeParse({ column, op, ...own }).success).toBe(true);
      // Another operator's value shape, with none of this one's keys; this operator's other shapes are its own
      const others = filterOperator.options
        .filter((name) => name !== op)
        .map((name) => SHAPES[name](random))
        .filter((shape) => Object.keys(shape).every((key) => !(key in own)));
      expect(filter.safeParse({ column, op, ...random.pick(others) }).success).toBe(false);
    });

    it('refuses an unknown operator, an empty term or list, and a range without bounds', () => {
      const random = randomSource(seed);
      const column = random.key();
      expect(filter.safeParse({ column, op: outside(random, filterOperator.options), value: random.word() }).success).toBe(false);
      for (const op of ['contains', 'like']) expect(filter.safeParse({ column, op, value: '' }).success).toBe(false);
      expect(filter.safeParse({ column, op: 'in', values: [] }).success).toBe(false);
      expect(filter.safeParse({ column, op: 'range' }).success).toBe(false);
    });

    it('takes an exclusive range bound only with that bound', () => {
      const random = randomSource(seed);
      const range = { column: random.key(), op: 'range', from: random.date(), to: random.date() };
      const { to: _to, ...fromOnly } = range;
      const { from: _from, ...toOnly } = range;
      for (const exclusive of [true, false]) {
        expect(filter.safeParse({ ...range, fromExclusive: exclusive, toExclusive: !exclusive }).success).toBe(true);
        expect(filter.safeParse({ ...fromOnly, fromExclusive: exclusive }).success).toBe(true);
        expect(filter.safeParse({ ...toOnly, toExclusive: exclusive }).success).toBe(true);
        expect(filter.safeParse({ ...fromOnly, toExclusive: exclusive }).success).toBe(false);
        expect(filter.safeParse({ ...toOnly, fromExclusive: exclusive }).success).toBe(false);
      }
      expect(filter.safeParse({ ...range, fromExclusive: random.word() }).success).toBe(false);
    });
  });

  describe(`summary queries (seed ${seed})`, () => {
    const summaryFor = () => summaryQuery.parse(generate(summaryQuery, { seed }));

    it('takes a summary generated from the contract, grouped or not', () => {
      const summary = summaryFor();
      expect(summaryQuery.parse(summary)).toEqual(summary);
      const { groupBy: _groupBy, ...totals } = summary;
      expect(summaryQuery.safeParse(totals).success).toBe(true);
    });

    it('names group columns by key, with a date part apart from the key and from its list', () => {
      const random = randomSource(seed);
      const summary = summaryFor();
      expect(summaryQuery.safeParse({ ...summary, groupBy: [random.key()] }).success).toBe(false);
      expect(summaryQuery.safeParse({ ...summary, groupBy: [{ column: random.key(), part: outside(random, datePart.options) }] }).success).toBe(false);
    });

    it('sorts by a group column or a measure, and takes count and the column aggregates only', () => {
      const random = randomSource(seed);
      const summary = summaryFor();
      const fns = measure.shape.fn.options;
      const byMeasure = { measure: { column: random.key(), fn: random.pick(fns) }, direction: 'desc' };
      expect(summaryQuery.safeParse({ ...summary, sort: [byMeasure, { column: random.key(), direction: 'asc' }] }).success).toBe(true);
      expect(summaryQuery.safeParse({ ...summary, measures: [{ column: random.key(), fn: 'count' }] }).success).toBe(true);
      expect(summaryQuery.safeParse({ ...summary, measures: [{ column: random.key(), fn: outside(random, fns) }] }).success).toBe(false);
      expect(summaryQuery.safeParse({ ...summary, sort: [{ ...byMeasure, measure: { ...byMeasure.measure, fn: outside(random, fns) } }] }).success).toBe(false);
    });

    it('refuses a field it does not list', () => {
      const random = randomSource(seed);
      expect(summaryQuery.safeParse({ ...summaryFor(), [`${random.key()}Extra`]: random.word() }).success).toBe(false);
    });
  });
}
