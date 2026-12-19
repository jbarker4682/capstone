import { lookupRows } from '../../helpers/index.ts';
import { ROLE_KEY_RULE, roles } from '../roles.ts';

describe('iam roles', () => {
  it('declare only keys matching the role key rule, so a bad row fails before any migration runs', () => {
    const rule = new RegExp(ROLE_KEY_RULE);
    const keys = lookupRows(roles).map((row) => row.key);
    expect(keys.length).toBeGreaterThan(0);
    for (const key of keys) {expect(key).toMatch(rule);}
  });
});
