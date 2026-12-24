import { randomUUID } from 'node:crypto';
import { ParameterNotFound, SSMServiceException, type GetParameterCommandOutput } from '@aws-sdk/client-ssm';
import { ParameterError } from 'runtime-agnostic-shared-config';
import {
  AWS_REGION,
  awsSsmParameterStoreSource,
  createAwsSsmParameterStoreSource,
  PARAMETER_PREFIX,
  type GetParameter,
} from '../aws-ssm-parameter-store-source.ts';

const prefix = (): string => `/capstone/test/${randomUUID()}/`;
const name = (): string => `S_${randomUUID().replaceAll('-', '_')}`;

/** A Parameter Store stand-in holding generated values by full name; it records each Name asked for. */
function store(values: Record<string, string>, failure?: Error): { send: GetParameter; asked: string[] } {
  const asked: string[] = [];
  const send: GetParameter = (input) => {
    const parameter = input.Name ?? '';
    asked.push(parameter);
    if (failure !== undefined) {return Promise.reject(failure);}
    if (!Object.hasOwn(values, parameter)) {return Promise.reject(new ParameterNotFound({ message: 'not found', $metadata: {} }));}
    const output: GetParameterCommandOutput = { Parameter: { Name: parameter, Value: values[parameter] }, $metadata: {} };
    return Promise.resolve(output);
  };
  return { send, asked };
}

describe('createAwsSsmParameterStoreSource', () => {
  it("reads a setting as the parameter under the source's prefix", async () => {
    const [path, key, value] = [prefix(), name(), randomUUID()];
    const { send, asked } = store({ [`${path}${key}`]: value });
    await expect(createAwsSsmParameterStoreSource({ send, prefix: path }).get(key)).resolves.toBe(value);
    expect(asked).toEqual([`${path}${key}`]);
  });

  it('gives unset for a parameter that does not exist', async () => {
    const { send } = store({});
    await expect(createAwsSsmParameterStoreSource({ send, prefix: prefix() }).get(name())).resolves.toBeUndefined();
  });

  it('reuses a result within its time to live, unset too, and reads it again after', async () => {
    const [path, key] = [prefix(), name()];
    const { send, asked } = store({});
    let clock = 0;
    const source = createAwsSsmParameterStoreSource({ send, prefix: path, ttlMs: 1000, now: () => clock });
    await source.get(key);
    clock = 999;
    await source.get(key);
    expect(asked).toHaveLength(1);
    clock = 1000;
    await source.get(key);
    expect(asked).toHaveLength(2);
  });

  it('shares one call between reads of the same name that overlap', async () => {
    const [path, key] = [prefix(), name()];
    const { send, asked } = store({ [`${path}${key}`]: randomUUID() });
    const source = createAwsSsmParameterStoreSource({ send, prefix: path });
    await Promise.all([source.get(key), source.get(key)]);
    expect(asked).toHaveLength(1);
  });

  it('refuses a parameter it cannot read, naming it and the failure, and tries again on the next read', async () => {
    const [path, key] = [prefix(), name()];
    const failure = new SSMServiceException({ name: 'AccessDeniedException', $fault: 'client', message: 'denied', $metadata: {} });
    const { send, asked } = store({}, failure);
    const source = createAwsSsmParameterStoreSource({ send, prefix: path });
    const refusal = source.get(key);
    await expect(refusal).rejects.toBeInstanceOf(ParameterError);
    await expect(refusal).rejects.toMatchObject({
      parameterName: `${path}${key}`,
      message: `parameter ${path}${key} could not be read from Parameter Store (AccessDeniedException)`,
    });
    await expect(source.get(key)).rejects.toBeInstanceOf(ParameterError);
    expect(asked).toHaveLength(2);
  });
});

describe('awsSsmParameterStoreSource', () => {
  it('needs AWS_REGION and PARAMETER_PREFIX, reporting both at once', () => {
    expect(awsSsmParameterStoreSource.create({})).toEqual({
      errors: [`${AWS_REGION.name} is required (${AWS_REGION.expected})`, `${PARAMETER_PREFIX.name} is required (${PARAMETER_PREFIX.expected})`],
    });
  });

  it('refuses a prefix that is not a path ending in /', () => {
    const raw = randomUUID();
    expect(awsSsmParameterStoreSource.create({ [AWS_REGION.name]: 'us-east-1', [PARAMETER_PREFIX.name]: raw })).toEqual({
      errors: [`${PARAMETER_PREFIX.name} must be ${PARAMETER_PREFIX.expected}, got "${raw}"`],
    });
  });

  it('makes a source when both are set', () => {
    expect(awsSsmParameterStoreSource.create({ [AWS_REGION.name]: 'us-east-1', [PARAMETER_PREFIX.name]: prefix() })).toHaveProperty('source');
  });
});
