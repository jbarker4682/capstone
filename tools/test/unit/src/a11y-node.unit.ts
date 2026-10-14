// @vitest-environment node
import { axe, configureAxe, DOM_REQUIRED } from './a11y.ts';

describe('axe outside the DOM environment', () => {
  it('rejects with a DOM-required message', async () => {
    await expect(axe('<img src="x.png">')).rejects.toThrow(DOM_REQUIRED);
  });

  it('rejects from a configured runner too', async () => {
    await expect(configureAxe({})('<img src="x.png">')).rejects.toThrow(DOM_REQUIRED);
  });
});
