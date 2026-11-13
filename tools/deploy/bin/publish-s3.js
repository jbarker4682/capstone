#!/usr/bin/env node

// tools/deploy/bin/publish-s3.js: `publish-s3 --project <dir>... --version-suffix <s> [--bucket <name>] [--allow-existing]` uploads each build to its immutable S3 version prefix
import { main } from '../src/cli.ts';

await main('publish-s3');
