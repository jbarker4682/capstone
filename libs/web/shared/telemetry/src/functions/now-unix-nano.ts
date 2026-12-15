// The relay's time format: nanoseconds since the epoch as a decimal string, since the value is past 2^53. The
// milliseconds are split so the whole part keeps every digit
export function nowUnixNano(): string {
  const ms = performance.timeOrigin + performance.now();
  const whole = Math.trunc(ms);

  return (BigInt(whole) * 1_000_000n + BigInt(Math.round((ms - whole) * 1_000_000))).toString();
}
