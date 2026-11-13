#!/usr/bin/env node

// tools/infra/bin/init-secrets.js: `init-secrets [--tenant demo]` puts the demo passwords in SSM once, never overwriting (owner only)
import { main } from '../src/cli.ts';

await main('init-secrets');
