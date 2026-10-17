import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assertBrowserInstalled, BROWSER_MISSING } from './browser.ts';

test('throws the workspace install command when the browser is missing', () => {
  assert.throws(() => assertBrowserInstalled('chromium', '/nonexistent/chromium'), {
    message: BROWSER_MISSING('chromium'),
  });
});

test('names the browser to install for non-default browsers', () => {
  assert.match(BROWSER_MISSING('firefox'), /^Firefox for tests is not installed\. Run: .*:install-browsers -- firefox$/);
});
