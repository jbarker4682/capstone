#!/usr/bin/env node

// tools/test/unit/bin/vitest.js: forwards to the real Vitest CLI resolved from tools-test-unit's own deps
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);

// vitest's "exports" doesn't expose its CLI entry, so resolve via package.json
const bin = join(dirname(require.resolve('vitest/package.json')), 'vitest.mjs');
await import(pathToFileURL(bin).href);
