#!/usr/bin/env node

// tools/deploy/bin/serve-cdn.js: `serve-cdn [--dir <cdn>] [--port <n>] [--route <prefix>=<url>]...` serves the local CDN
import { main } from '../src/cli.ts';

main('serve-cdn');
