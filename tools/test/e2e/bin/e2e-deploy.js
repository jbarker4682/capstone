#!/usr/bin/env node

// tools/test/e2e/bin/e2e-deploy.js: `e2e-deploy [--config e2e.deploy.json]` publishes into the project's test CDN and releases its registry
import { main } from '../src/cli.ts';

await main('e2e-deploy');
