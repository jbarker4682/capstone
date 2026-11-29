#!/usr/bin/env node

// tools/dev/bin/dev-stack.js: `dev-stack plan` writes the gitignored local registry and prints which apps to publish.
import { main } from '../src/cli.ts';

process.exitCode = await main(process.argv.slice(2));
