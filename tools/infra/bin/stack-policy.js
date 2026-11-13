#!/usr/bin/env node

// tools/infra/bin/stack-policy.js: `stack-policy` prints the OIDC stack policy that deploy-oidc applies
import { main } from '../src/cli.ts';

await main('stack-policy');
