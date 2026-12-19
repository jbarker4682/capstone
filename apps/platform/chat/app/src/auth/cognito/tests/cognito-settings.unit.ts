import { IncomingMessage } from 'node:http';
import { Socket } from 'node:net';
import { createLogger } from 'platform-shared-logging';
import type { Queryable } from 'platform-shared-postgres';
import { captureLogLines } from 'tools-observability';
import type { AuthInputs } from '../../auth-strategy.ts';
import { cognitoAuth } from '../cognito-auth.ts';
import {
  COGNITO_CLIENT_ID,
  COGNITO_DOMAIN,
  COGNITO_ISSUER,
  COGNITO_REDIRECT_URI,
  COGNITO_REGION,
  COGNITO_USER_POOL_ID,
  readCognitoSettings,
} from '../cognito-settings.ts';

const REGION = 'us-east-1';

// Test values in the shapes the demo stack sets (tools/infra demo-stack.ts)
const VALID = {
  [COGNITO_USER_POOL_ID.name]: `${REGION}_TestPool1`,
  [COGNITO_CLIENT_ID.name]: 'test-client-id',
  [COGNITO_REGION.name]: REGION,
  [COGNITO_DOMAIN.name]: 'https://test-domain.auth.us-east-1.amazoncognito.com',
  [COGNITO_REDIRECT_URI.name]: 'https://demo.example.test/capstone',
};

function inputs(): { inputs: AuthInputs; lines: () => Record<string, unknown>[]; text: () => string } {
  const log = captureLogLines();
  const people = (): Promise<Queryable> => Promise.reject(new Error('no lookup here'));
  return { inputs: { people, logger: createLogger({ name: 'test', level: 'debug', stream: log.stream }) }, lines: log.lines, text: log.text };
}

describe('readCognitoSettings', () => {
  it('reads every setting', () => {
    expect(readCognitoSettings(VALID)).toEqual({
      ok: true,
      settings: {
        userPoolId: VALID[COGNITO_USER_POOL_ID.name],
        clientId: VALID[COGNITO_CLIENT_ID.name],
        region: VALID[COGNITO_REGION.name],
        domain: VALID[COGNITO_DOMAIN.name],
        redirectUri: VALID[COGNITO_REDIRECT_URI.name],
      },
    });
  });

  it('names every missing setting at once', () => {
    expect(readCognitoSettings({})).toEqual({ ok: false, names: Object.keys(VALID) });
  });
});

describe('the cognito option', () => {
  it.each([
    [COGNITO_USER_POOL_ID.name, undefined],
    [COGNITO_USER_POOL_ID.name, 'not-a-pool-id'],
    [COGNITO_CLIENT_ID.name, undefined],
    [COGNITO_CLIENT_ID.name, ' '],
    [COGNITO_REGION.name, undefined],
    // Not the pool id's Region
    [COGNITO_REGION.name, 'eu-west-1'],
    [COGNITO_DOMAIN.name, undefined],
    [COGNITO_DOMAIN.name, 'http://test-domain.auth.us-east-1.amazoncognito.com'],
    [COGNITO_REDIRECT_URI.name, undefined],
    [COGNITO_REDIRECT_URI.name, 'http://demo.example.test/capstone'],
  ])('still starts with %s=%s, answering unavailable and naming only the setting', async (name, value) => {
    const env = { ...VALID, [name]: value };
    const read = cognitoAuth.read(env);
    if (!read.ok) {throw new Error('expected the option to start');}
    const { inputs: given, lines, text } = inputs();

    const strategy = read.build(given);

    expect(lines()).toEqual([expect.objectContaining({ level: 'error', settings: [name] })]);
    if (value !== undefined && value.trim() !== '') {expect(text()).not.toContain(value);}
    await expect(strategy.resolve(new IncomingMessage(new Socket()))).resolves.toEqual({ ok: false, refusal: { error: 'unavailable', reason: 'settings' } });
  });

  it(`refuses the start when ${COGNITO_ISSUER} is set, without repeating its value`, () => {
    const issuer = 'https://issuer.example.test/other-pool';
    const read = cognitoAuth.read({ ...VALID, [COGNITO_ISSUER]: issuer });

    expect(read).toEqual({ ok: false, errors: [expect.stringContaining(COGNITO_ISSUER)] });
    expect(JSON.stringify(read)).not.toContain(issuer);
  });
});
