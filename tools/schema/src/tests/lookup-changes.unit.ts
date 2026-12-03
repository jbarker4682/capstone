import type { LookupRow } from '../load-schema.ts';
import { diffLookupRows } from '../lookup-changes.ts';

const row = (key: string, value: string): LookupRow => ({ key, value });
const recorded = [row('a', 'A'), row('b', 'B'), row('c', 'C')];

describe('diffLookupRows', () => {
  it('finds the added, updated, and removed rows by key, whatever the declared order', () => {
    const current = [row('d', 'D'), row('c', 'C'), row('a', 'A2')];
    const { diff, hasChanges, nextRetired, problems } = diffLookupRows('fx.kinds', recorded, [], current);
    expect(diff).toEqual({ added: [row('d', 'D')], updated: [row('a', 'A2')], removed: [row('b', 'B')] });
    expect(hasChanges).toBe(true);
    expect(nextRetired).toEqual([row('b', 'B')]);
    expect(problems).toEqual([]);
  });

  it('finds no change when only the declared order changed', () => {
    const { hasChanges, nextRetired } = diffLookupRows('fx.kinds', recorded, [row('z', 'Z')], [...recorded].reverse());
    expect(hasChanges).toBe(false);
    expect(nextRetired).toEqual([row('z', 'Z')]);
  });

  it('orders updates so each value is free before a row takes it', () => {
    // a takes B and b takes C, so b moves first, then a
    const { diff, problems } = diffLookupRows('fx.kinds', recorded.slice(0, 2), [], [row('a', 'B'), row('b', 'C')]);
    expect(diff.updated).toEqual([row('b', 'C'), row('a', 'B')]);
    expect(problems).toEqual([]);
  });

  it('refuses two keys that trade values in one sync, naming only them', () => {
    const { problems } = diffLookupRows('fx.kinds', recorded, [], [row('a', 'B'), row('b', 'A'), row('c', 'C')]);
    expect(problems).toEqual(['fx.kinds: keys a, b trade values in one sync; change them in two syncs']);
  });

  it('refuses a retired key declared again', () => {
    const { problems } = diffLookupRows('fx.kinds', recorded, [row('z', 'Z')], [...recorded, row('z', 'Y')]);
    expect(problems).toEqual(['fx.kinds: key z was retired by an earlier migration and cannot be declared again']);
  });

  it('refuses a retired value used again, by a new or an updated row, retired earlier or in this sync', () => {
    const earlier = diffLookupRows('fx.kinds', recorded, [row('z', 'Z')], [row('a', 'Z'), row('b', 'B'), row('c', 'C')]);
    expect(earlier.problems).toEqual(['fx.kinds: value Z belongs to retired key z and cannot be used again']);
    const now = diffLookupRows('fx.kinds', recorded, [], [row('a', 'A'), row('b', 'B'), row('d', 'C')]);
    expect(now.problems).toEqual(['fx.kinds: value C belongs to retired key c and cannot be used again']);
  });
});
