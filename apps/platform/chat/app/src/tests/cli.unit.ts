import { AUTH_MODE } from '../auth/select-auth.ts';
import { COGNITO_ISSUER } from '../auth/cognito/cognito-settings.ts';
import { OWNER_ID } from '../auth/local/local-auth.ts';
import { AUTH_OPTIONS, parseCommand, readSettings } from '../cli.ts';

describe('parseCommand', () => {
  it.each([
    [[], 'serve'],
    // Migrations moved to the migration job (FR-028)
    [['migrate'], 'usage'],
    [['serve'], 'usage'],
    [['--help'], 'usage'],
  ])('%j → %s', (args, command) => {
    expect(parseCommand(args)).toBe(command);
  });
});

const errorsOf = (result: ReturnType<typeof readSettings>): string[] => ('errors' in result ? result.errors : []);

// The composition module's own registry: these are the only tests that name an option
describe('readSettings', () => {
  it(`joins the ${AUTH_MODE} error with every other setting's, naming each registered option`, () => {
    const errors = errorsOf(readSettings({}));
    const mode = errors.find((error) => error.startsWith(AUTH_MODE));

    expect(mode).toBeDefined();
    for (const key of Object.keys(AUTH_OPTIONS)) {expect(mode).toContain(key);}
    expect(errors).toContainEqual(expect.stringContaining('DATABASE_URL is required'));
  });

  it(`refuses the cognito option when ${COGNITO_ISSUER} is set, with the other errors`, () => {
    const mode: keyof typeof AUTH_OPTIONS = 'cognito';
    const errors = errorsOf(readSettings({ [AUTH_MODE]: mode, [COGNITO_ISSUER]: 'https://issuer.example' }));

    expect(errors).toContainEqual(expect.stringContaining(`${COGNITO_ISSUER} must not be set`));
    expect(errors).toContainEqual(expect.stringContaining('DATABASE_URL is required'));
  });

  it(`refuses the local option's invalid ${OWNER_ID.name}, with the other errors`, () => {
    const mode: keyof typeof AUTH_OPTIONS = 'local';
    const errors = errorsOf(readSettings({ [AUTH_MODE]: mode, [OWNER_ID.name]: 'Not A Login' }));

    expect(errors).toContainEqual(expect.stringContaining(`${OWNER_ID.name} must be`));
    expect(errors).toContainEqual(expect.stringContaining('DATABASE_URL is required'));
  });

  it.each(Object.keys(AUTH_OPTIONS))(`gives no ${AUTH_MODE} error for the registered option %s`, (mode) => {
    expect(errorsOf(readSettings({ [AUTH_MODE]: mode })).filter((error) => error.startsWith(AUTH_MODE))).toEqual([]);
  });
});
