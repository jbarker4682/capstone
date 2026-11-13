#!/usr/bin/env node

// tools/infra/bin/invoke-migrate.js: `invoke-migrate --command <c> --tenant <t>` runs one migration command on the deployed Lambda
import { main } from '../src/cli.ts';

await main('invoke-migrate');
