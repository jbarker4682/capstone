import { runBootstrap } from '../commands.ts';
import { requiredUrl } from '../config.ts';
import { noOptions, type CommandRun, type JobCommand } from '../job-command.ts';

/** Creates the tenant's database, logins and `sys` schema as the admin; prints `created` or `exists`. */
export async function bootstrap({ config, secrets, print }: CommandRun): Promise<void> {
  print(await runBootstrap({ adminUrl: requiredUrl(config, 'adminUrl'), tenant: config.tenant, secrets }));
}

export const bootstrapCommand: JobCommand = { uses: 'adminUrl', prepare: noOptions(bootstrap) };
