// @vitest-environment jsdom
import { axe } from './a11y.ts';

describe('axe', () => {
  it('passes compliant markup', async () => {
    document.body.innerHTML = '<main><img src="x.png" alt="logo"></main>';
    expect(await axe(document.body)).toHaveNoViolations();
  });

  it('fails markup with a violation and names the rule', async () => {
    document.body.innerHTML = '<main><img src="x.png"></main>';
    const results = await axe(document.body);
    expect(() => expect(results).toHaveNoViolations()).toThrow(/image-alt/);
  });
});
