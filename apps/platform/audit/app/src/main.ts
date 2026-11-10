import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runExport } from './job.ts';

// The build output folder: the package.json (the version) sits beside main.js
const HERE = dirname(fileURLToPath(import.meta.url));

process.exitCode = await runExport(process.argv.slice(2), process.env, { folder: HERE, stdout: process.stdout, stderr: process.stderr });
