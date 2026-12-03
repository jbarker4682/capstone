#!/usr/bin/env node

// tools/test/e2e/bin/with-postgres.js: `with-postgres [--url-env <NAME>] [--base-url-env <NAME>] [--admin-password-env <NAME>] [--secret-env <NAME>]... [--setup <command>]... [--seed <file.sql>] -- <command...>` runs a command against a throwaway PostgreSQL
import { main } from '../src/with-postgres.ts';

await main();
