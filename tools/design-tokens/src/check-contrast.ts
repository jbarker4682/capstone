import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig, lintRunner, Logger, type LogEntry, type Resolver } from '@terrazzo/parser';
import { THEMES } from './check.ts';

export const CONTRAST = 'tokens/contrast.json';
const CONTRAST_RULE ='a11y/min-contrast';

/** Terrazzo's `a11y/min-contrast` pair; `largeText` selects its 3:1 minimum, the same number WCAG 1.4.11 sets. */
export interface ContrastPair {
  foreground: string;
  background: string;
  largeText?: boolean;
}

type Sources = Parameters<typeof lintRunner>[0]['sources'];

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

function isPair(value: unknown): value is ContrastPair {
  return (
    isRecord(value) &&
    typeof value['foreground'] === 'string' &&
    typeof value['background'] === 'string' &&
    (value['largeText'] === undefined || typeof value['largeText'] === 'boolean')
  );
}

// Other fields (a `usedBy` note) are documentation for people and are not passed on
export function readContrastPairs(cwd: string): ContrastPair[] {
  const file = join(cwd, CONTRAST);
  if (!existsSync(file)) {throw new Error(`design-tokens: ${CONTRAST} not found`);}
  const value: unknown = JSON.parse(readFileSync(file, 'utf8'));
  if (!Array.isArray(value) || !value.every(isPair)) {
    throw new Error(`design-tokens: ${CONTRAST} must be a list of { foreground, background, largeText? }`);
  }
  return value.map(({ foreground, background, largeText }) => ({ foreground, background, ...(largeText !== undefined && { largeText }) }));
}

// Terrazzo hands every rule failure to logger.error, which throws; this one keeps them so each can be named
class RecordingLogger extends Logger {
  readonly errors: LogEntry[] = [];

  override error(...entries: LogEntry[]): void {
    this.errors.push(...entries);
  }
}

export interface ContrastCheck {
  /** The option's key, named in a failure. */
  option: string;
  resolver: Resolver;
  pairs: readonly ContrastPair[];
  sources: Sources;
  cwd: URL;
}

// Terrazzo's rule reads only the default theme's values (tokens[id].$value), so it runs once per theme on that
// theme's resolved set; one pair per run, because its message names a pair only by its index
export async function checkContrast({ option, resolver, pairs, sources, cwd }: ContrastCheck): Promise<void> {
  const failures: string[] = [];
  for (const theme of THEMES) {
    const tokens = resolver.apply({ theme });
    for (const pair of pairs) {
      const logger = new RecordingLogger();
      const config = defineConfig({ lint: { rules: { [CONTRAST_RULE]: ['error', { level: 'AA', pairs: [pair] }] } } }, { cwd, logger });
      await lintRunner({ tokens, config, sources, logger });
      for (const entry of logger.errors.filter(({ label }) => label === CONTRAST_RULE)) {
        failures.push(`${option} ${theme}: ${pair.foreground} on ${pair.background} (${entry.message})`);
      }
    }
  }
  if (failures.length > 0) {throw new Error(`design-tokens: contrast below the WCAG AA minimum: ${failures.join('; ')}`);}
}
