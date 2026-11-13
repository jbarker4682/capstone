#!/usr/bin/env node

// tools/deploy/bin/release-s3.js: `release-s3 (--registry <file> --version-suffix <s> | --registry-overrides <json> | --restore <dir>)` makes a release live through CloudFront
import { main } from '../src/cli.ts';

await main('release-s3');
