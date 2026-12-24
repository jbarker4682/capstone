import type { DatasetMetadata } from 'runtime-agnostic-shared-data-contracts';
import { fixture, SEEDS } from '../../tests/support/generated-data.ts';
import { publishedActions, type PublishedAction } from '../published-actions.ts';

describe.each(SEEDS)('publishedActions (seed %i)', (seed) => {
  const { options, fresh } = fixture(seed);
  const { datasets } = options;

  it('publishes every action of every dataset under its name, with its dataset and its columns in field order', () => {
    const expected = Object.entries(datasets).flatMap(([dataset, metadata]) =>
      metadata.actions.map((action): [string, PublishedAction] => [
        action.name,
        { dataset, action, columns: action.fieldKeys.flatMap((key) => metadata.columns.filter((column) => column.key === key)) },
      ]),
    );
    expect(expected.length).toBeGreaterThan(0);
    expect(publishedActions(datasets)).toEqual(new Map(expected));
  });

  it("leaves out a field key that names none of the dataset's columns", () => {
    const [name, metadata] = Object.entries(datasets)[0] ?? [];
    if (name === undefined || metadata === undefined) {throw new Error('the fixture has no dataset');}
    const [action] = metadata.actions;
    if (action === undefined) {throw new Error('the dataset publishes no action');}
    const unknown = fresh();
    const widened: DatasetMetadata = { ...metadata, actions: [{ ...action, fieldKeys: [...action.fieldKeys, unknown] }] };
    const published = publishedActions({ [name]: widened }).get(action.name);
    // Every generated field key names a column, so the action keeps exactly its own
    expect(published?.columns.map((column) => column.key)).toEqual(action.fieldKeys);
  });

  it('publishes nothing for a dataset without actions', () => {
    const quiet = Object.fromEntries(Object.entries(datasets).map(([name, metadata]): [string, DatasetMetadata] => [name, { ...metadata, actions: [] }]));
    expect(publishedActions(quiet).size).toBe(0);
  });
});
