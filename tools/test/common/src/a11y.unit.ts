import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { AxeResults } from 'axe-core';
import { toHaveNoViolations } from './a11y.ts';

const violation = (id: string): AxeResults['violations'][number] => ({
  id,
  impact: 'serious',
  help: `${id} help`,
  description: '',
  helpUrl: '',
  tags: [],
  nodes: [],
});

test('passes with no violations', () => {
  assert.equal(toHaveNoViolations({ violations: [] }).pass, true);
});

test('fails and lists every violated rule', () => {
  const result = toHaveNoViolations({ violations: [violation('image-alt'), violation('button-name')] });
  assert.equal(result.pass, false);
  const message = result.message();
  assert.match(message, /^expected no accessibility violations, found 2:/);
  assert.match(message, /image-alt \(serious\): image-alt help — 0 node\(s\)/);
  assert.match(message, /button-name/);
});
