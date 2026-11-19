#!/usr/bin/env node

// tools/infra/bin/verify-guardrails.js: `verify-guardrails` checks the hand-made $50 budget and $5 anomaly alert exist
import { main } from '../src/cli.ts';

await main('verify-guardrails');
