import { hexOf } from './hex-of.ts';

// W3C Trace Context: an all-zero trace or span id is invalid, so one is drawn again
export function randomId(bytes: number): string {
  for (;;) {
    const values = crypto.getRandomValues(new Uint8Array(bytes));

    if (values.some((byte) => byte !== 0)) {
      return hexOf(values);
    }
  }
}
