#!/usr/bin/env node

// tools/lint/bin/eslint-typed.js: the type-aware rules inside each project's typecheck target (#255). Forwards to the
// real ESLint CLI with tools-lint's typed config, on the project folder it runs in, with its own suppressions file:
// lint keeps eslint-suppressions.json, and a shared file would read these rules' entries as unused there (exit 2).
// A project with no type-aware findings reads tools-lint's one empty file instead of keeping its own (owner,
// 2026-11-19; typedSuppressionsLocation). Clean-up once the last suppression of both kinds is fixed: delete that file,
// the fallback and --suppressions-location (#258).
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { TYPED_SUPPRESSIONS, typedSuppressionsLocation } from '../src/configs/typed-suppressions.ts';

const require = createRequire(import.meta.url);
const config = fileURLToPath(new URL('../src/configs/typed.eslint.config.ts', import.meta.url));
const shared = fileURLToPath(new URL('../src/configs/no-typed-suppressions.json', import.meta.url));
const args = process.argv.slice(2);
const location = typedSuppressionsLocation(args, existsSync(TYPED_SUPPRESSIONS), shared);

process.argv.splice(2, 0, '-c', config, '--suppressions-location', location, '.');

// eslint's "exports" doesn't expose bin/, so resolve via package.json
const bin = join(dirname(require.resolve('eslint/package.json')), 'bin/eslint.js');
await import(pathToFileURL(bin).href);
