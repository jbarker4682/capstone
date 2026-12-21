import { performance } from 'node:perf_hooks';

// Milliseconds on a clock that never jumps and stops while the machine sleeps: a gap between it and the wall
// clock shows a sleep (failure seam 6).
export function monotonic(): number {
  return Math.round(performance.now() * 10) / 10;
}
