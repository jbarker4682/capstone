#!/usr/bin/env node

// tools/test/e2e/bin/e2e-fixtures.js: `e2e-fixtures` builds every fixtures/<folder> holding a package.json with `build web`
import { main } from '../src/cli.ts';

await main('e2e-fixtures');
