import { readdirSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

// JavaScript plus the metadata the federation plugin writes for downstream tooling; publish copies
// only what a CDN needs (spec 007, build vs publish)
const METADATA = new Set(['mf-manifest.json', 'mf-stats.json', join('.vite', 'manifest.json')]);

export function outputMessage(file: string): string {
  return `${file}: web output may contain only JavaScript and federation metadata (mf-manifest.json, mf-stats.json, .vite/manifest.json)`;
}

/** Files in a web build's output folder that are neither JavaScript nor allowed metadata. */
export function disallowedOutput(outDir: string): string[] {
  return readdirSync(outDir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(outDir, join(entry.parentPath, entry.name)))
    .filter((file) => !file.endsWith('.js') && !METADATA.has(file))
    .map((file) => file.split(sep).join('/'))
    .sort();
}
