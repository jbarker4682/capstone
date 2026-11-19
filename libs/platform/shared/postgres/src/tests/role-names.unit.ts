import {
  baseOfGroup,
  DB_MIGRATOR_BASE,
  groupName,
  isTenantName,
  loginBases,
  loginName,
  loginSuffix,
  orchestratorBase,
  roleBase,
} from '../role-names.ts';

// NAMEDATALEN - 1: PostgreSQL silently truncates a longer name
const MAX_NAME_LENGTH = 63;

/** A base of `count` five-character segments: the longest base for that many segments. */
function longBase(count: number): string {
  return Array.from({ length: count }, () => 'abcde').join('_');
}

// The names ADR 0070 publishes: migrations, secret files and SSM parameters are named after them
describe('the published names', () => {
  it('abbreviates each access and builds the group and login from the base', () => {
    expect(roleBase('fin', 'reader')).toBe('fin_rdr');
    expect(roleBase('fin', 'writer')).toBe('fin_wrtr');
    expect(DB_MIGRATOR_BASE).toBe('db_mgrtr');
    expect(groupName(DB_MIGRATOR_BASE)).toBe('db_mgrtr_grp');
    expect(orchestratorBase(['fin', 'chat'])).toBe('chat_fin_orc');
    expect(loginSuffix('fin_wrtr')).toBe('fin_wrtr_lgn');
    expect(loginName('demo', 'fin_wrtr')).toBe('demo_fin_wrtr_lgn');
  });
});

describe('roleBase', () => {
  it.each(['f', 'Fin', 'finance', 'fin_x', '1fin', ''])('refuses the owner %j', (owner) => {
    expect(() => roleBase(owner, 'writer')).toThrow(TypeError);
  });
});

describe('orchestratorBase', () => {
  it('names a set of domains once, whatever their order or repeats', () => {
    const base = orchestratorBase(['fin', 'chat']);
    expect(orchestratorBase(['chat', 'fin'])).toBe(base);
    expect(orchestratorBase(['fin', 'chat', 'fin'])).toBe(base);
  });

  it.each<[readonly string[]]>([[[]], [['fin']], [['fin', 'fin']]])('refuses %j, which bridges fewer than two domains', (domains) => {
    expect(() => orchestratorBase(domains)).toThrow(TypeError);
  });

  it('refuses a domain that is not an owner', () => {
    expect(() => orchestratorBase(['fin', 'Chat'])).toThrow(TypeError);
  });
});

describe('groupName and baseOfGroup', () => {
  it('turn a base into its group and back', () => {
    const base = roleBase('audit', 'reader');
    expect(baseOfGroup(groupName(base))).toBe(base);
  });

  it.each(['fin', 'fin_writer', 'Fin_wrtr', 'fin__wrtr', 'fin-wrtr', ''])('groupName refuses the base %j', (base) => {
    expect(() => groupName(base)).toThrow(TypeError);
  });

  it('allows a group of exactly 63 bytes and refuses a longer one', () => {
    const longest = longBase(10);
    expect(groupName(longest)).toHaveLength(MAX_NAME_LENGTH);
    expect(() => groupName(`${longest}_a`)).toThrow(TypeError);
  });

  it.each([roleBase('fin', 'writer'), loginSuffix(roleBase('fin', 'writer')), 'fin_grp'])(
    'baseOfGroup refuses %j, which is not a group',
    (group) => {
      expect(() => baseOfGroup(group)).toThrow(TypeError);
    },
  );
});

describe('loginSuffix', () => {
  it('refuses a base that is not two or more segments', () => {
    expect(() => loginSuffix('fin')).toThrow(TypeError);
  });
});

describe('loginName', () => {
  it("is the tenant, then the base's login suffix", () => {
    const base = roleBase('chat', 'writer');
    expect(loginName('acme', base)).toBe(`acme_${loginSuffix(base)}`);
  });

  it.each(['pg', 'Acme', 'ac_me', 'a', 'abcdef'])('refuses the tenant %j', (tenant) => {
    expect(() => loginName(tenant, roleBase('fin', 'writer'))).toThrow(TypeError);
  });

  it('allows a login of exactly 63 bytes and refuses a longer one, even when its group fits', () => {
    expect(loginName('abcde', longBase(9))).toHaveLength(MAX_NAME_LENGTH);
    const fits = longBase(10);
    expect(groupName(fits)).toHaveLength(MAX_NAME_LENGTH);
    expect(() => loginName('abcde', fits)).toThrow(TypeError);
  });
});

describe('loginBases', () => {
  it("is the migrator's base, then each group's, in order", () => {
    const bases = [roleBase('fin', 'writer'), roleBase('fin', 'reader'), roleBase('audit', 'reader')];
    expect(loginBases(bases.map(groupName))).toEqual([DB_MIGRATOR_BASE, ...bases]);
  });

  it('refuses a group named twice, and the migrator group, since either names a login twice', () => {
    const writers = groupName(roleBase('fin', 'writer'));
    expect(() => loginBases([writers, writers])).toThrow(TypeError);
    expect(() => loginBases([groupName(DB_MIGRATOR_BASE)])).toThrow(TypeError);
  });

  it('refuses a name that is not a group', () => {
    expect(() => loginBases([roleBase('fin', 'writer')])).toThrow(TypeError);
  });
});

// The rule bootstrapTenant applies, for callers that check a tenant before writing files (the migration job)
describe('isTenantName', () => {
  it.each(['acme', 'demo', 'local', 'ab', 't0a1b'])('accepts %j', (name) => {
    expect(isTenantName(name)).toBe(true);
  });

  it.each(['Acme', 'a', 'abcdef', 'pg', 'ac_me', '1acme', '../ac', 'ac/x', ''])('refuses %j', (name) => {
    expect(isTenantName(name)).toBe(false);
  });
});
