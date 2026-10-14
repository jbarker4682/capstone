#!/usr/bin/env node

// tools/lint/bin/eslint.js: forwards to the real ESLint CLI resolved from tools-lint's own deps
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);

// eslint's "exports" doesn't expose bin/, so resolve via package.json
const bin = join(dirname(require.resolve('eslint/package.json')), 'bin/eslint.js');
await import(pathToFileURL(bin).href);