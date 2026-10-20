import AxeBuilder from '@axe-core/playwright';
import { expect as baseExpect, type Page } from '@playwright/test';
import type { AxeResults } from 'axe-core';
import { toHaveNoViolations } from 'tools-test-common/a11y';

export {
  test,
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
  let builder = new AxeBuilder({ page });
  if (options.include) builder = builder.include(options.include);
  if (options.exclude) builder = builder.exclude(options.exclude);
  if (options.disableRules) builder = builder.disableRules(options.disableRules);
  return builder.analyze();
}
