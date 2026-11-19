#!/usr/bin/env node

// tools/infra/bin/aws-check.js: `aws-check` checks the AWS CLI, uvx, the profile's sign-in and the aws-mcp server
import { main } from '../src/cli.ts';

await main('aws-check');
