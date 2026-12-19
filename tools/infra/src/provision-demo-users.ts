import { randomInt } from 'node:crypto';
import { parseArgs } from 'node:util';

/** The user pool, as the command needs it; injected so tests pass an in-memory one and the AWS SDK stays in cli.ts. */
export interface UserDirectory {
  /** Every username the pool holds. */
  readonly existing: () => Promise<readonly string[]>;
  /** Creates the user without sending an invitation. */
  readonly create: (login: string) => Promise<void>;
  /** Sets a password the user signs in with at once, with no change asked for. */
  readonly setPermanentPassword: (login: string, password: string) => Promise<void>;
}

export interface ProvisionOptions {
  /** Sets a new password on personas that already exist too. */
  readonly rotate: boolean;
  readonly newPassword: () => string;
}

export interface ProvisionArgs {
  readonly userPoolId: string;
  readonly rotate: boolean;
}

/** Checks the flags before any call to AWS. */
export function parseProvisionArgs(args: string[]): ProvisionArgs {
  const { values } = parseArgs({ args, options: { 'user-pool-id': { type: 'string' }, rotate: { type: 'boolean', default: false } } });
  const userPoolId = values['user-pool-id'];
  if (userPoolId === undefined || userPoolId === '') {throw new Error('provision-demo-users: --user-pool-id <id> is required');}
  return { userPoolId, rotate: values.rotate };
}

/**
 * Creates each persona the pool lacks, with a permanent password, and keeps one that exists unless `rotate` is set
 * (spec 014 T013, research R7). The lines it returns are printed once to the owner's terminal and hold the new
 * passwords: nothing else ever holds them but Cognito and the owner's password manager (ADR 0089).
 */
export async function provisionDemoUsers(directory: UserDirectory, logins: readonly string[], options: ProvisionOptions): Promise<string[]> {
  const existing = new Set(await directory.existing());
  const lines: string[] = [];
  for (const login of logins) {
    const exists = existing.has(login);
    if (exists && !options.rotate) {
      lines.push(`kept ${login}`);
      continue;
    }
    const password = options.newPassword();
    if (!exists) {await directory.create(login);}
    await directory.setPermanentPassword(login, password);
    lines.push(`${exists ? 'rotated' : 'created'} ${login} ${password}`);
  }
  return lines;
}

/** The pool's policy asks for upper case, lower case, a digit and a symbol; these symbols need no shell quoting. */
export const PASSWORD_CLASSES: readonly string[] = ['ABCDEFGHIJKLMNOPQRSTUVWXYZ', 'abcdefghijklmnopqrstuvwxyz', '0123456789', '-_.!'];
export const PASSWORD_LENGTH = 24;

const pick = (from: string): string => from.charAt(randomInt(from.length));

/** A random password with at least one character of each class, from a cryptographic source. */
export function generatePassword(): string {
  const all = PASSWORD_CLASSES.join('');
  const characters = [...PASSWORD_CLASSES.map(pick), ...Array.from({ length: PASSWORD_LENGTH - PASSWORD_CLASSES.length }, () => pick(all))];
  // Fisher-Yates, so the one-per-class characters are not always first
  for (let index = characters.length - 1; index > 0; index -= 1) {
    const other = randomInt(index + 1);
    [characters[index], characters[other]] = [characters[other] ?? '', characters[index] ?? ''];
  }
  return characters.join('');
}
