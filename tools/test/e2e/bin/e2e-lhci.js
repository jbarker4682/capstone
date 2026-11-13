#!/usr/bin/env node

// tools/test/e2e/bin/e2e-lhci.js: `e2e-lhci [--config e2e.deploy.json] [--url /capstone]... [--port 4370] [--route <prefix>=<url>]... [--service <command> --service-ready <url>]` fills the test CDN and runs Lighthouse CI against it
import { main } from '../src/cli.ts';

await main('e2e-lhci');
