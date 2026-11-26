import { randomUUID } from 'node:crypto';
import { ResourceNotFoundException, type GetSecretValueCommandOutput } from '@aws-sdk/client-secrets-manager';
import { SecretError } from 'runtime-agnostic-shared-secret-contracts';
import { AWS_REGION, awsSecretsManagerSecretSource, createAwsSecretsManagerSource, type GetSecretValue } from '../aws-secrets-manager-source.ts';

const name = (): string => `capstone/test/${randomUUID()}`;

/** A Secrets Manager stand-in holding generated values; it records each SecretId asked for. */
function store(values: Record<string, string | undefined>): { send: GetSecretValue; asked: string[] } {
  const asked: string[] = [];
  const send: GetSecretValue = (input) => {
    const id = input.SecretId ?? '';
    asked.push(id);
    if (!Object.hasOwn(values, id)) {
      return Promise.reject(new ResourceNotFoundException({ message: 'not found', $metadata: {} }));
    }
    const output: GetSecretValueCommandOutput = { SecretString: values[id], $metadata: {} };
    return Promise.resolve(output);
  };
  return { send, asked };
}

describe('createAwsSecretsManagerSource', () => {
  it('reads a secret by its name', async () => {
    const key = name();
    const value = randomUUID();
    const { send, asked } = store({ [key]: value });
    await expect(createAwsSecretsManagerSource({ send }).get(key)).resolves.toBe(value);
    expect(asked).toEqual([key]);
  });

  it('reuses a value within its time to live, and reads it again after', async () => {
    const key = name();
    const { send, asked } = store({ [key]: randomUUID() });
    let clock = 0;
    const source = createAwsSecretsManagerSource({ send, ttlMs: 1000, now: () => clock });
    await source.get(key);
    clock = 999;
    await source.get(key);
    expect(asked).toHaveLength(1);
    clock = 1000;
    await source.get(key);
    expect(asked).toHaveLength(2);
  });

  it('shares one call between reads of the same name that overlap', async () => {
    const key = name();
    const { send, asked } = store({ [key]: randomUUID() });
    const source = createAwsSecretsManagerSource({ send });
    await Promise.all([source.get(key), source.get(key)]);
    expect(asked).toHaveLength(1);
  });

  it('refuses a secret it cannot read, naming the secret and the failure, and tries again on the next read', async () => {
    const key = name();
    const { send, asked } = store({});
    const source = createAwsSecretsManagerSource({ send });
    const refusal = source.get(key);
    await expect(refusal).rejects.toBeInstanceOf(SecretError);
    await expect(refusal).rejects.toMatchObject({
      secretName: key,
      message: `secret ${key} could not be read from AWS Secrets Manager (ResourceNotFoundException)`,
    });
    await expect(source.get(key)).rejects.toBeInstanceOf(SecretError);
    expect(asked).toEqual([key, key]);
  });

  it('refuses a secret with no text value', async () => {
    const key = name();
    const { send } = store({ [key]: undefined });
    await expect(createAwsSecretsManagerSource({ send }).get(key)).rejects.toEqual(
      new SecretError(key, 'holds no text value in AWS Secrets Manager'),
    );
  });
});

describe('awsSecretsManagerSecretSource', () => {
  it('needs AWS_REGION', () => {
    expect(awsSecretsManagerSecretSource.create({})).toEqual({ errors: [`${AWS_REGION.name} is required (${AWS_REGION.expected})`] });
  });

  it('makes a source when AWS_REGION is set', () => {
    expect(awsSecretsManagerSecretSource.create({ [AWS_REGION.name]: 'us-east-1' })).toHaveProperty('source');
  });
});
