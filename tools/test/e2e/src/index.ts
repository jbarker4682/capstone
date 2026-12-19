import AxeBuilder from '@axe-core/playwright';
import { expect as baseExpect, type Page } from '@playwright/test';
import type { AxeResults, RuleObject } from 'axe-core';
import { toHaveNoViolations } from 'tools-test-common/a11y';

export {
  test,
  type APIRequestContext,
  type APIResponse,
  type BrowserContext,
  type Locator,
  type Page,
  type Request,
  type Response,
  type Route,
  type TestInfo,
} from '@playwright/test';
export type { AxeResults } from 'axe-core';
export const expect = baseExpect.extend({ toHaveNoViolations });

export interface CheckA11yOptions {
  include?: string;
  exclude?: string;
  disableRules?: string[];
}

export function checkA11y(page: Page, options: CheckA11yOptions = {}): Promise<AxeResults> {
  // axe-core ships its WCAG 2.2 rules off; target-size (SC 2.5.8, AA) is on so e2e agrees with Lighthouse. The rule
  // map is built here because AxeBuilder.disableRules replaces it, which would turn target-size off again
  const rules: RuleObject = { 'target-size': { enabled: true } };
  for (const id of options.disableRules ?? []) {rules[id] = { enabled: false };}
  let builder = new AxeBuilder({ page }).options({ rules });
  if (options.include) {builder = builder.include(options.include);}
  if (options.exclude) {builder = builder.exclude(options.exclude);}
  return builder.analyze();
}
