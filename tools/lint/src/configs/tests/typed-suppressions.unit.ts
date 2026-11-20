import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { TYPED_SUPPRESSIONS, typedSuppressionsLocation } from '../typed-suppressions.ts';

const shared = '/shared/empty.json';

describe('which suppressions file eslint-typed reads (#255)', () => {
  test("a project's own file, when it has one", () => {
    assert.equal(typedSuppressionsLocation([], true, shared), TYPED_SUPPRESSIONS);
  });

  test('the shared empty file, when it has none', () => {
    assert.equal(typedSuppressionsLocation(['--format', 'json'], false, shared), shared);
  });

  test("record and prune runs always write the project's own file", () => {
    for (const args of [['--suppress-all'], ['--suppress-rule', 'rule-a'], ['--suppress-rule=rule-a'], ['--prune-suppressions']]) {
      assert.equal(typedSuppressionsLocation(args, false, shared), TYPED_SUPPRESSIONS, args.join(' '));
    }
  });
});
