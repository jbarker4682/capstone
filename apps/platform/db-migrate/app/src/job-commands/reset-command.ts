import { requiredUrl } from '../config.ts';
import type { JobCommand, RunCommand } from '../job-command.ts';
import { isPersonaLogin, PERSONA_LOGINS, type PersonaLogin } from '../personas.ts';
import { runReset } from '../seed.ts';

const PERSONA_OPTION = '--persona';

const USAGE = `[${PERSONA_OPTION} <login>]`;

/** The refusal of an unknown login, built from the persona registry; the value given is never part of it. */
export const PERSONA_REFUSAL = `${PERSONA_OPTION} must be one of ${PERSONA_LOGINS.join(', ')}`;

// Soft-deletes each persona's live expenses and adds its sample set again: the one the option names, else every one
function reset(persona?: PersonaLogin): RunCommand {
  return async ({ config, secrets, traceId, print }) => {
    const input = { databaseUrl: requiredUrl(config, 'databaseUrl'), tenant: config.tenant, secrets, traceId };
    for (const line of await runReset(input, persona)) {print(line);}
  };
}

/** `reset [--persona <login>]`: the one command with an option, so it owns its parsing. */
export const resetCommand: JobCommand = {
  uses: 'databaseUrl',
  usage: USAGE,
  prepare: (rest) => {
    if (rest.length === 0) {return { run: reset() };}
    const [flag, value, ...extra] = rest;
    if (flag !== PERSONA_OPTION || value === undefined || extra.length > 0) {return { refusal: `takes only ${USAGE}` };}
    if (!isPersonaLogin(value)) {return { refusal: PERSONA_REFUSAL };}
    return { run: reset(value) };
  },
};
