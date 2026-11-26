import { fakeDeps } from '../../tests/fake-deps.unit.ts';
import { noSignIn } from '../none.ts';

describe('the none sign-in option', () => {
  it('reports an open session, and signing in or out touches nothing', async () => {
    const page = fakeDeps('https://host.example/capstone?code=x&state=y');
    const signIn = noSignIn.create(undefined, page.deps);
    await expect(signIn.session()).resolves.toEqual({ state: 'open' });
    await signIn.signIn();
    await signIn.signOut();
    expect(page.events).toEqual([]);
    expect(page.stored.size).toBe(0);
  });
});
