import { parseJobArgs, USAGE } from '../args.ts';
import { COMMANDS, JOB_COMMANDS } from '../job-commands.ts';
import { PERSONA_REFUSAL } from '../job-commands/reset-command.ts';
import { PERSONA_LOGINS } from '../personas.ts';

function refusal(argv: readonly string[]): string {
  try {
    parseJobArgs(argv);
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  return '';
}

// The commands that take options, and those that take none, from the registry
const withOptions = COMMANDS.filter((command) => JOB_COMMANDS[command].usage !== undefined);
const withoutOptions = COMMANDS.filter((command) => JOB_COMMANDS[command].usage === undefined);

describe('parseJobArgs', () => {
  it.each(COMMANDS)('reads %s', (command) => {
    expect(parseJobArgs([command]).command).toBe(command);
  });

  it.each(withOptions.flatMap((command) => PERSONA_LOGINS.map((login): [string, string] => [command, login])))('reads %s --persona %s', (command, login) => {
    expect(parseJobArgs([command, '--persona', login]).command).toBe(command);
  });

  it.each([[[]], [['serve']], [['secrets-init']], [['toString']], [['migrate', '--tenant', 'acme']], [['install', 'extra']], [['recreate', '--tenant', 'demo']]])(
    'refuses %j with the usage line',
    (argv) => {
      expect(() => parseJobArgs(argv)).toThrow(USAGE);
    },
  );

  it.each([[['migrate', '--secret-flag=super-secret']], [['install', 'super-secret']]])('refuses %j without echoing the argument', (argv) => {
    const message = refusal(argv);
    expect(message).toContain(USAGE);
    expect(message).not.toContain('secret-flag');
    expect(message).not.toContain('super-secret');
  });

  it.each(withoutOptions)('refuses %s --persona as taking no options', (command) => {
    const login = PERSONA_LOGINS[0] ?? '';
    expect(refusal([command, '--persona', login])).toBe(`${command} takes no options\n${USAGE}`);
  });

  describe.each(withOptions)('%s', (command) => {
    it('refuses an unknown login with the persona list, without echoing it', () => {
      const message = refusal([command, '--persona', 'super-secret']);
      expect(message).toBe(`${command} ${PERSONA_REFUSAL}\n${USAGE}`);
      for (const login of PERSONA_LOGINS) {expect(message).toContain(login);}
      expect(message).not.toContain('super-secret');
    });

    it.each([
      [['--persona']],
      [['--persona', PERSONA_LOGINS[0] ?? '', 'super-secret']],
      [['--other', 'super-secret']],
      [['super-secret']],
    ])('refuses %j without echoing it', (rest) => {
      const message = refusal([command, ...rest]);
      expect(message).toBe(`${command} takes only ${JOB_COMMANDS[command].usage ?? ''}\n${USAGE}`);
      expect(message).not.toContain('super-secret');
      expect(message).not.toContain('--other');
    });
  });

  it('shows each command, with its options, in the usage line', () => {
    expect(withOptions.length).toBeGreaterThan(0);
    for (const command of withoutOptions) {expect(USAGE).toContain(command);}
    for (const command of withOptions) {expect(USAGE).toContain(`${command} ${JOB_COMMANDS[command].usage ?? ''}`);}
    expect(USAGE).toContain('reset [--persona <login>]');
  });
});
