import { createHash } from 'node:crypto';
import { CONSULT_SEATS } from '../constants.ts';
import type { Seat } from '../types.ts';

const LABELS = ['A', 'B', 'C'];
const ORDERS = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];

// The seats in label order (A, B, C). The order comes from the folder's name, so it is not always the same seat
// first, and a test can know it.
export function labelledSeats(folderName: string): { label: string; seat: Seat }[] {
  const byte = createHash('sha256').update(folderName).digest()[0] ?? 0;
  const order = ORDERS[byte % ORDERS.length] ?? [0, 1, 2];
  return order.flatMap((index, position) => {
    const seat = CONSULT_SEATS[index];
    const label = LABELS[position];
    return seat === undefined || label === undefined ? [] : [{ label, seat }];
  });
}
