#!/usr/bin/env node

// tools/login/bin/login-check.js: `login-check [account...]` checks those logins (all without names);
// `login-check --command "<shell line>"` checks the logins that line needs, for the agent hook (#288)
import { main } from '../src/cli.ts';

process.exitCode = await main(process.argv.slice(2));
