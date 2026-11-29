import { randomSource } from 'tools-test-isolated/generate';
import { selectSignIn } from '../select-sign-in.ts';
import type { SignIn, SignInDeps, SignInOption } from '../sign-in.ts';
import { fakeDeps } from './fake-deps.unit.ts';

// Generic selection: options under generated keys, so nothing here depends on which options the host has
describe.each([1, 2, 3])('selectSignIn (seed %i)', (seed) => {
  const random = randomSource(seed);
  const keys = Array.from(new Set(Array.from({ length: random.int(2, 4) }, () => random.word(3, 8))));
  const fallback = random.pick(keys);
  const made: Array<{ key: string; settings: unknown; deps: SignInDeps; signIn: SignIn }> = [];
  const options = Object.fromEntries(
    keys.map((key): [string, SignInOption] => [
      key,
      {
        create: (settings, deps): SignIn => {
          const signIn: SignIn = {
            session: () => Promise.resolve({ state: 'open' }),
            signIn: () => Promise.resolve(),
            signOut: () => Promise.resolve(),
            accountMenu: () => ({ heading: '', items: [] }),
          };
          made.push({ key, settings, deps, signIn });
          return signIn;
        },
      },
    ]),
  );

  beforeEach(() => {
    made.length = 0;
  });

  it('uses the fallback when the registry has no auth, handing it the deps', () => {
    const deps = fakeDeps('https://host.example/capstone').deps;
    const signIn = selectSignIn(options, fallback, undefined, deps);
    expect(made).toHaveLength(1);
    expect(made[0]).toMatchObject({ key: fallback, settings: undefined, deps });
    expect(signIn).toBe(made[0]?.signIn);
  });

  it('picks the option auth.kind names and hands it the settings unread', () => {
    const kind = random.pick(keys);
    const settings = { [random.key()]: random.word() };
    selectSignIn(options, fallback, { kind, settings }, fakeDeps('https://host.example/capstone').deps);
    expect(made).toHaveLength(1);
    expect(made[0]?.key).toBe(kind);
    expect(made[0]?.settings).toBe(settings);
  });

  it('refuses a kind that is not a key, naming the keys', () => {
    const kind = `${random.word(3, 8)}-x`;
    expect(() => selectSignIn(options, fallback, { kind }, fakeDeps('https://host.example/capstone').deps)).toThrow(
      `sign-in: registry auth.kind '${kind}' is not one of ${Object.keys(options).join(', ')}`,
    );
    expect(made).toEqual([]);
  });
});
