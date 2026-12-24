import {
  actionMetadata,
  columnMetadata,
  datasetMetadata,
  fieldConstraints,
  measure,
  rowsResult,
  summaryResult,
  type ColumnMetadata,
  type DatasetMetadata,
  type Measure,
  type RowsResult,
  type SummaryResult,
} from 'runtime-agnostic-shared-data-contracts';
import { generate, randomSource, type Override, type RandomSource } from 'tools-test-isolated/generate';
import { measureKey, type SurfaceOptions } from '../../src/a2ui/build-surface.ts';
import { publishedActions } from '../../src/published-actions.ts';

// Generated datasets, published actions and results for the chat service's unit tests, so its agnostic layer is shown
// to work for any data the contracts accept, never for one domain's (#222); concrete data belongs to the functional
// composition tests. It lives outside src, which the build reads, and outside tests/unit, which vitest runs as tests

/** The seeds each generated test runs with; a failing case is replayed from the seed in its name. */
export const SEEDS: readonly number[] = [1, 2, 3, 4, 5, 6];

export interface Generated {
  readonly random: RandomSource;
  /** A key not drawn before from this source: dataset, column, action and result names never clash. */
  readonly fresh: () => string;
  /** A result id not drawn before from this source: a turn's results never share one, as the data service gives each its own. */
  readonly freshId: () => string;
  /** A seed for one more generated part, drawn from the test's seed, so the whole set replays from it. */
  readonly seed: () => number;
}

export function generated(seed: number): Generated {
  const random = randomSource(seed);
  const used = new Set<string>();
  const ids = new Set<string>();
  const seedOf = () => random.int(1, 2 ** 31 - 1);
  // The contract's uuid pattern also names the nil and max uuids, drawn two times in three, so an id is drawn again
  // until unused
  const drawId = () => rowsResult.shape.resultId.parse(generate(rowsResult.shape.resultId, { seed: seedOf() }));
  return {
    random,
    fresh: () => {
      let key = random.key();
      while (used.has(key)) {key = random.key();}
      used.add(key);
      return key;
    },
    freshId: () => {
      let id = drawId();
      while (ids.has(id)) {id = drawId();}
      ids.add(id);
      return id;
    },
    seed: seedOf,
  };
}

/** Some of the items, in their order; never none. */
export function someOf<T>(random: RandomSource, items: readonly T[]): T[] {
  const some = items.filter(() => random.bool());
  return some.length > 0 ? some : [random.pick(items)];
}

// The constraints a column may leave out (null), read from the contract. Generated columns leave them out: which of
// them fit depends on the column's type, a rule its JSON Schema cannot state, so drawn ones would get most generated
// columns refused, and now and then all of a seed's attempts
const OPEN_CONSTRAINTS: Readonly<Record<string, Override>> = Object.fromEntries(
  Object.entries(fieldConstraints.shape)
    .filter(([, schema]) => schema.safeParse(null).success)
    .map(([key]) => [`/constraints/${key}`, () => null]),
);

/** Columns with fresh keys and message keys and no optional constraints, each as the contract accepts one. */
export function columnsOf(source: Generated, count = source.random.int(1, 4)): ColumnMetadata[] {
  return Array.from({ length: count }, () =>
    columnMetadata.parse(
      generate(columnMetadata, { seed: source.seed(), overrides: { ...OPEN_CONSTRAINTS, '/key': () => source.fresh(), '/messageKey': () => source.fresh() } }),
    ),
  );
}

/** A dataset of fresh columns whose actions, under fresh names, each fill some of its columns. */
export function datasetOf(source: Generated, history: boolean): DatasetMetadata {
  const columns = columnsOf(source);
  const keys = columns.map((column) => column.key);
  const actions = Array.from({ length: source.random.int(1, 2) }, () =>
    actionMetadata.parse(generate(actionMetadata, { seed: source.seed(), overrides: { '/name': () => source.fresh(), '/fieldKeys': (random) => someOf(random, keys) } })),
  );
  return datasetMetadata.parse({ columns, actions, history });
}

export interface Fixture extends Generated {
  /** A dataset whose rows keep a history, and one whose rows do not, by name. */
  readonly kept: string;
  readonly unkept: string;
  /** What the composition point would hand in for these datasets. */
  readonly options: SurfaceOptions;
  /** A dataset of `options.datasets` by name. */
  readonly dataset: (name: string) => DatasetMetadata;
}

export function fixture(seed: number): Fixture {
  const source = generated(seed);
  const kept = source.fresh();
  const unkept = source.fresh();
  const datasets: Record<string, DatasetMetadata> = { [kept]: datasetOf(source, true), [unkept]: datasetOf(source, false) };
  const options: SurfaceOptions = {
    currency: source.random.word(3, 3).toUpperCase(),
    timeZone: source.random.pick(['UTC', 'Etc/GMT+12', 'Etc/GMT-14']),
    datasets,
    actions: publishedActions(datasets),
    // A registered text for every column's message key, as the composition point registers its domains' messages
    messages: Object.fromEntries(Object.values(datasets).flatMap((metadata) => metadata.columns.map((column) => [column.messageKey, `${source.random.word()} ${source.fresh()}`]))),
  };
  return {
    ...source,
    kept,
    unkept,
    options,
    dataset: (name) => {
      const found = datasets[name];
      if (found === undefined) {throw new RangeError(`no dataset ${name}`);}
      return found;
    },
  };
}

/** A rows result of the dataset: its columns, with a generated query and rows. */
export function rowsOf(source: Generated, dataset: string, metadata: DatasetMetadata): RowsResult {
  const result = rowsResult.parse(generate(rowsResult, { seed: source.seed() }));
  return rowsResult.parse({ ...result, resultId: source.freshId(), query: { ...result.query, dataset }, columns: metadata.columns });
}

/**
 * A summary of the dataset, with distinct measures over its columns and a row value for each. Grouped by one of its
 * columns, or ungrouped in either way a query can say so (no `groupBy`, or an empty one), sometimes with no row.
 */
export function summaryOf(source: Generated, dataset: string, metadata: DatasetMetadata, grouped: boolean): SummaryResult {
  const { random } = source;
  const result = summaryResult.parse(generate(summaryResult, { seed: source.seed() }));
  const keys = metadata.columns.map((column) => column.key);
  const measures = new Map<string, Measure>();
  for (let index = random.int(1, 3); index > 0; index -= 1) {
    const drawn = measure.parse(generate(measure, { seed: source.seed(), overrides: { '/column': (draw) => draw.pick(keys) } }));
    measures.set(measureKey(drawn.fn, drawn.column), drawn);
  }
  const { groupBy: _groupBy, ...query } = result.query;
  const group = random.pick(keys);
  const groupBy = grouped ? [{ column: group }] : random.bool() ? undefined : [];
  const rows = Array.from({ length: grouped ? random.int(1, 3) : random.int(0, 1) }, () => ({
    ref: null,
    values: grouped ? { [group]: random.word() } : {},
    measures: [...measures.values()].map((item) => ({ ...item, value: random.int(0, 999) })),
  }));
  return summaryResult.parse({
    ...result,
    resultId: source.freshId(),
    query: { ...query, dataset, measures: [...measures.values()], ...(groupBy !== undefined && { groupBy }) },
    columns: metadata.columns,
    rows,
  });
}
