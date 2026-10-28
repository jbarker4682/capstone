#!/usr/bin/env node

// tools/build/bin/check-package.js: `check-package` checks the built package in the current folder (publint,
// manifest rules, type resolution, API report); run by the package's package-check target after build
import { runCheckPackage } from '../src/check-package.ts';

await runCheckPackage();
