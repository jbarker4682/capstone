import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { disallowedOutput, outputMessage } from './output.ts';

let out: string;

beforeEach(() => {
  out = mkdtempSync(join(tmpdir(), 'tools-build-output-'));
  mkdirSync(join(out, 'chunks'));
  mkdirSync(join(out, '.vite'));
  for (const file of ['main.js', 'remoteEntry.js', 'chunks/a-1.js', 'mf-manifest.json', 'mf-stats.json', '.vite/manifest.json']) {
    writeFileSync(join(out, file), '');
  }
});

afterEach(() => {
  rmSync(out, { recursive: true, force: true });
});

describe('disallowedOutput', () => {
  it('allows JavaScript and federation metadata', () => {
    expect(disallowedOutput(out)).toEqual([]);
  });

  it('lists anything else, including metadata names in the wrong place', () => {
    writeFileSync(join(out, 'index.html'), '');
    writeFileSync(join(out, 'chunks/style.css'), '');
    writeFileSync(join(out, 'chunks/mf-manifest.json'), '');
    expect(disallowedOutput(out)).toEqual(['chunks/mf-manifest.json', 'chunks/style.css', 'index.html']);
  });
});

describe('outputMessage', () => {
  it('names the file and what is allowed', () => {
    expect(outputMessage('index.html')).toBe(
      'index.html: web output may contain only JavaScript and federation metadata (mf-manifest.json, mf-stats.json, .vite/manifest.json)',
    );
  });
});
