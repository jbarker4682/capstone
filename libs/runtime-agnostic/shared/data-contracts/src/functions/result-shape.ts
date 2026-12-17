import type { ResultShape } from '../types.ts';
import type { ToolResult } from '../zod-schemas/result.ts';

/**
 * What a model reads of a data result: its id, kind, dataset, column keys and types, and counts, never a row value,
 * so text stored in a row cannot instruct the model (spec 012 threat-model.md 9). The data service's tools and the
 * eval fakes both answer with it, so evals see what production sees; the chat service renders the rows from the full
 * result.
 */
export function resultShape(result: ToolResult): ResultShape {
  return {
    resultId: result.resultId,
    kind: result.kind,
    dataset: result.query.dataset,
    columns: result.columns.map(({ key, type }) => ({ key, type })),
    rowCount: result.rows.length,
    totalRows: result.totalRows,
    asOf: result.asOf,
  };
}
