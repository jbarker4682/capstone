#!/usr/bin/env node

// tools/deploy/bin/release.js: `release --registry <file> [--cdn <dir>]` validates the registry and makes it live as <cdn>/registry.json
import { main } from '../src/cli.ts';

main('release');
