import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { LAYER_TYPES, RUNTIME_ROWS, TYPE_ROWS, type Rows } from '../rules.ts';

const pairs = (rows: Rows): string[] => Object.entries(rows).flatMap(([from, to]) => to.map((tag) => `${from} → ${tag}`));

describe('boundary rule table (FR-022, FR-022a)', () => {
  test('every tag a row names has its own row, and every layer has one', () => {
    for (const rows of [TYPE_ROWS, RUNTIME_ROWS]) {
      for (const tag of Object.values(rows).flat()) assert.ok(Object.hasOwn(rows, tag), `${tag} has no row`);
    }
    for (const layer of LAYER_TYPES) assert.ok(Object.hasOwn(TYPE_ROWS, layer), `${layer} has no row`);
  });

  test('layers depend on each other without a cycle (same-layer edges aside)', () => {
    const visiting = new Set<string>();
    const done = new Set<string>();
    const visit = (tag: string, path: string[]): void => {
      if (done.has(tag)) return;
      assert.ok(!visiting.has(tag), `layer cycle: ${[...path, tag].join(' → ')}`);
      visiting.add(tag);
      for (const next of TYPE_ROWS[tag] ?? []) if (next !== tag && LAYER_TYPES.includes(next)) visit(next, [...path, tag]);
      visiting.delete(tag);
      done.add(tag);
    };
    for (const layer of LAYER_TYPES) visit(layer, []);
  });

  test('features never import features: they combine inside a page', () => {
    assert.ok(!TYPE_ROWS['type:feature']?.includes('type:feature'));
  });

  test('only apps and e2e projects import pages, and only e2e projects import apps', () => {
    const listing = (tag: string): string[] => Object.keys(TYPE_ROWS).filter((from) => TYPE_ROWS[from]?.includes(tag));
    assert.deepEqual(listing('type:page'), ['type:app', 'type:e2e']);
    assert.deepEqual(listing('type:app'), ['type:e2e']);
  });

  test('adding a layer is one new row plus the rows that may use it: every allowed pair stays allowed', () => {
    const extended: Rows = {
      ...Object.fromEntries(
        Object.entries(TYPE_ROWS).map(([from, to]) => [from, from === 'type:feature' ? [...to, 'type:state'] : to]),
      ),
      'type:state': ['type:util', 'type:contracts', 'type:package'],
    };
    const after = new Set(pairs(extended));
    for (const pair of pairs(TYPE_ROWS)) assert.ok(after.has(pair), `${pair} is no longer allowed`);
  });
});
