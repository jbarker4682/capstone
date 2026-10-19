#!/usr/bin/env node

// tools/deploy/bin/publish.js: `publish [--host] [--cdn <dir>] [--version <v>]` copies the CDN-served build files into <cdn>/<app-id>/<version>
import { main } from '../src/cli.ts';

main('publish');
