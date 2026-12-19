import { cdnBucketName, demoHostName, demoUrl, readAccountId, readDemoCoordinates, REGION } from '../names.ts';

// The demo coordinates' readers and the names built from them (spec 015 contracts/infra-env-coordinates.md sections
// 1, 2 and 5). Every value is a placeholder, and each reader is given its environment: no test reads process.env.
const ACCOUNT = '123456789012';
const ZONE_ID = 'Z00000000000000000000';
const ZONE_NAME = 'example.test';
const VALID = { AWS_DEMO_ACCOUNT_ID: ACCOUNT, AWS_DEMO_ZONE_ID: ZONE_ID, AWS_DEMO_ZONE_NAME: ZONE_NAME };
const NAMES = Object.keys(VALID);

function messageOf(read: () => unknown): string {
  try {
    read();
  } catch (error) {
    if (error instanceof Error) {return error.message;}
    throw error;
  }
  throw new Error('the reader did not throw');
}

// The settings a message names, in the settings' own order
const named = (message: string): string[] => NAMES.filter((name) => message.includes(name));

const without = (name: string): Record<string, string> => Object.fromEntries(Object.entries(VALID).filter(([key]) => key !== name));

// One malformed value per row; none is part of a message's own wording, so "never printed" can be checked
const MALFORMED: [string, string, string][] = [
  ['AWS_DEMO_ACCOUNT_ID', 'eleven digits', '12345678901'],
  ['AWS_DEMO_ACCOUNT_ID', 'thirteen digits', '1234567890123'],
  ['AWS_DEMO_ACCOUNT_ID', 'letters', 'abcdefghijkl'],
  ['AWS_DEMO_ZONE_ID', 'no Z at the start', 'A00000000000000000000'],
  ['AWS_DEMO_ZONE_ID', 'lowercase', 'z00000000000000000000'],
  ['AWS_DEMO_ZONE_NAME', 'no dot', 'localhost'],
  ['AWS_DEMO_ZONE_NAME', 'an underscore', 'bad_label.test'],
  ['AWS_DEMO_ZONE_NAME', 'a label that starts with a hyphen', '-bad.test'],
  ['AWS_DEMO_ZONE_NAME', 'a URL', 'https://bad.test'],
];

describe('the names built from the coordinates', () => {
  it('names the web bucket by account and Region, the demo Region unless another is given', () => {
    const region = 'xx-test-1';
    expect(cdnBucketName(ACCOUNT, region)).toBe(`capstone-demo-cdn-${ACCOUNT}-${region}`);
    expect(cdnBucketName(ACCOUNT)).toBe(cdnBucketName(ACCOUNT, REGION));
  });

  it('puts the demo host under the zone and serves it over https', () => {
    expect(demoHostName(ZONE_NAME)).toBe(`demo.${ZONE_NAME}`);
    expect(demoUrl(ZONE_NAME)).toBe(`https://${demoHostName(ZONE_NAME)}`);
  });
});

describe('readDemoCoordinates', () => {
  it('reads the three settings and builds the host name, the URL and the bucket name from them', () => {
    expect(readDemoCoordinates(VALID)).toEqual({
      account: ACCOUNT,
      zoneId: ZONE_ID,
      zoneName: ZONE_NAME,
      hostName: demoHostName(ZONE_NAME),
      demoUrl: demoUrl(ZONE_NAME),
      cdnBucketName: cdnBucketName(ACCOUNT),
    });
  });

  it('trims all three and lowercases the zone name', () => {
    const padded = { AWS_DEMO_ACCOUNT_ID: ` ${ACCOUNT}\n`, AWS_DEMO_ZONE_ID: `\t${ZONE_ID} `, AWS_DEMO_ZONE_NAME: ` ${ZONE_NAME.toUpperCase()} ` };
    expect(readDemoCoordinates(padded)).toEqual(readDemoCoordinates(VALID));
  });

  it.each(NAMES)('names only %s when it alone is missing', (missing) => {
    expect(named(messageOf(() => readDemoCoordinates(without(missing))))).toEqual([missing]);
  });

  it.each<[string, Record<string, string>]>([
    ['unset', {}],
    ['empty', { AWS_DEMO_ACCOUNT_ID: '', AWS_DEMO_ZONE_ID: '', AWS_DEMO_ZONE_NAME: '' }],
    ['blank', { AWS_DEMO_ACCOUNT_ID: ' ', AWS_DEMO_ZONE_ID: ' ', AWS_DEMO_ZONE_NAME: ' ' }],
  ])('names all three in one error when they are %s', (_case, env) => {
    expect(named(messageOf(() => readDemoCoordinates(env)))).toEqual(NAMES);
  });

  it.each(MALFORMED)('names only %s when it is malformed (%s), and never prints the value', (name, _case, value) => {
    const message = messageOf(() => readDemoCoordinates({ ...VALID, [name]: value }));
    expect(named(message)).toEqual([name]);
    expect(message).not.toContain(value);
  });

  it('names a missing and a malformed setting together', () => {
    const message = messageOf(() => readDemoCoordinates({ AWS_DEMO_ACCOUNT_ID: 'not-an-account', AWS_DEMO_ZONE_NAME: ZONE_NAME }));
    expect(named(message)).toEqual(['AWS_DEMO_ACCOUNT_ID', 'AWS_DEMO_ZONE_ID']);
  });
});

describe('readAccountId', () => {
  it('reads the trimmed account and needs neither zone setting', () => {
    expect(readAccountId({ AWS_DEMO_ACCOUNT_ID: ` ${ACCOUNT} ` })).toBe(ACCOUNT);
  });

  it('names only its own setting when the account is missing', () => {
    expect(named(messageOf(() => readAccountId({})))).toEqual(['AWS_DEMO_ACCOUNT_ID']);
  });

  it.each(MALFORMED.filter(([name]) => name === 'AWS_DEMO_ACCOUNT_ID'))('names %s when it is malformed (%s), and never prints the value', (name, _case, value) => {
    const message = messageOf(() => readAccountId({ [name]: value }));
    expect(named(message)).toEqual([name]);
    expect(message).not.toContain(value);
  });
});
