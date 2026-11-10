import type { MicroFrontendModule, MountProps } from './contract.ts';

// Type-level contract checks (typecheck-unit enforces each @ts-expect-error)
describe('MicroFrontendModule', () => {
  it('accepts a module with mount and unmount', () => {
    const module: MicroFrontendModule = { mount: () => {}, unmount: () => {} };
    expectTypeOf(module.mount).parameter(1).toEqualTypeOf<MountProps>();
    expectTypeOf<MountProps>().toHaveProperty('navigate');
    expectTypeOf<MountProps>().toHaveProperty('onError');
    expectTypeOf<MountProps>().toHaveProperty('config');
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
