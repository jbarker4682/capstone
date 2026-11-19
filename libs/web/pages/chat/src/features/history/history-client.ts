import { rowHistoryResponse, type RowHistoryResponse } from 'runtime-agnostic-chat-contracts';
import { fetchJson, type Fetched, type RequestOptions } from '../conversations/conversation-client.ts';

/**
 * `GET {apiUrl}/datasets/{historySource}/rows/{ref}/history` (contracts/http-api.md): one row's change events, oldest
 * first. The source is a DataTable's `historySource`, handed back as the service sent it, never read.
 */
export function getRowHistory(apiUrl: string, historySource: string, ref: string, options: RequestOptions = {}): Promise<Fetched<RowHistoryResponse>> {
  return fetchJson(`${apiUrl}/datasets/${encodeURIComponent(historySource)}/rows/${encodeURIComponent(ref)}/history`, rowHistoryResponse, 'GET', options);
}
