const BACKOFF_SECONDS: readonly number[] = [1, 2, 4, 8];

// The wait before the retry that follows attempt `attemptNumber`.
export function retryWaitMs(attemptNumber: number, random: () => number): number {
  const base = (BACKOFF_SECONDS[attemptNumber - 1] ?? 8) * 1000;
  return base + Math.floor(random() * 1000);
}
