import { DEFAULT_SIGN_IN, SIGN_IN_OPTIONS } from '../options.ts';
import { selectSignIn } from '../select-sign-in.ts';
import { fakeDeps } from './fake-deps.unit.ts';

// The composition module's default: a registry without auth (local and e2e runs) shows the workspace ungated
describe('the host sign-in table', () => {
  it('defaults to an option of its own table', () => {
    expect(Object.keys(SIGN_IN_OPTIONS)).toContain(DEFAULT_SIGN_IN);
  });

  it('with no auth, the session is open and nothing is fetched or navigated', async () => {
    const page = fakeDeps('https://host.example/capstone');
    const signIn = selectSignIn(SIGN_IN_OPTIONS, DEFAULT_SIGN_IN, undefined, page.deps);
    await expect(signIn.session()).resolves.toEqual({ state: 'open' });
    expect(page.events).toEqual([]);
  });
});
