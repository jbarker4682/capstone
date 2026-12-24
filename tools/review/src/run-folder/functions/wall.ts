// The record's times are measurements, so they come from the real clock; `io.now` is the clock the run's logic
// (round times) reads, and recording never reads it.
export function wall(): string {
  return new Date().toISOString();
}
