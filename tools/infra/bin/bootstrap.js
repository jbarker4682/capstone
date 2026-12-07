#!/usr/bin/env node

// tools/infra/bin/bootstrap.js: `bootstrap` runs `cdk bootstrap` for the account in AWS_DEMO_ACCOUNT_ID, in us-east-1
import { main } from '../src/cli.ts';

await main('bootstrap');
