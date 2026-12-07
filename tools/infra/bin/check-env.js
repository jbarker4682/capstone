#!/usr/bin/env node

// tools/infra/bin/check-env.js: `check-env` checks that AWS_DEMO_ACCOUNT_ID, AWS_DEMO_ZONE_ID and AWS_DEMO_ZONE_NAME are set and well-formed
import { main } from '../src/cli.ts';

await main('check-env');
