#!/usr/bin/env node

// tools/infra/bin/ci-base.js: `ci-base --branch <name>` prints the commit CI compares HEAD with: the last passing ci.yml run HEAD contains, else the merge base with main
import { main } from '../src/cli.ts';

await main('ci-base');
