import localRegistry from '../../../registry/local.json' with { type: 'json' };
import { DEFAULT_SIGN_IN, SIGN_IN_OPTIONS } from '../options.ts';
import { selectSignIn } from '../select-sign-in.ts';
import { fakeDeps } from './fake-deps.unit.ts';

// The composition module's default: a registry without auth (the e2e registries) shows the workspace ungated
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

  // A local run's registry names its option by kind, so a kind the table lost would fail every local page load
  it("the local registry's auth.kind is a key of the table", () => {
    expect(Object.keys(SIGN_IN_OPTIONS)).toContain(localRegistry.auth.kind);
  });
});
