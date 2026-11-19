import { getTableName } from 'drizzle-orm';
import { datasetPlanOf, isRecordTable, type DatasetPlan } from 'platform-shared-iam-data';
import * as schema from '../schema/index.ts';

// fin's datasets: one plan per record table its schema entry exports, built once
const plans = new Map(
  Object.values(schema)
    .flatMap((value) => (isRecordTable(value) ? [value] : []))
    .map((table) => [getTableName(table), datasetPlanOf(table)]),
);

/** The dataset's plan; undefined for a name that is not a dataset. */
export function datasetPlan(name: string): DatasetPlan | undefined {
  return plans.get(name);
}

export function datasetNames(): string[] {
  return [...plans.keys()];
}
