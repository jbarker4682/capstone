import { GetParameterCommand, ParameterNotFound, SSMClient, type GetParameterCommandInput, type GetParameterCommandOutput } from '@aws-sdk/client-ssm';
import { nonEmpty, ParameterError, readSetting, type ParameterSource, type ParameterSourceAdapter, type Setting } from 'runtime-agnostic-shared-config';

/** One `GetParameter` call; injected in tests, so no test reaches AWS. */
export type GetParameter = (input: GetParameterCommandInput) => Promise<GetParameterCommandOutput>;

/** Where the source sends its calls: a client for the Region, or an injected call in tests. */
type AwsSsmParameterStoreTarget = { region: string } | { send: GetParameter };

type AwsSsmParameterStoreSourceOptions = AwsSsmParameterStoreTarget & {
  /** Put before each setting's name, so one service reads only its own parameters: `/capstone/demo/chat/`. */
  prefix: string;
  /** How long a result (unset too) is reused before it is read again; default one minute. */
  ttlMs?: number;
  /** The clock, in milliseconds; `Date.now` when left out. */
  now?: () => number;
};

const DEFAULT_TTL_MS = 60_000;

// Lambda sets AWS_REGION; the setting makes a missing Region a start-up error rather than a failure at first read
export const AWS_REGION: Setting<string> = { name: 'AWS_REGION', parse: nonEmpty, expected: 'an AWS Region, e.g. us-east-1' };

// A Parameter Store path: it starts and ends with /, so the prefix and a setting's name join into one hierarchy
export const PARAMETER_PREFIX: Setting<string> = {
  name: 'PARAMETER_PREFIX',
  parse: (raw) => (/^\/[\w./-]*\/$/.test(raw) ? raw : undefined),
  expected: 'a Parameter Store path that starts and ends with /, e.g. /capstone/demo/chat/',
};

function clientSend(region: string): GetParameter {
  // SSM has a dual-stack endpoint (ssm.<region>.api.aws); the demo's subnets reach AWS over IPv6 only (ADR 0094)
  const client = new SSMClient({ region, useDualstackEndpoint: true });
  return (input) => client.send(new GetParameterCommand(input));
}

/**
 * Live settings from AWS Systems Manager Parameter Store, each `prefix` + name, kept in memory for `ttlMs`; a missing
 * parameter is unset, so the setting's default applies; reads of one name share a call.
 */
export function createAwsSsmParameterStoreSource(options: AwsSsmParameterStoreSourceOptions): ParameterSource {
  const send = 'send' in options ? options.send : clientSend(options.region);
  const ttlMs = options.ttlMs ?? DEFAULT_TTL_MS;
  const now = options.now ?? Date.now;
  const cache = new Map<string, { value: Promise<string | undefined>; until: number }>();

  async function read(parameter: string): Promise<string | undefined> {
    let output: GetParameterCommandOutput;
    try {
      output = await send({ Name: parameter });
    } catch (error) {
      if (error instanceof ParameterNotFound) {return undefined;}
      // The SDK's error names the failure (for example AccessDeniedException); it never carries the value
      const kind = error instanceof Error ? error.name : 'an unknown error';
      throw new ParameterError(parameter, `could not be read from Parameter Store (${kind})`, { cause: error });
    }
    const value = output.Parameter?.Value;
    return value === '' ? undefined : value;
  }

  return {
    get(name) {
      const parameter = `${options.prefix}${name}`;
      const cached = cache.get(parameter);
      if (cached !== undefined && cached.until > now()) {return cached.value;}
      const value = read(parameter);
      cache.set(parameter, { value, until: now() + ttlMs });
      // A failed read is not kept, so the next get tries again; the caller still receives the rejection
      value.catch(() => {
        if (cache.get(parameter)?.value === value) {cache.delete(parameter);}
      });
      return value;
    },
  };
}

/** The `aws-ssm-parameter-store` option of the parameter-source registry: it needs `AWS_REGION` and `PARAMETER_PREFIX`. */
export const awsSsmParameterStoreSource: ParameterSourceAdapter = {
  create(env) {
    const region = readSetting(env, AWS_REGION);
    const prefix = readSetting(env, PARAMETER_PREFIX);
    if ('error' in region || 'error' in prefix) {return { errors: [region, prefix].flatMap((result) => ('error' in result ? [result.error] : [])) };}
    return { source: createAwsSsmParameterStoreSource({ region: region.value, prefix: prefix.value }) };
  },
};
