#!/usr/bin/env node

// tools/deploy/bin/publish-package.js: `publish-package --dry-run` packs the package in the current folder and prints
// its files and manifest (a package's nx-release-publish script); without --dry-run it refuses until #184
import { main } from '../src/cli.ts';

main('publish-package');
