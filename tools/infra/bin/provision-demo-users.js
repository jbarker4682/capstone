#!/usr/bin/env node

// tools/infra/bin/provision-demo-users.js: `provision-demo-users --user-pool-id <id> [--rotate]` creates the demo personas in Cognito and prints each new password once
import { main } from '../src/cli.ts';

await main('provision-demo-users');
