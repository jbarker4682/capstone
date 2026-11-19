import type { ActionMetadata, ColumnMetadata, DatasetMetadata } from 'runtime-agnostic-shared-data-contracts';

/** Datasets by name, as `describe_datasets` lists them (spec 012 contracts/mcp-server.md). */
export type Datasets = Readonly<Record<string, DatasetMetadata>>;

/** An action a dataset publishes for a user to take (ADR 0069), with the dataset it writes and the columns it fills. */
export interface PublishedAction {
  readonly dataset: string;
  readonly action: ActionMetadata;
  /** The action's columns, in its `fieldKeys` order. */
  readonly columns: readonly ColumnMetadata[];
}

/** The published actions by name. */
export type PublishedActions = ReadonlyMap<string, PublishedAction>;

/**
 * Every action the datasets publish, by name. The composition point (`cli.ts`) hands in its domains' datasets, the
 * same object `describe_datasets` returns, so the plan check, the Form and `POST /actions` agree with what the model
 * was offered; no module but that one names a domain. A `system-create` action is never published, so it is never here.
 */
export function publishedActions(datasets: Datasets): PublishedActions {
  return new Map(
    Object.entries(datasets).flatMap(([dataset, metadata]) => {
      const byKey = new Map(metadata.columns.map((column) => [column.key, column]));
      return metadata.actions.map((action): [string, PublishedAction] => [
        action.name,
        {
          dataset,
          action,
          columns: action.fieldKeys.flatMap((key) => {
            const column = byKey.get(key);
            return column === undefined ? [] : [column];
          }),
        },
      ]);
    }),
  );
}
