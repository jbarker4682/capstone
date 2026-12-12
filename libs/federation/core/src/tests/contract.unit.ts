import type { MicroFrontendModule, MountProps } from '../types.ts';

// Type-level contract checks (typecheck-unit enforces each @ts-expect-error)
describe('MicroFrontendModule', () => {
  it('accepts a module with mount and unmount', () => {
    const module: MicroFrontendModule = { mount: () => {}, unmount: () => {} };
    expectTypeOf(module.mount).parameter(1).toEqualTypeOf<MountProps>();
    expectTypeOf<MountProps>().toHaveProperty('navigate');
    expectTypeOf<MountProps>().toHaveProperty('onError');
    expectTypeOf<MountProps>().toHaveProperty('config');
    expectTypeOf<MountProps['onError']>().parameter(0).toEqualTypeOf<Error>();
  });

  it('takes an optional onUnauthorized for a host with sign-in, called with nothing', () => {
    // A host with no sign-in passes none
    const withoutSignIn: MountProps = { basePath: '/capstone/a', path: '/capstone/a', navigate: () => {}, onError: () => {}, config: {} };
    expectTypeOf<MountProps>().toHaveProperty('onUnauthorized');
    expectTypeOf<MountProps['onUnauthorized']>().toEqualTypeOf<(() => void) | undefined>();
    // @ts-expect-error onUnauthorized takes no arguments
    const wrongCallback: MountProps = { ...withoutSignIn, onUnauthorized: (_reason: string) => {} };
    expect([withoutSignIn, wrongCallback]).toHaveLength(2);
  });

  it('rejects incomplete modules and wrong props', () => {
    // @ts-expect-error unmount is required
    const missing: MicroFrontendModule = { mount: () => {} };
    const wrongProps: MicroFrontendModule = {
      // @ts-expect-error mount receives MountProps, not a string
      mount: (_container: HTMLElement, _props: string) => {},
      unmount: () => {},
    };
    expect([missing, wrongProps]).toHaveLength(2);
  });
});
