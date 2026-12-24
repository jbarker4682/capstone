import { requiredUrl } from '../config.ts';
import { noOptions, type CommandRun, type JobCommand } from '../job-command.ts';
import { runSeed } from '../seed.ts';

/** Adds each persona's sample set when it has no live sample rows; prints one line per persona. */
async function seed({ config, secrets, traceId, print }: CommandRun): Promise<void> {
  for (const line of await runSeed({ databaseUrl: requiredUrl(config, 'databaseUrl'), tenant: config.tenant, secrets, traceId })) {print(line);}
}

export const seedCommand: JobCommand = { uses: 'databaseUrl', prepare: noOptions(seed) };
