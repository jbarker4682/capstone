import {
  GetSecretValueCommand,
  SecretsManagerClient,
  type GetSecretValueCommandInput,
  type GetSecretValueCommandOutput,
} from '@aws-sdk/client-secrets-manager';
import { nonEmpty, readSetting, type Setting } from 'runtime-agnostic-shared-config';
import { SecretError, type SecretSource, type SecretSourceAdapter } from 'runtime-agnostic-shared-secret-contracts';

/** One `GetSecretValue` call; injected in tests, so no test reaches AWS. */
export type GetSecretValue = (input: GetSecretValueCommandInput) => Promise<GetSecretValueCommandOutput>;

/** Where the source sends its calls: a client for the Region, or an injected call in tests. */
type AwsSecretsManagerTarget = { region: string } | { send: GetSecretValue };

type AwsSecretsManagerSourceOptions = AwsSecretsManagerTarget & {
  /** How long a value is reused before it is read again, so a rotated secret is picked up; default 5 minutes. */
  ttlMs?: number;
  /** The clock, in milliseconds; `Date.now` when left out. */
  now?: () => number;
};

const DEFAULT_TTL_MS = 5 * 60_000;

// Lambda sets AWS_REGION; the setting makes a missing Region a start-up error rather than a failure at first read
export const AWS_REGION: Setting<string> = { name: 'AWS_REGION', parse: nonEmpty, expected: 'an AWS Region, e.g. us-east-1' };

function clientSend(region: string): GetSecretValue {
  // Secrets Manager's own endpoint is dual-stack (the SDK resolves the same host either way); the demo's subnets
  // reach it over IPv6 only (ADR 0089)
  const client = new SecretsManagerClient({ region, useDualstackEndpoint: true });
  return (input) => client.send(new GetSecretValueCommand(input));
}

/** Secrets from AWS Secrets Manager by name or ARN, each kept in memory for `ttlMs`; reads of one name share a call. */
export function createAwsSecretsManagerSource(options: AwsSecretsManagerSourceOptions): SecretSource {
  const send = 'send' in options ? options.send : clientSend(options.region);
  const ttlMs = options.ttlMs ?? DEFAULT_TTL_MS;
  const now = options.now ?? Date.now;
  const cache = new Map<string, { value: Promise<string>; until: number }>();

  async function read(name: string): Promise<string> {
    let output: GetSecretValueCommandOutput;
    try {
      output = await send({ SecretId: name });
    } catch (error) {
      // The SDK's error names the failure (for example ResourceNotFoundException); it never carries the value
      const kind = error instanceof Error ? error.name : 'an unknown error';
      throw new SecretError(name, `could not be read from AWS Secrets Manager (${kind})`, { cause: error });
    }
    const value = output.SecretString;
    if (value === undefined || value === '') {throw new SecretError(name, 'holds no text value in AWS Secrets Manager');}
    return value;
  }

  return {
    get(name) {
      const cached = cache.get(name);
      if (cached !== undefined && cached.until > now()) {return cached.value;}
      const value = read(name);
      cache.set(name, { value, until: now() + ttlMs });
      // A failed read is not kept, so the next get tries again; the caller still receives the rejection
      value.catch(() => {
        if (cache.get(name)?.value === value) {cache.delete(name);}
      });
      return value;
    },
  };
}

/** The `aws-secrets-manager` option of the secret-source registry: it needs `AWS_REGION`. */
export const awsSecretsManagerSecretSource: SecretSourceAdapter = {
  create(env) {
    const region = readSetting(env, AWS_REGION);
    return 'error' in region ? { errors: [region.error] } : { source: createAwsSecretsManagerSource({ region: region.value }) };
  },
};
