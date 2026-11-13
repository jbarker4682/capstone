import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runJob } from './job.ts';

// The build output folder: package.json (the version) and migrations/<domain> sit beside main.js
const HERE = dirname(fileURLToPath(import.meta.url));

const { exitCode } = await runJob(process.argv.slice(2), process.env, { folder: HERE, stdout: process.stdout, stderr: process.stderr });
process.exitCode = exitCode;
