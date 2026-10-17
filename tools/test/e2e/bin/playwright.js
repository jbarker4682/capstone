#!/usr/bin/env node

// tools/test/e2e/bin/playwright.js: forwards to the Playwright Test CLI resolved from tools-test-e2e's own deps
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);

// @playwright/test's "exports" doesn't expose cli.js, so resolve via package.json
const cli = join(dirname(require.resolve('@playwright/test/package.json')), 'cli.js');
await import(pathToFileURL(cli).href);
