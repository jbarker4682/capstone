import { COMMANDS, commandsUsing, isCommand, JOB_COMMANDS } from '../job-commands.ts';

describe('the command registry', () => {
  it('lists every registered command once, in the registry order', () => {
    expect(COMMANDS).toEqual(Object.keys(JOB_COMMANDS));
    for (const command of COMMANDS) {expect(isCommand(command)).toBe(true);}
  });

  it.each([['drop'], ['secrets-init'], ['toString'], ['constructor'], [''], [undefined], [1], [null]])('refuses %j, which it does not register', (value) => {
    expect(isCommand(value)).toBe(false);
  });

  // The security boundary itself (ADR 0098): only the commands that connect as the admin read the admin URL, so only
  // they run on the break-glass admin function; the nightly reset and deploy's migrate and seed never can
  it('has only the commands that connect as the admin read the admin URL, and the rest the base URL', () => {
    expect(commandsUsing('adminUrl')).toEqual(['bootstrap', 'install', 'recreate', 'drop-undeclared-groups']);
    expect(commandsUsing('databaseUrl')).toEqual(['migrate', 'seed', 'reset', 'go-live']);
  });
});
