import type { Env } from 'runtime-agnostic-shared-config';
import { generated, SEEDS } from '../../../tests/support/generated-data.ts';
import type { AuthOption, AuthSettings, AuthStrategy } from '../auth-strategy.ts';
import { AUTH_MODE, selectAuth } from '../select-auth.ts';

// A generated registry, so the selection is shown to work for any option names, never for the real ones
function registry(seed: number) {
  const { random, fresh } = generated(seed);
  const strategy: AuthStrategy = { resolve: () => Promise.reject(new Error('not resolved here')), routes: [] };
  const read: Env[] = [];
  const results = new Map<string, AuthSettings>();
  const options: Record<string, AuthOption> = {};
  for (const key of Array.from({ length: random.int(1, 4) }, fresh)) {
    const result: AuthSettings = random.bool() ? { ok: true, build: () => strategy } : { ok: false, errors: [fresh(), fresh()] };
    results.set(key, result);
    options[key] = {
      read: (env) => {
        read.push(env);
        return result;
      },
    };
  }
  return { random, fresh, options, results, read };
}

describe.each(SEEDS)('selectAuth (seed %i)', (seed) => {
  it(`refuses an unset ${AUTH_MODE} with one error naming every option`, () => {
    const { options, read } = registry(seed);
    const result = selectAuth({}, options);

    expect(result).toEqual({ ok: false, errors: [expect.stringContaining(`${AUTH_MODE} is required`)] });
    for (const key of Object.keys(options)) {expect(JSON.stringify(result)).toContain(key);}
    expect(read).toEqual([]);
  });

  it(`refuses an ${AUTH_MODE} that is no option's key, naming every option`, () => {
    const { options, fresh, read } = registry(seed);
    const result = selectAuth({ [AUTH_MODE]: fresh() }, options);

    expect(result).toEqual({ ok: false, errors: [expect.stringContaining(`${AUTH_MODE} must be`)] });
    for (const key of Object.keys(options)) {expect(JSON.stringify(result)).toContain(key);}
    expect(read).toEqual([]);
  });

  it("returns the named option's own result, its errors included, read from the same settings", () => {
    const { options, results, random, read } = registry(seed);
    const key = random.pick(Object.keys(options));
    const env = { [AUTH_MODE]: key };

    expect(selectAuth(env, options)).toBe(results.get(key));
    expect(read).toEqual([env]);
  });
});
