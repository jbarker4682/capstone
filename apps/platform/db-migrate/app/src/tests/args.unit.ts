import { parseJobArgs, USAGE } from '../args.ts';

describe('parseJobArgs', () => {
  it('reads each command, and the tenant for secrets-init', () => {
    expect(parseJobArgs(['bootstrap'])).toEqual({ command: 'bootstrap' });
    expect(parseJobArgs(['migrate'])).toEqual({ command: 'migrate' });
    expect(parseJobArgs(['install'])).toEqual({ command: 'install' });
    expect(parseJobArgs(['seed'])).toEqual({ command: 'seed' });
    expect(parseJobArgs(['reset'])).toEqual({ command: 'reset' });
    expect(parseJobArgs(['recreate'])).toEqual({ command: 'recreate' });
    expect(parseJobArgs(['secrets-init', '--tenant', 'local'])).toEqual({ command: 'secrets-init', tenant: 'local' });
  });

  it.each([[[]], [['serve']], [['migrate', '--tenant', 'acme']], [['install', 'extra']], [['seed', '--tenant', 'acme']], [['recreate', '--tenant', 'demo']], [['secrets-init']]])(
    'refuses %j with the usage line',
    (argv) => {
      expect(() => parseJobArgs(argv)).toThrow(USAGE);
    },
  );

  it.each([[['migrate', '--secret-flag=super-secret']], [['install', 'super-secret']], [['secrets-init', '--tenant', 'local', '--secret-flag=super-secret']]])(
    'refuses %j without echoing the argument',
    (argv) => {
      let message = '';
      try {
        parseJobArgs(argv);
      } catch (error) {
        message = error instanceof Error ? error.message : String(error);
      }
      expect(message).toContain(USAGE);
      expect(message).not.toContain('secret-flag');
      expect(message).not.toContain('super-secret');
    },
  );
});
