#!/usr/bin/env node

// tools/secrets/bin/seed-local-secrets.js: `seed-local-secrets [--token-env <NAME>]` creates the local Bitwarden
// project's generated secrets once; the developer runs it, never an agent (ADR 0089)
import { main } from '../src/seed-local-secrets.ts';

process.exitCode = await main(process.argv.slice(2));
