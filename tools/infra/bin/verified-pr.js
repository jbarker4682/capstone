#!/usr/bin/env node

// tools/infra/bin/verified-pr.js: `verified-pr --sha <commit>` prints verified=true|false and run-id=<ci.yml run> for $GITHUB_OUTPUT: whether the merged pull request into main that introduced the commit has a head with the same files and a passing verify status
import { main } from '../src/cli.ts';

await main('verified-pr');
