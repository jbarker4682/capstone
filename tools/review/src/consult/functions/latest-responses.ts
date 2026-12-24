import type { LabeledResponse } from '../types.ts';

// Each item's latest response from each seat: a later round's stance replaces an earlier one.
export function latestResponses(responses: readonly LabeledResponse[]): Map<string, Map<string, LabeledResponse>> {
  const byItem = new Map<string, Map<string, LabeledResponse>>();
  for (const response of [...responses].sort((a, b) => a.round - b.round)) {
    const bySeat = byItem.get(response.item_id) ?? new Map<string, LabeledResponse>();
    bySeat.set(response.label, response);
    byItem.set(response.item_id, bySeat);
  }
  return byItem;
}
