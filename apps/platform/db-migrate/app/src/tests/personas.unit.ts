import { randomBytes } from 'node:crypto';
import { categories } from 'platform-shared-fin-data';
import * as iam from 'platform-shared-iam-data';
import { lookupRows } from 'platform-shared-iam-data/schema';
import { isPersonaLogin, PERSONA_LOGINS, PERSONAS, personaOf } from '../personas.ts';

// Spec 014 T007: the persona registry against iam's login rule and ids, and fin's category labels
const sets = PERSONA_LOGINS.flatMap((login) => {
  const { samples } = personaOf(login);
  return samples === undefined ? [] : [{ login, samples }];
});

describe('PERSONAS', () => {
  it('lists every login, each matching iam’s login rule', () => {
    expect(PERSONA_LOGINS).toEqual(Object.keys(PERSONAS));
    for (const login of PERSONA_LOGINS) {expect(login).toMatch(new RegExp(iam.LOGIN_RULE));}
  });

  it('gives each persona a distinct user id exported by iam', () => {
    const iamUserIds = Object.entries(iam).flatMap(([name, value]) => (name.endsWith('_USER_ID') && typeof value === 'string' ? [value] : []));
    const userIds = PERSONA_LOGINS.map((login) => personaOf(login).userId);
    expect(new Set(userIds).size).toBe(userIds.length);
    for (const userId of userIds) {expect(iamUserIds).toContain(userId);}
  });

  it('files every sample item under a fin.categories label', () => {
    const labels = lookupRows(categories).map((row) => row.value);
    expect(sets.length).toBeGreaterThan(0);
    for (const { samples } of sets) {
      expect(samples.items.length).toBeGreaterThan(0);
      for (const item of samples.items) {expect(labels).toContain(item.category);}
    }
  });

  it('gives no description to two personas', () => {
    const owners = new Map<string, string>();
    for (const { login, samples } of sets) {
      for (const { description } of samples.items) {
        expect(owners.get(description) ?? login).toBe(login);
        owners.set(description, login);
      }
    }
  });

  it('has a positive count and an amount range of at least a cent', () => {
    for (const { samples } of sets) {
      expect(samples.count).toBeGreaterThan(0);
      expect(samples.minCents).toBeGreaterThan(0);
      expect(samples.minCents).toBeLessThan(samples.maxCents);
    }
  });
});

describe('isPersonaLogin', () => {
  it.each(PERSONA_LOGINS)('accepts %s', (login) => {
    expect(isPersonaLogin(login)).toBe(true);
  });

  it('refuses a login not in the registry', () => {
    expect(isPersonaLogin(`x${randomBytes(4).toString('hex')}.y`)).toBe(false);
    expect(isPersonaLogin('constructor')).toBe(false);
  });
});
