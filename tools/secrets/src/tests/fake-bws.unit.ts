import { randomBytes } from 'node:crypto';
import type { BwsResult, BwsRun } from '../bws.ts';

export const generated = (prefix: string): string => `${prefix}_${randomBytes(4).toString('hex').toUpperCase()}`;

export interface FakeBws {
  readonly run: BwsRun;
  readonly calls: { readonly args: readonly string[]; readonly env: Readonly<Record<string, string>> }[];
}

/** A `bws` that answers `secret list` with these secrets and each other call with `other`, recording every call. */
export function fakeBws(secrets: readonly { key: string; value: string }[], other: (args: readonly string[]) => BwsResult = () => ({ code: 0, stdout: '', stderr: '' })): FakeBws {
  const calls: FakeBws['calls'] = [];
  const run: BwsRun = (args, env) => {
    calls.push({ args, env });
    if (args[0] === 'secret' && args[1] === 'list') {
      const listed = secrets.map(({ key, value }) => ({ object: 'secret', id: randomBytes(16).toString('hex'), projectId: args[2], key, value, note: '' }));
      return Promise.resolve({ code: 0, stdout: JSON.stringify(listed), stderr: '' });
    }
    return Promise.resolve(other(args));
  };
  return { run, calls };
}
