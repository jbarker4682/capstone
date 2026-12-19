import { TOOLING_PROJECT, type BwsRun } from 'tools-secrets';

// The tooling project's two settings, as a developer's session sets them (ADR 0089); test values, never real ones
export const TOOLING_TOKEN = 'tooling-token-for-tests-0123456789';
export const TOOLING_ENV: Readonly<Record<string, string>> = {
  [TOOLING_PROJECT.projectIdEnv]: 'tooling-project-id-for-tests',
  [TOOLING_PROJECT.tokenEnv]: TOOLING_TOKEN,
};

export interface FakeVault {
  /** The project's secrets by key; a test removes or changes one to see how a reviewer is refused. */
  readonly secrets: Map<string, string>;
  /** Each bws call's arguments and environment. */
  readonly calls: { readonly args: readonly string[]; readonly env: Readonly<Record<string, string>> }[];
  readonly bws: BwsRun;
}

/** A `bws` that lists the vault's secrets as `bws secret list <project id> --output json` prints them. */
export function fakeVault(keys: Readonly<Record<string, string>>): FakeVault {
  const secrets = new Map(Object.entries(keys));
  const calls: FakeVault['calls'] = [];
  const bws: BwsRun = (args, env) => {
    calls.push({ args, env });
    const listed = [...secrets].map(([key, value]) => ({ object: 'secret', key, value, projectId: args[2] }));
    return Promise.resolve({ code: 0, stdout: JSON.stringify(listed), stderr: '' });
  };
  return { secrets, calls, bws };
}
